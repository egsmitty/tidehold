import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Action, DevCard } from '../../engine/types.ts';
import { BoardView } from '../board/BoardView.tsx';
import type { BoardTargets } from '../board/types.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { whyNotBuild } from '../game/availability.ts';
import { HUMAN, type GameController, type GameSnapshot } from '../game/controller.ts';
import type { Settings } from '../game/settings.ts';
import { Dice } from '../motion/Dice.tsx';
import { Flights } from '../motion/Flights.tsx';
import { finishAnimations } from '../motion/finish.ts';
import { viewSoFar } from '../motion/scene.ts';
import { Stage } from '../motion/stage.ts';
import { StudyPanel, SuggestionPanel } from '../panels/AdvicePanels.tsx';
import { DiscardPanel, HarvestPanel, MonopolyPanel, StealPanel } from '../panels/ChoicePanels.tsx';
import { Log } from '../panels/Log.tsx';
import { IncomingOffer, MyOffer, respond } from '../panels/OfferPanels.tsx';
import type { MyTerms } from '../panels/terms.ts';
import { TradePanel } from '../panels/TradePanel.tsx';
import type { Sound } from '../sound/index.ts';
import { describeAction, nameOf } from '../text/describe.ts';
import { Opponents } from './Opponents.tsx';
import { promptFor } from './prompt.ts';
import { Tray, type Reasons, type Tool } from './Tray.tsx';
import { useShortcuts } from './useShortcuts.ts';

interface GameProps {
  controller: GameController;
  settings: Settings;
  sound: Sound;
  reducedMotion: boolean;
  /** How long movement takes compared with normal; 0 when nothing should move. */
  tempo: number;
  onMenu: () => void;
  onRules: () => void;
  onKeys: () => void;
}

const findReasons = (snapshot: GameSnapshot, controller: GameController): Reasons => {
  const why = (action: Action) => controller.whyNot(action);
  const legalHarvest = snapshot.legal.some((action) => action.type === 'playHarvest');
  return {
    roll: why({ player: HUMAN, type: 'roll' }),
    endTurn: why({ player: HUMAN, type: 'endTurn' }),
    // Trading is open exactly when a turn could also be ended: during the action phase.
    trade: why({ player: HUMAN, type: 'endTurn' }),
    build: {
      road: whyNotBuild('road', snapshot, controller),
      settlement: whyNotBuild('settlement', snapshot, controller),
      city: whyNotBuild('city', snapshot, controller),
      devCard: whyNotBuild('devCard', snapshot, controller),
    },
    card: {
      knight: why({ player: HUMAN, type: 'playKnight' }),
      roadBuilder: why({ player: HUMAN, type: 'playRoadBuilder' }),
      harvest: legalHarvest
        ? null
        : why({ player: HUMAN, type: 'playHarvest', resources: ['wood', 'wood'] }),
      monopoly: why({ player: HUMAN, type: 'playMonopoly', resource: 'wood' }),
      victoryPoint: 'This already counts toward your points. It is never played.',
    },
  };
};

/** A legal board move and the spot it happens at. */
type Placement = { action: Action; spot: number };

const placementsFor = (
  { view, legal }: GameSnapshot,
  tool: Tool | null,
): { kind: BoardTargets['kind']; ghost: BoardTargets['ghost']; moves: Placement[] } | null => {
  const { kind } = view.phase;
  if (kind === 'movingRobber')
    return {
      kind: 'hex',
      ghost: 'robber',
      moves: legal.flatMap((a) => (a.type === 'moveRobber' ? [{ action: a, spot: a.hex }] : [])),
    };
  if (kind === 'setupRoad' || kind === 'roadBuilding' || (kind === 'actions' && tool === 'road'))
    return {
      kind: 'edge',
      ghost: 'road',
      moves: legal.flatMap((a) => (a.type === 'buildRoad' ? [{ action: a, spot: a.edge }] : [])),
    };
  if (kind === 'setupSettlement' || (kind === 'actions' && tool === 'settlement'))
    return {
      kind: 'vertex',
      ghost: 'settlement',
      moves: legal.flatMap((a) =>
        a.type === 'buildSettlement' ? [{ action: a, spot: a.vertex }] : [],
      ),
    };
  if (kind === 'actions' && tool === 'city')
    return {
      kind: 'vertex',
      ghost: 'city',
      moves: legal.flatMap((a) => (a.type === 'buildCity' ? [{ action: a, spot: a.vertex }] : [])),
    };
  return null;
};

