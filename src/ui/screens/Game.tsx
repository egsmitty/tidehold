import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { playersToAct } from '../../engine/index.ts';
import type { Action, DevCard, GameEvent } from '../../engine/types.ts';
import { seatLook } from '../../shared/seating.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { BoardView } from '../board/BoardView.tsx';
import type { BoardSpot } from '../board/types.ts';
import { HUMAN, type GameTable } from '../game/controller.ts';
import { allFor, findReasons } from '../game/reasons.ts';
import type { Guide, Settings } from '../game/settings.ts';
import { CoachPanel } from '../guide/CoachPanel.tsx';
import { Tutorial } from '../guide/Tutorial.tsx';
import { DicePair, ThrownDice } from '../motion/Dice.tsx';
import { LooseDice, flingFromTable, type Fling } from '../motion/LooseDice.tsx';
import { Emotes } from '../emotes/Emotes.tsx';
import { CutIn } from '../motion/CutIn.tsx';
import { CUT_MS } from '../motion/cuts.ts';
import { Flights } from '../motion/Flights.tsx';
import { finishAnimations } from '../motion/finish.ts';
import { Stage, tableSoFar } from '../motion/stage.ts';
import { TurnBanner } from '../motion/TurnBanner.tsx';
import { StudyPanel } from '../panels/AdvicePanels.tsx';
import { HarvestPanel, MonopolyPanel, StealPanel } from '../panels/ChoicePanels.tsx';
import { DiscardBar } from '../panels/DiscardBar.tsx';
import { Record } from '../panels/Record.tsx';
import { respond } from '../panels/terms.ts';
import { TradeTable } from '../panels/trade/TradeTable.tsx';
import { useTradeDesk } from '../panels/trade/useTradeDesk.ts';
import { useDiscard } from '../panels/useDiscard.ts';
import type { Sound } from '../sound/index.ts';
import { nameOf } from '../text/describe.ts';
import { AwayNews } from './AwayNews.tsx';
import { PlayedCards, RoadBuilderSign } from './BoardSigns.tsx';
import { CardView, whenPlayable } from './CardView.tsx';
import { Players } from './Players.tsx';
import { PromptLine } from './PromptLine.tsx';
import type { MenuTab } from './Sheets.tsx';
import { CoachButton, MenuButton, Notices } from './SideMenu.tsx';
import { Tray, type Tool } from './Tray.tsx';
import { useInspected } from './useInspected.ts';
import { ClockSign } from '../online/ClockSign.tsx';
import { usePlacement } from './usePlacement.ts';
import { useShortcuts } from './useShortcuts.ts';
import { useTableFocus } from './useTableFocus.ts';
import { BANNER_TASKS, useTurnCues } from './useTurnCues.ts';
import { useWinningMoment } from './useWinningMoment.ts';

interface GameProps {
  controller: GameTable;
  settings: Settings;
  sound: Sound;
  reducedMotion: boolean;
  /** How long movement takes compared with scene.ts; 0 when nothing should move. */
  tempo: number;
  /** The same for waiting, which reduced motion leaves alone. */
  pace: number;
  onMenu: (tab?: MenuTab) => void;
  onNoTrades: (noTrades: boolean) => void;
  onGuide: (guide: Guide) => void;
  onShowLog: (showLog: boolean) => void;
  /** News about the people in an online room. */
  roomNotice?: ReactNode;
  /** The win has been celebrated on the board. Not called for a game that was already over. */
  onWinShown?: () => void;
}

