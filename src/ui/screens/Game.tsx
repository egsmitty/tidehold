import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Action, DevCard, GameEvent, PlayerId, PlayerView } from '../../engine/types.ts';
import { BoardView } from '../board/BoardView.tsx';
import type { BoardTargets } from '../board/types.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { focusQuietly } from '../components/tips.ts';
import { Choice } from '../components/controls.tsx';
import { whyNotBuild } from '../game/availability.ts';
import { HUMAN, type GameController, type GameSnapshot } from '../game/controller.ts';
import type { Settings, Speed } from '../game/settings.ts';
import { DicePair, ThrownDice } from '../motion/Dice.tsx';
import { Flights } from '../motion/Flights.tsx';
import { finishAnimations } from '../motion/finish.ts';
import { viewSoFar } from '../motion/scene.ts';
import { Stage } from '../motion/stage.ts';
import { TurnBanner } from '../motion/TurnBanner.tsx';
import { StudyPanel, SuggestionPanel } from '../panels/AdvicePanels.tsx';
import { DiscardPanel, HarvestPanel, MonopolyPanel, StealPanel } from '../panels/ChoicePanels.tsx';
import { Log } from '../panels/Log.tsx';
import { respond } from '../panels/terms.ts';
import { TradeTable } from '../panels/trade/TradeTable.tsx';
import { useTradeDesk } from '../panels/trade/useTradeDesk.ts';
import type { Sound } from '../sound/index.ts';
import { describeAction, nameOf } from '../text/describe.ts';
import { PlayedCards, RoadBuilderSign } from './BoardSigns.tsx';
import { CardView, whenPlayable } from './CardView.tsx';
import { Opponents } from './Opponents.tsx';
import { promptFor } from './prompt.ts';
import { SPEEDS } from './Sheets.tsx';
import { Tray, type Reasons, type Tool } from './Tray.tsx';
import { useShortcuts } from './useShortcuts.ts';