export const Game = ({
  controller,
  settings,
  sound,
  reducedMotion,
  tempo,
  onMenu,
  onRules,
  onKeys,
}: GameProps) => {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const { view, suggestion } = snapshot;
  const { phase } = view;
  const [tool, setTool] = useState<Tool | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [countering, setCountering] = useState(false);
  /** The offer being reworked, after "Change the offer". */
  const [draft, setDraft] = useState<MyTerms | undefined>();
  const boardArea = useRef<HTMLDivElement>(null);

  const [stage] = useState(() => new Stage(controller, sound));
  useEffect(() => stage.open(), [stage]);
  useEffect(() => {
    stage.tempo = tempo;
    if (tempo === 0) stage.clear();
  }, [stage, tempo]);
  const scene = useSyncExternalStore(stage.subscribe, stage.getSnapshot);
  /** What the table looks like while things are still in the air. */
  const shownView = useMemo(() => viewSoFar(view, scene.flights), [view, scene.flights]);
  const turnMoving = scene.flights.some(({ item }) => item.kind === 'turn');
  const shownEvents = useMemo(
    () => snapshot.events.slice(0, scene.eventsShown),
    [snapshot.events, scene.eventsShown],
  );

  /** Until the dice settle, the prompt, board and panels wait, so as not to give away the roll. */
  const tumbling = scene.thrower !== null;
  const reasons = useMemo(() => {
    const found = findReasons(snapshot, controller);
    // The same button rolls and then ends the turn. A second click on it must not skip the turn.
    return scene.thrower === HUMAN ? { ...found, endTurn: 'The dice are still rolling.' } : found;
  }, [snapshot, controller, scene.thrower]);
  const placements = useMemo(
    () => (snapshot.yourMove && !tumbling ? placementsFor(snapshot, tool) : null),
    [snapshot, tool, tumbling],
  );
  const targets = useMemo<BoardTargets | null>(
    () =>
      placements && {
        kind: placements.kind,
        ghost: placements.ghost,
        ids: placements.moves.map((move) => move.spot),
        player: HUMAN,
      },
    [placements],
  );
  // A selection can outlive the position it was made in, for example when a turn ends.
  const chosen = placements?.moves.find((move) => move.spot === selected) ?? null;

  // Keyboard players start on the first legal spot. Losing focus to a vanished button is worse.
  const placing = targets !== null;
  useEffect(() => {
    if (!placing) return;
    const spot = boardArea.current?.querySelector<SVGElement>('[data-target][tabindex="0"]');
    if (!document.querySelector('dialog[open]')) spot?.focus({ preventScroll: true });
  }, [placing, phase.kind]);

  const act = (action: Action) => {
    setTool(null);
    setSelected(null);
    setCountering(false);
    setDraft(undefined);
    controller.act(action);
  };
  const toggleTool = (next: Tool) => {
    setSelected(null);
    setTool(tool === next ? null : next);
  };
  const cancel = () => {
    if (selected !== null) setSelected(null);
    else if (tool) setTool(null);
    else if (countering) setCountering(false);
    else controller.clearSuggestion();
  };
  const confirm = () => {
    if (chosen) act(chosen.action);
  };
  const skip = () => {
    controller.skip();
    stage.clear();
    finishAnimations();
  };

  const roll = () => act({ player: HUMAN, type: 'roll' });
  const endTurn = () => act({ player: HUMAN, type: 'endTurn' });
  const buyCard = () => act({ player: HUMAN, type: 'buyDevCard' });
  const playCard = (card: DevCard) => {
    if (card === 'knight') act({ player: HUMAN, type: 'playKnight' });
    else if (card === 'roadBuilder') act({ player: HUMAN, type: 'playRoadBuilder' });
    else if (card !== 'victoryPoint') toggleTool(card);
  };
  /** Shortcuts obey the same reasons as the buttons. */
  const when = (reason: string | null, run: () => void) => (reason === null ? run : undefined);

  const incoming =
    phase.kind === 'tradePending' && phase.offerer !== HUMAN && phase.responses[HUMAN] === null;
  const canAccept = incoming && controller.whyNot(respond({ kind: 'accept' })) === null;
  const canPlayCard =
    snapshot.yourMove && (phase.kind === 'beforeRoll' || phase.kind === 'actions');

  useShortcuts({
    r: when(reasons.roll, roll),
    e: when(reasons.endTurn, endTurn),
    '1': when(reasons.build.road, () => toggleTool('road')),
    '2': when(reasons.build.settlement, () => toggleTool('settlement')),
    '3': when(reasons.build.city, () => toggleTool('city')),
    '4': when(reasons.build.devCard, buyCard),
    t: when(reasons.trade, () => toggleTool('trade')),
    k: when(reasons.card.knight, () => playCard('knight')),
    b: when(reasons.card.roadBuilder, () => playCard('roadBuilder')),
    h: when(reasons.card.harvest, () => playCard('harvest')),
    m: when(reasons.card.monopoly, () => playCard('monopoly')),
    a: canAccept ? () => act(respond({ kind: 'accept' })) : undefined,
    d: incoming ? () => act(respond({ kind: 'decline' })) : undefined,
    c: incoming ? () => setCountering(true) : undefined,
    s: settings.suggestMoves && snapshot.yourMove ? () => void controller.suggest() : undefined,
    l: () => document.getElementById('log')?.focus(),
    '?': onKeys,
    ' ': skip,
    Enter: confirm,
    Escape: cancel,
  });

  const panelProps = { snapshot, controller, act };
  const panel = (() => {
    if (!snapshot.yourMove || tumbling) return null;
    if (suggestion && suggestion !== 'thinking')
      return (
        <SuggestionPanel
          suggestion={suggestion}
          board={view.board}
          onPlay={() => act(suggestion.action)}
          onClose={() => controller.clearSuggestion()}
        />
      );
    if (phase.kind === 'discarding' && phase.owed[HUMAN]! > 0)
      return <DiscardPanel key="discard" {...panelProps} owed={phase.owed[HUMAN]!} />;
    if (phase.kind === 'stealing') return <StealPanel {...panelProps} victims={phase.victims} />;
    if (phase.kind === 'marketDay') return <TradePanel key="market" {...panelProps} />;
    if (phase.kind === 'tradePending')
      return phase.offerer === HUMAN ? (
        <MyOffer
          {...panelProps}
          terms={phase.terms}
          responses={phase.responses}
          onChangeOffer={
            phase.marketQueue === null
              ? (terms) => {
                  act({ player: HUMAN, type: 'cancelTrade' });
                  setDraft(terms);
                  setTool('trade');
                }
              : undefined
          }
        />
      ) : (
        <IncomingOffer
          key={snapshot.events.findLastIndex((event) => event.type === 'tradeOffered')}
          {...panelProps}
          terms={phase.terms}
          offerer={phase.offerer}
          countering={countering}
          setCountering={setCountering}
        />
      );
    const onClose = () => {
      setTool(null);
      setDraft(undefined);
    };
    if (phase.kind === 'actions' && tool === 'trade')
      return <TradePanel key="trade" {...panelProps} initial={draft} onClose={onClose} />;
    if (canPlayCard && tool === 'harvest')
      return <HarvestPanel {...panelProps} onClose={onClose} />;
    if (canPlayCard && tool === 'monopoly')
      return <MonopolyPanel {...panelProps} onClose={onClose} />;
    return null;
  })();

  const botsPlaying = snapshot.waitingFor !== null;

  return (
    <main className="game">
      <Opponents snapshot={snapshot} view={shownView} turnMoving={turnMoving} tempo={tempo} />

      <section className="sea" aria-label="Board">
        <div
          ref={boardArea}
          className="board-area"
          data-anchor="board"
          onClick={() => {
            if (botsPlaying) skip();
          }}
        >
          <BoardView
            board={view.board}
            robber={view.robber}
            buildings={view.buildings}
            roads={view.roads}
            targets={targets}
            selected={chosen?.spot ?? null}
            onSelect={(id) => {
              if (chosen && id === chosen.spot) confirm();
              else setSelected(id);
            }}
            showPips={settings.showPips}
            highlightNumber={scene.highlight}
            litRoad={scene.litRoad}
            cheering={phase.kind === 'gameOver' ? phase.winner : null}
            reducedMotion={reducedMotion}
          />
        </div>

        {view.dice && <Dice dice={view.dice} thrower={scene.thrower} throwId={scene.throwId} />}

        <div className={snapshot.yourMove ? 'prompt is-yours' : 'prompt'}>
          <p role="status">
            {tumbling
              ? `${scene.thrower === HUMAN ? 'You roll' : `${nameOf(scene.thrower!)} rolls`} the dice.`
              : chosen
                ? `${describeAction(chosen.action, view.board)}?`
                : promptFor(snapshot, tool)}
          </p>
          {chosen && (
            <button type="button" className="button button-primary" onClick={confirm}>
              Confirm <kbd aria-hidden="true">Enter</kbd>
            </button>
          )}
          {(chosen || (placing && tool)) && (
            <button type="button" className="button" onClick={cancel}>
              Cancel <kbd aria-hidden="true">Esc</kbd>
            </button>
          )}
          {!chosen && settings.suggestMoves && snapshot.yourMove && (
            <ActionButton
              shortcut="S"
              reason={suggestion === 'thinking' ? 'Thinking it over.' : null}
              onClick={() => void controller.suggest()}
            >
              {suggestion === 'thinking' ? 'Thinking' : 'Suggest a move'}
            </ActionButton>
          )}
          {botsPlaying && !snapshot.yourMove && settings.speed !== 'instant' && (
            <button type="button" className="button" onClick={skip}>
              Skip <kbd aria-hidden="true">Space</kbd>
            </button>
          )}
        </div>
      </section>

      <aside className="side">
        <nav className="side-nav" aria-label="Game menu">
          <button type="button" className="button button-small" onClick={onMenu}>
            Menu
          </button>
          <button type="button" className="button button-small" onClick={onRules}>
            Rules
          </button>
          <button
            type="button"
            className="button button-small"
            aria-keyshortcuts="?"
            onClick={onKeys}
          >
            Shortcuts <kbd aria-hidden="true">?</kbd>
          </button>
        </nav>
        {snapshot.problems.length > 0 && (
          <div className="notice" role="alert">
            <p>{snapshot.problems[snapshot.problems.length - 1]}</p>
            <p>You can copy a bug report from the menu.</p>
            <button
              type="button"
              className="button button-small"
              onClick={() => controller.clearProblems()}
            >
              Dismiss
            </button>
          </div>
        )}
        {snapshot.saveFailed && (
          <p className="notice" role="alert">
            This browser is not letting the game save. Export the replay from the menu to keep it.
          </p>
        )}
        {panel}
        {settings.studyMode && <StudyPanel snapshot={snapshot} />}
        <Log events={shownEvents} board={view.board} />
      </aside>

      <Tray
        snapshot={snapshot}
        view={shownView}
        turnMoving={turnMoving}
        tempo={tempo}
        reasons={reasons}
        tool={tool}
        onRoll={roll}
        onEndTurn={endTurn}
        onTool={toggleTool}
        onBuyCard={buyCard}
        onPlayCard={playCard}
      />
      <Flights flights={scene.flights} tempo={tempo} onLand={(id) => stage.land(id)} />
    </main>
  );
};