/** Where on the board a move happens. */
const spotOf = (action: Action): BoardSpot | null => {
  switch (action.type) {
    case 'buildSettlement':
    case 'buildCity':
      return { kind: 'vertex', id: action.vertex };
    case 'buildRoad':
      return { kind: 'edge', id: action.edge };
    case 'moveRobber':
      return { kind: 'hex', id: action.hex };
    default:
      return null;
  }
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
  roomNotice,
  onNoTrades,
  onGuide,
  onShowLog,
  onMenu,
  onWinShown,
}: GameProps) => {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const { view, suggestion } = snapshot;
  const { phase } = view;
  const [tool, setTool] = useState<Tool | null>(null);
  const [emoting, setEmoting] = useState(false);
  /** Why Road Builder gave only one road. */
  const [roadNote, setRoadNote] = useState<string | null>(null);
  const desk = useTradeDesk(snapshot, controller, tool === 'trade');
  const discard = useDiscard(snapshot);
  const boardArea = useRef<HTMLDivElement>(null);

  const [stage] = useState(() => new Stage(controller, sound));
  useEffect(() => stage.open(), [stage]);
  useEffect(() => {
    // Speeding up takes effect at once; slowing down starts with the next move.
    if (pace < stage.pace || reducedMotion) stage.clear();
    stage.pace = pace;
    stage.still = reducedMotion;
    stage.drama = settings.drama;
  }, [stage, pace, reducedMotion, settings.drama]);
  const scene = useSyncExternalStore(stage.subscribe, stage.getSnapshot);
  /** What the table looks like while things are still in the air. */
  const { held, waiting: grounded, flights, victory, theft } = scene;
  const shownView = useMemo(
    () => tableSoFar(view, { held, waiting: grounded, flights }),
    [view, held, grounded, flights],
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
  const placement = usePlacement(snapshot, controller, tool, waiting);
  const { targets, chosen, freeRoad, lastRoadNote } = placement;

  const placing = targets !== null;
  useTableFocus({
    boardArea,
    placing,
    canRoll: reasons.roll === null,
    tool,
    phaseKind: phase.kind,
    freeRoads: placement.freeRoads,
  });
  useTurnCues(controller, stage, scene.banner, introOpen, snapshot.yourMove);
  useWinningMoment(stage, victory, onWinShown);

  const cards = useInspected(controller, stage, phase.kind);
  const { reading, inspect } = cards;

  const tidy = () => {
    cards.clear();
    setRoadNote(null);
    placement.clear();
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
    discard.clear();
    let problem: string | null = null;
    for (const action of actions) problem ??= controller.act(action);
    setRefusal(problem);
  };
  const toggleTool = (next: Tool) => {
    tidy();
    setTool(tool === next ? null : next);
  };
  const cancel = () => {
    if (emoting) setEmoting(false);
    else if (cards.isOpen) cards.close();
    else if (placement.picks.length > 0) placement.undo();
    else if (tool) {
      setTool(null);
      desk.clear();
    } else if (desk.countering) desk.clear();
    else onMenu();
  };
  const confirm = () => {
    if (chosen.length === 0) return;
    act(...chosen.map((move) => move.action));
    setRoadNote(lastRoadNote);
  };
  const skip = () => {
    controller.skip();
    stage.clear();
    finishAnimations();
  };

  const justRolled = useRef(false);
  /** How the dice left the hand, for the throw that follows. */
  const [fling, setFling] = useState<Fling | null>(null);
  const roll = (thrown: Fling | null = flingFromTable()) => {
    justRolled.current = true;
    setFling(thrown);
    act({ player: HUMAN, type: 'roll' });
  };
  // End turn appears where Roll was. A second click or key press meant for Roll must not end the turn.
  const canEnd = reasons.endTurn === null;
  const canEndSince = useRef(0);
  useEffect(() => {
    if (!canEnd || !justRolled.current) return;
    justRolled.current = false;
    canEndSince.current = performance.now();
  }, [canEnd]);
  const endTurn = () => {
    if (justRolled.current || performance.now() - canEndSince.current < ROLL_GUARD_MS) return;
    act({ player: HUMAN, type: 'endTurn' });
  };
  // A double click buys one card, not two: the next has to wait until this one has been shown.
  const boughtAt = useRef(-Infinity);
  const buyCard = () => {
    if (cards.isComing() || performance.now() - boughtAt.current < DOUBLE_MS) return;
    boughtAt.current = performance.now();
    act({ player: HUMAN, type: 'buyDevCard' });
  };
  const playCard = (card: DevCard) => {
    if (card === 'knight') act({ player: HUMAN, type: 'playKnight' });
    else if (card === 'roadBuilder') act({ player: HUMAN, type: 'playRoadBuilder' });
    else if (card !== 'victoryPoint') toggleTool(card);
  };
  const canChoose = snapshot.yourMove && !waiting;
  /** Nobody gets help against other people. */
  const coachAllowed = snapshot.online === null;
  const coaching = coachAllowed && settings.guide === 'coach';
  const wantsAdvice =
    coaching &&
    canChoose &&
    suggestion === null &&
    playersToAct(phase, view.activePlayer).includes(HUMAN);
  useEffect(() => {
    if (wantsAdvice) void controller.suggest();
  }, [controller, wantsAdvice]);
  const advised =
    coaching && canChoose && suggestion && typeof suggestion === 'object'
      ? spotOf(suggestion.action)
      : null;

  /** Shortcuts obey the same reasons as the buttons. */
  const when = (reason: string | null, run: () => void) => (reason === null ? run : undefined);

  const incoming =
    phase.kind === 'tradePending' && phase.offerer !== HUMAN && phase.responses[HUMAN] === null;
  const canAccept = incoming && controller.whyNot(respond({ kind: 'accept' })) === null;
  const canPlayCard =
    snapshot.yourMove && (phase.kind === 'beforeRoll' || phase.kind === 'actions');

  useShortcuts({
    r: when(reasons.roll, () => roll()),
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
    q: () => setEmoting((open) => !open),
    s: coachAllowed ? () => onGuide(coaching ? 'off' : 'coach') : undefined,
    l: () => {
      flushSync(() => onShowLog(true));
      document.getElementById('log')?.focus();
    },
    '?': () => onMenu('keys'),
    ' ': skip,
    Enter: confirm,
    Escape: cancel,
  });

  const panelProps = { snapshot, controller, act };
  const discarding = canChoose && discard.owed > 0;
  /** Lies over the near half of the sea, like the trading table. */
  const choice = (() => {
    if (!canChoose) return null;
    if (phase.kind === 'stealing') return <StealPanel {...panelProps} victims={phase.victims} />;
    const onClose = () => setTool(null);
    if (canPlayCard && tool === 'harvest')
      return <HarvestPanel {...panelProps} onClose={onClose} />;
    if (canPlayCard && tool === 'monopoly')
      return <MonopolyPanel {...panelProps} onClose={onClose} />;
    return null;
  })();

  /** Goes before anything else on the prompt line. The winning move gets a moment of quiet. */
  const news = theft?.resource
    ? `${nameOf(theft.player)} stole 1 ${RESOURCE_NAMES[theft.resource]} from you.`
    : victory?.act === 'coming'
      ? ''
      : null;
  const { waitingFor, online } = snapshot;
  // A person takes as long as they need: there is nothing to skip while they think.
  const botsTurn = waitingFor !== null && online?.seats[waitingFor]?.kind !== 'person';
  const canSkip = scene.toss !== null || botsTurn;
  const showSkip = canSkip && !introOpen && settings.speed !== 'instant';

  return (
    <main
      className="game"
      data-color={seatLook(HUMAN).color}
      data-seven={scene.seven}
      data-won={victory !== null && victory.act !== 'coming'}
    >
      <Players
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
            picked={placement.picks}
            onSelect={(spot) => {
              if (placement.choose(spot)) confirm();
            }}
            showPips={coachAllowed && settings.showPips}
            advised={advised}
            highlightNumber={scene.highlight}
            litRoad={scene.litRoad}
            cheering={victory && victory.act !== 'coming' ? victory.winner : null}
            reducedMotion={reducedMotion}
          />
        </div>

        <div className="dice">
          <DicePair
            dice={view.dice ?? [1, 1]}
            hidden={!view.dice || scene.toss !== null}
            seven
            anchor="dice"
          />
        </div>
        {scene.toss && (
          <ThrownDice
            key={scene.toss.id}
            toss={scene.toss}
            target="dice"
            seven
            pace={pace}
            still={reducedMotion}
            fling={scene.toss.player === HUMAN ? fling : null}
            onKnock={() => sound.play('rattle')}
          />
        )}
        {reasons.roll === null && !scene.toss && <LooseDice sound={sound} onRoll={roll} />}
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

        <AwayNews events={shownEvents} hidden={placing || tumbling || choice !== null} />
        <PromptLine
          snapshot={snapshot}
          tool={tool}
          placement={placement}
          canChoose={canChoose}
          roller={tumbling ? (scene.toss?.player ?? null) : null}
          refusal={refusal}
          news={news}
          onConfirm={confirm}
          onCancel={cancel}
          // The window with the answers covers this line and has a Skip button of its own.
          onSkip={showSkip && desk.stage !== 'answers' ? skip : undefined}
        />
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
          onClose={cards.close}
        />
      )}

      <aside className="side">
        <div className="side-top">
          <MenuButton onClick={() => onMenu()} />
          {coachAllowed && settings.guide === 'off' && (
            <CoachButton onClick={() => onGuide('coach')} />
          )}
          {snapshot.clock && !introOpen && phase.kind !== 'gameOver' && (
            <ClockSign clock={snapshot.clock} sound={sound} />
          )}
        </div>
        <Notices snapshot={snapshot} controller={controller} />
        {roomNotice}
        {coaching && (
          <CoachPanel
            snapshot={snapshot}
            canChoose={canChoose}
            onPlay={act}
            onOff={() => onGuide('off')}
          />
        )}
        {coachAllowed && settings.guide === 'tutorial' && (
          <Tutorial
            controller={controller}
            snapshot={snapshot}
            waiting={waiting || reading !== null || scene.cut !== null || scene.banner !== null}
            onCoach={() => onGuide('coach')}
            onOff={() => onGuide('off')}
          />
        )}
        {coachAllowed && settings.studyMode && <StudyPanel snapshot={snapshot} />}
        <Record
          view={shownView}
          tempo={tempo}
          showLog={settings.log}
          onShowLog={onShowLog}
          events={introOpen ? NO_EVENTS : shownEvents}
          board={view.board}
          players={view.players.length}
          onCard={inspect}
        />
      </aside>

      {/* Before the tray, so that the Tab key goes from here to the hand. */}
      {discarding && <DiscardBar controller={controller} act={act} discard={discard} />}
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
          onReopen={(terms, way) => {
            act({ player: HUMAN, type: 'cancelTrade' });
            desk.layOut(terms, way);
            setTool('trade');
          }}
        />
      )}
      <Tray
        snapshot={snapshot}
        won={victory?.winner === HUMAN}
        view={shownView}
        turnOf={turnOf}
        reasons={reasons}
        tool={tool}
        onRoll={() => roll()}
        onEndTurn={endTurn}
        onTool={toggleTool}
        onBuyCard={buyCard}
        noTrades={settings.noTrades}
        onNoTrades={onNoTrades}
        onInspect={(card) => inspect(card, null)}
        pick={discarding ? discard.pick : waiting ? null : desk.hand}
      />
      <Emotes
        controller={controller}
        sound={sound}
        shown={settings.emotes}
        open={emoting}
        onOpen={setEmoting}
      />
      {scene.cut && (
        <CutIn
          key={scene.cut.id}
          cut={scene.cut.cut}
          length={CUT_MS[scene.cut.cut.kind] * pace}
          onSkip={skip}
        />
      )}
      <Flights flights={scene.flights} tempo={tempo} onLand={(id) => stage.land(id)} />
    </main>
  );
};