interface GameProps {
  controller: GameController;
  settings: Settings;
  sound: Sound;
  reducedMotion: boolean;
  /** How long movement takes compared with scene.ts; 0 when nothing should move. */
  tempo: number;
  /** The same for waiting, which reduced motion leaves alone. */
  pace: number;
  onSpeed: (speed: Speed) => void;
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
    build:
      snapshot.view.phase.kind === 'roadBuilding'
        ? allFor('Place your free roads first.').build
        : {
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

type PhaseKind = PlayerView['phase']['kind'];

/** For times when even a reason would give something away. */
const allFor = (reason: string): Reasons => ({
  roll: reason,
  endTurn: reason,
  trade: reason,
  build: { road: reason, settlement: reason, city: reason, devCard: reason },
  card: {
    knight: reason,
    roadBuilder: reason,
    harvest: reason,
    monopoly: reason,
    victoryPoint: reason,
  },
});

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

interface Inspected {
  card: DevCard;
  /** Who played it; null for a card of your own. */
  by: PlayerId | null;
  /** The phase it was opened in. */
  during: PhaseKind;
}
const NEEDS_ANSWER = new Set<PhaseKind>(['discarding', 'stealing', 'tradePending', 'marketDay']);
/** When a card on its way from the deck is held up in the middle. */
const DRAWN_MS = 560;

const BANNER_TASKS: Partial<Record<PhaseKind, string>> = {
  setupSettlement: 'Place a settlement',
  setupRoad: 'Place a road',
  beforeRoll: 'Roll the dice',
  movingRobber: 'Move the robber',
  actions: 'Trade, build or end your turn',
};
const NO_EVENTS: readonly GameEvent[] = [];

/** A second click within this time belongs to the first. */
const DOUBLE_MS = 500;
const REFUSAL_MS = 4000;
/** How soon after the roll End turn starts to listen. */
const ROLL_GUARD_MS = 500;

export const Game = ({
  controller,
  settings,
  sound,
  reducedMotion,
  tempo,
  pace,
  onSpeed,
  onMenu,
  onRules,
  onKeys,
}: GameProps) => {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const { view, suggestion } = snapshot;
  const { phase } = view;
  const [tool, setTool] = useState<Tool | null>(null);
  /** Spots chosen on the board and not yet confirmed. */
  const [picks, setPicks] = useState<readonly number[]>([]);
  const [inspected, setInspected] = useState<Inspected | null>(null);
  /** Why Road Builder gave only one road. */
  const [roadNote, setRoadNote] = useState<string | null>(null);
  const desk = useTradeDesk(snapshot, controller, tool === 'trade');
  const boardArea = useRef<HTMLDivElement>(null);

  const [stage] = useState(() => new Stage(controller, sound));
  useEffect(() => stage.open(), [stage]);
  useEffect(() => {
    // Speeding up takes effect at once; slowing down starts with the next move.
    if (pace < stage.pace || reducedMotion) stage.clear();
    stage.pace = pace;
    stage.still = reducedMotion;
  }, [stage, pace, reducedMotion]);
  const scene = useSyncExternalStore(stage.subscribe, stage.getSnapshot);
  /** What the table looks like while things are still in the air. */
  const shownView = useMemo(
    () => scene.held ?? viewSoFar(view, scene.flights),
    [view, scene.held, scene.flights],
  );
  const turnMoving = scene.flights.some(({ item }) => item.kind === 'turn');
  const shownEvents = useMemo(
    () => snapshot.events.slice(0, scene.eventsShown),
    [snapshot.events, scene.eventsShown],
  );

  /** Until the roll-off is over, nothing on the table may show who won it. */
  const { introOpen } = snapshot;
  const turnOf = introOpen || view.phase.kind === 'gameOver' ? null : view.activePlayer;
  /** Until the dice can be read, everything waits, so as not to give away the roll. */
  const tumbling = scene.held !== null;
  const waiting = introOpen || tumbling;
  const reasons = useMemo(() => {
    if (introOpen) return allFor('First, roll to see who starts.');
    // This also stops a second click on Roll, which by then says End turn, from skipping the turn.
    if (tumbling) return allFor('The dice are still rolling.');
    return findReasons(snapshot, controller);
  }, [snapshot, controller, introOpen, tumbling]);
  const open = useMemo(
    () => (snapshot.yourMove && !waiting ? placementsFor(snapshot, tool) : null),
    [snapshot, tool, waiting],
  );
  /** Road Builder's roads can be chosen together: the first may open spots for the second. */
  const freeRoads = phase.kind === 'roadBuilding' ? phase.remaining : null;
  const first = open?.moves.find((move) => move.spot === picks[0]) ?? null;
  const placements = useMemo(() => {
    if (!open || !first || freeRoads !== 2) return open;
    const next = placementsFor({ ...snapshot, legal: controller.legalAfter([first.action]) }, null);
    return { ...open, moves: [first, ...(next?.moves ?? [])] };
  }, [open, first, freeRoads, snapshot, controller]);
  // A choice can outlive the position it was made in, for example when a turn ends.
  const chosen = picks.flatMap(
    (spot) => placements?.moves.find((move) => move.spot === spot) ?? [],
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

  // Keyboard players start on the first legal spot. Losing focus to a vanished button is worse.
  const placing = targets !== null;
  useEffect(() => {
    if (!placing) return;
    const spot = boardArea.current?.querySelector<SVGElement>('[data-target][tabindex="0"]');
    if (!document.querySelector('dialog[open]')) spot?.focus({ preventScroll: true });
  }, [placing, phase.kind, freeRoads, tool]);
  // When the spots or the Roll button go away, so does the focus. It goes back to the build button
  // that was used, or to a place in the tray where a stray Enter does no harm.
  const lastTool = useRef<Tool | null>(null);
  useEffect(() => {
    if (tool) lastTool.current = tool;
  }, [tool]);
  const canRoll = reasons.roll === null;
  useEffect(() => {
    if (placing || canRoll) return;
    const button = document.querySelector<HTMLElement>(`[data-tool="${lastTool.current}"]`);
    lastTool.current = null;
    if (document.activeElement === document.body)
      focusQuietly(button ?? document.querySelector<HTMLElement>('[data-home]'));
  }, [placing, canRoll]);

  // The roll-off has just ended, or a saved game was opened: whose turn is it?
  useEffect(() => {
    const { view: now, yourMove } = controller.getSnapshot();
    // In the other phases a window lies where the banner would be.
    const free = now.phase.kind in BANNER_TASKS;
    if (!introOpen && yourMove && free && now.activePlayer === HUMAN) stage.announce(HUMAN);
  }, [controller, stage, introOpen]);
  // The banner is in the way of nobody who already knows.
  const announcing = scene.banner?.player === HUMAN;
  useEffect(() => {
    if (!announcing) return;
    const dismiss = () => stage.dismissBanner();
    addEventListener('pointerdown', dismiss);
    addEventListener('keydown', dismiss);
    return () => {
      removeEventListener('pointerdown', dismiss);
      removeEventListener('keydown', dismiss);
    };
  }, [announcing, stage]);

  // A bought card is held up to read once it has been drawn. Any other move puts it away.
  const showing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const stop = controller.onEvents((events, after) => {
      const bought = events.find((e) => e.type === 'boughtDevCard' && e.player === HUMAN);
      if (bought?.type !== 'boughtDevCard' || !bought.card || after.phase.kind === 'gameOver')
        return;
      const { card } = bought;
      showing.current = setTimeout(
        () => {
          showing.current = undefined;
          setInspected({ card, by: null, during: after.phase.kind });
        },
        stage.still ? 0 : DRAWN_MS * stage.pace,
      );
    });
    return () => {
      stop();
      clearTimeout(showing.current);
      showing.current = undefined;
    };
  }, [controller, stage]);

  const tidy = () => {
    clearTimeout(showing.current);
    showing.current = undefined;
    setInspected(null);
    setRoadNote(null);
    setPicks([]);
    desk.clear();
  };
  /** The engine's reason for turning a move down, shown for a moment. */
  const [refusal, setRefusal] = useState<string | null>(null);
  useEffect(() => {
    if (refusal === null) return;
    const timer = setTimeout(() => setRefusal(null), REFUSAL_MS);
    return () => clearTimeout(timer);
  }, [refusal]);
  const act = (...actions: Action[]) => {
    setTool(null);
    tidy();
    let problem: string | null = null;
    for (const action of actions) problem ??= controller.act(action);
    setRefusal(problem);
  };
  const inspect = useCallback(
    (card: DevCard, by: PlayerId | null) => setInspected({ card, by, during: phase.kind }),
    [phase.kind],
  );
  const toggleTool = (next: Tool) => {
    tidy();
    setTool(tool === next ? null : next);
  };
  const cancel = () => {
    if (inspected) setInspected(null);
    else if (picks.length > 0) setPicks(picks.slice(0, -1));
    else if (tool) {
      setTool(null);
      desk.clear();
    } else if (desk.countering) desk.clear();
    else controller.clearSuggestion();
  };
  /** Only one road fits: there is no piece or no spot for a second. */
  const lastRoadNote =
    freeRoads !== 2
      ? null
      : view.players[HUMAN]!.stock.roads === 1
        ? 'You have only 1 road piece left, so you build 1 road.'
        : first && placements!.moves.length === 1
          ? 'No other spot is free, so you build 1 road.'
          : null;
  const freeRoad = freeRoads === null ? null : { road: 3 - freeRoads, of: lastRoadNote ? 1 : 2 };
  const confirm = () => {
    if (chosen.length === 0) return;
    act(...chosen.map((move) => move.action));
    setRoadNote(lastRoadNote);
  };
  /** Choosing a spot a second time confirms. With enough chosen, the last one moves. */
  const choose = (spot: number) => {
    const spots = chosen.map((move) => move.spot);
    const most = lastRoadNote ? 1 : (freeRoads ?? 1);
    if (spots.includes(spot)) confirm();
    else setPicks(spots.length < most ? [...spots, spot] : [...spots.slice(0, -1), spot]);
  };
  const skip = () => {
    controller.skip();
    stage.clear();
    finishAnimations();
  };

  const roll = () => act({ player: HUMAN, type: 'roll' });
  // End turn appears where Roll was. A second click or key press meant for Roll must not end the turn.
  const canEnd = reasons.endTurn === null;
  const canEndSince = useRef(0);
  useEffect(() => {
    if (canEnd) canEndSince.current = performance.now();
  }, [canEnd]);
  const endTurn = () => {
    if (performance.now() - canEndSince.current < ROLL_GUARD_MS) return;
    act({ player: HUMAN, type: 'endTurn' });
  };
  // A double click buys one card, not two: the next has to wait until this one has been shown.
  const boughtAt = useRef(-Infinity);
  const buyCard = () => {
    if (showing.current !== undefined || performance.now() - boughtAt.current < DOUBLE_MS) return;
    boughtAt.current = performance.now();
    act({ player: HUMAN, type: 'buyDevCard' });
  };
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
    c: incoming ? desk.counter : undefined,
    s: settings.suggestMoves && snapshot.yourMove ? () => void controller.suggest() : undefined,
    l: () => document.getElementById('log')?.focus(),
    '?': onKeys,
    ' ': skip,
    Enter: confirm,
    Escape: cancel,
  });

  const chosenText =
    chosen.length === 2
      ? 'Build both roads?'
      : chosen.length === 1 && freeRoads === 2 && !lastRoadNote
        ? 'Now choose the second road.'
        : chosen[0] && `${describeAction(chosen[0].action, view.board)}?`;
  // Something that needs an answer goes before a card that is only being read.
  const reading =
    inspected && (inspected.during === phase.kind || !NEEDS_ANSWER.has(phase.kind))
      ? inspected
      : null;

  const panelProps = { snapshot, controller, act };
  const canChoose = snapshot.yourMove && !waiting;
  // Beside the board, because it talks about spots on it.
  const advice = canChoose && suggestion && suggestion !== 'thinking' && (
    <SuggestionPanel
      suggestion={suggestion}
      board={view.board}
      onPlay={() => act(suggestion.action)}
      onClose={() => controller.clearSuggestion()}
    />
  );
  /**
   * Lies over the near half of the sea, like the trading table. Advice does not close it, because
   * the cards already chosen would be lost.
   */
  const choice = (() => {
    if (!canChoose) return null;
    if (phase.kind === 'discarding' && phase.owed[HUMAN]! > 0)
      return <DiscardPanel key="discard" {...panelProps} owed={phase.owed[HUMAN]!} />;
    if (phase.kind === 'stealing') return <StealPanel {...panelProps} victims={phase.victims} />;
    const onClose = () => setTool(null);
    if (canPlayCard && tool === 'harvest')
      return <HarvestPanel {...panelProps} onClose={onClose} />;
    if (canPlayCard && tool === 'monopoly')
      return <MonopolyPanel {...panelProps} onClose={onClose} />;
    return null;
  })();

  const canSkip = scene.toss !== null || snapshot.waitingFor !== null;
  const showSkip = canSkip && !introOpen && settings.speed !== 'instant';

  return (
    <main className="game">
      <Opponents
        snapshot={snapshot}
        view={shownView}
        turnOf={turnOf}
        turnMoving={turnMoving}
        tempo={tempo}
      />

      <section className="sea" aria-label="Board">
        <div
          ref={boardArea}
          className="board-area"
          data-anchor="board"
          onClick={() => {
            if (canSkip) skip();
          }}
        >
          <BoardView
            board={view.board}
            robber={view.robber}
            buildings={view.buildings}
            roads={view.roads}
            targets={targets}
            selected={chosen.at(-1)?.spot ?? null}
            picked={picks}
            onSelect={choose}
            showPips={settings.showPips}
            highlightNumber={scene.highlight}
            litRoad={scene.litRoad}
            cheering={phase.kind === 'gameOver' ? phase.winner : null}
            reducedMotion={reducedMotion}
          />
        </div>

        <div className="dice">
          <DicePair
            dice={view.dice ?? [1, 1]}
            hidden={!view.dice || scene.toss !== null}
            anchor="dice"
          />
        </div>
        {scene.toss && (
          <ThrownDice
            key={scene.toss.id}
            toss={scene.toss}
            target="dice"
            pace={pace}
            still={reducedMotion}
          />
        )}
        {freeRoad && snapshot.yourMove && !waiting ? (
          <RoadBuilderSign {...freeRoad} picked={chosen.length} note={lastRoadNote} />
        ) : (
          roadNote && (
            <p className="road-sign" aria-live="polite">
              {roadNote}
            </p>
          )
        )}
        <PlayedCards events={introOpen ? NO_EVENTS : shownEvents} onInspect={inspect} />
        <TurnBanner banner={scene.banner} task={BANNER_TASKS[phase.kind] ?? ''} />

        <div className={snapshot.yourMove && !waiting ? 'prompt is-yours' : 'prompt'}>
          <p role="status">
            {introOpen
              ? 'Roll to see who goes first.'
              : tumbling
                ? `${nameOf(scene.toss!.player)} ${scene.toss!.player === HUMAN ? 'roll' : 'rolls'} the dice.`
                : (refusal ?? chosenText ?? promptFor(snapshot, tool, freeRoad))}
          </p>
          {chosen.length > 0 && (
            <button type="button" className="button button-primary" onClick={confirm}>
              {chosen.length > 1 ? 'Confirm both' : 'Confirm'} <kbd aria-hidden="true">Enter</kbd>
            </button>
          )}
          {(chosen.length > 0 || (placing && tool)) && (
            <button type="button" className="button" onClick={cancel}>
              Cancel <kbd aria-hidden="true">Esc</kbd>
            </button>
          )}
          {chosen.length === 0 && settings.suggestMoves && snapshot.yourMove && !waiting && (
            <ActionButton
              shortcut="S"
              reason={suggestion === 'thinking' ? 'Thinking it over.' : null}
              onClick={() => void controller.suggest()}
            >
              {suggestion === 'thinking' ? 'Thinking' : 'Suggest a move'}
            </ActionButton>
          )}
          {/* The window with the answers covers this line and has a Skip button of its own. */}
          {showSkip && desk.stage !== 'answers' && (
            <button type="button" className="button" onClick={skip}>
              Skip <kbd aria-hidden="true">Space</kbd>
            </button>
          )}
        </div>
      </section>

      {choice}
      {reading && (
        <CardView
          key={`${reading.card}-${reading.by}`}
          card={reading.card}
          by={reading.by}
          note={
            reading.by === null
              ? whenPlayable(reading.card, view, reasons.card[reading.card])
              : 'It works the same for everyone.'
          }
          reason={reasons.card[reading.card]}
          onPlay={
            reading.by === null && reading.card !== 'victoryPoint'
              ? () => playCard(reading.card)
              : undefined
          }
          onClose={() => setInspected(null)}
        />
      )}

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
        <div className="speed">
          <span aria-hidden="true">Game speed</span>
          <Choice
            legend="Game speed"
            hideLegend
            value={settings.speed}
            options={SPEEDS}
            onChange={onSpeed}
          />
        </div>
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
        {snapshot.saveStatus !== 'saved' && (
          <p className="notice" role="alert">
            {snapshot.saveStatus === 'failed'
              ? 'This browser is not letting the game save.'
              : 'A game was opened in another tab, so this one is no longer saved.'}{' '}
            Export the replay from the menu to keep it.
          </p>
        )}
        {advice}
        {settings.studyMode && <StudyPanel snapshot={snapshot} />}
        <Log
          events={introOpen ? NO_EVENTS : shownEvents}
          board={view.board}
          players={view.players.length}
          onCard={inspect}
        />
      </aside>

      {/* Before the tray, so that the Tab key goes from the trading table to the hand. */}
      {!waiting && (
        <TradeTable
          snapshot={snapshot}
          controller={controller}
          act={act}
          desk={desk}
          onSkip={showSkip ? skip : undefined}
          onClose={() => {
            setTool(null);
            desk.clear();
          }}
          onReopen={(terms) => {
            act({ player: HUMAN, type: 'cancelTrade' });
            desk.layOut(terms);
            setTool('trade');
          }}
        />
      )}
      <Tray
        snapshot={snapshot}
        view={shownView}
        turnOf={turnOf}
        turnMoving={turnMoving}
        tempo={tempo}
        reasons={reasons}
        tool={tool}
        onRoll={roll}
        onEndTurn={endTurn}
        onTool={toggleTool}
        onBuyCard={buyCard}
        onInspect={(card) => inspect(card, null)}
        pick={waiting ? null : desk.hand}
      />
      <Flights flights={scene.flights} tempo={tempo} onLand={(id) => stage.land(id)} />
    </main>
  );
};
