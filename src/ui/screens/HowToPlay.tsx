import { useId, useRef, type ReactNode } from 'react';
import { MOST_CARDS, OFFERS_PER_TURN } from '../online/offers.ts';
import {
  COSTS,
  createBoard,
  DEV_DECK,
  EDGES,
  HEXES,
  PIECE_LIMITS,
  VERTICES,
  type Building,
} from '../../engine/index.ts';
import { DEV_CARDS, type Resource, type Terrain } from '../../engine/types.ts';
import { DEV_CARD_EFFECTS, DEV_CARD_NAMES, RESOURCE_NAMES } from '../../shared/strings.ts';
import {
  AwardIcon,
  CardBack,
  DevCardIcon,
  Die,
  PieceIcon,
  ResourceIcon,
  TerrainSwatch,
} from '../art/index.ts';
import { BoardView } from '../board/BoardView.tsx';
import { CostIcons } from '../components/Cards.tsx';
import { Modal } from '../components/Modal.tsx';

const EXAMPLE_BOARD = createBoard(
  {
    playerCount: 4,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
  },
  'example',
);

/** A red settlement on the hills with a 6, and a blue city with no 6 beside it. */
const RED_CORNER = HEXES[4]!.vertices[1]!;
const BLUE_CORNER = HEXES[13]!.vertices[3]!;
const BUILDINGS = VERTICES.map((_, vertex): Building | null => {
  if (vertex === RED_CORNER) return { player: 0, kind: 'settlement' };
  return vertex === BLUE_CORNER ? { player: 2, kind: 'city' } : null;
});
const ROADS = EDGES.map((_, edge) => {
  if (edge === VERTICES[RED_CORNER]!.edges[0]) return 0;
  return edge === VERTICES[BLUE_CORNER]!.edges[0] ? 2 : null;
});

const LAND: [Terrain, Resource][] = [
  ['forest', 'wood'],
  ['hills', 'brick'],
  ['pasture', 'sheep'],
  ['fields', 'wheat'],
  ['mountains', 'rock'],
];

const BUILD_ROWS = [
  { kind: 'road', name: 'Road', worth: 'Leads to new corners', limit: PIECE_LIMITS.roads },
  {
    kind: 'settlement',
    name: 'Settlement',
    worth: '1 point. Takes 1 card from a tile that pays',
    limit: PIECE_LIMITS.settlements,
  },
  {
    kind: 'city',
    name: 'City',
    worth: '2 points. Takes 2 cards. Replaces a settlement',
    limit: PIECE_LIMITS.cities,
  },
] as const;

const Lesson = ({ title, children }: { title: string; children: ReactNode }) => {
  const id = useId();
  return (
    <section className="lesson" aria-labelledby={id}>
      <h3 id={id} tabIndex={-1}>
        {title}
      </h3>
      {children}
    </section>
  );
};

const LESSONS = [
  'The goal',
  'Your turn',
  'Building',
  'Trading',
  'Rolling a 7',
  'Cards',
  'Awards',
  'House rules',
];

/** The rules by topic, for the window below and for the menu of a game. */
export const Rules = () => {
  const lessons = useRef<HTMLDivElement>(null);
  const goTo = (index: number) => {
    const heading = lessons.current!.querySelectorAll('h3')[index]!;
    heading.focus({ preventScroll: true });
    heading.closest('section')!.scrollIntoView();
  };

  return (
    <div className="rules">
      <nav className="lesson-nav" aria-label="Rules by topic">
        {LESSONS.map((name, i) => (
          <button key={name} type="button" onClick={() => goTo(i)}>
            {name}
          </button>
        ))}
      </nav>
      <div ref={lessons} className="lessons">
        <Lesson title="Be first to 10 points">
          <div className="lesson-board">
            <figure>
              <div className="lesson-art" inert>
                <BoardView
                  board={EXAMPLE_BOARD}
                  robber={9}
                  buildings={BUILDINGS}
                  roads={ROADS}
                  highlightNumber={6}
                  reducedMotion
                />
              </div>
              <figcaption>
                <Die value={2} size={34} />
                <Die value={4} size={34} />
                <span>
                  A 6 is rolled. The red settlement stands beside the hills with a 6, so it takes 1
                  brick. The blue city has no 6 beside it and gets nothing.
                </span>
              </figcaption>
            </figure>
            <div>
              <p>
                You settle an island. Settlements and cities stand on corners, where up to three
                tiles meet. Roads run along the edges between them.
              </p>
              <p>
                Each roll pays everyone with a building beside a tile of that number. The dots under
                a number show how often it comes up. 6 and 8 are the best.
              </p>
              <ul className="pays">
                {LAND.map(([terrain, resource]) => (
                  <li key={resource}>
                    <TerrainSwatch terrain={terrain} size={46} />
                    <ResourceIcon resource={resource} size={30} />
                    <span>
                      {terrain}
                      <b>{RESOURCE_NAMES[resource]}</b>
                    </span>
                  </li>
                ))}
              </ul>
              <p>
                You can only win on your own turn, as soon as you have enough points. A new game can
                also be set to 8 to 12 points.
              </p>
            </div>
          </div>
        </Lesson>

        <Lesson title="Your turn">
          <p>
            <b>To start,</b> the highest roll goes first. Everyone places a settlement and a road,
            then does it again in reverse order. Your second settlement gives you one card for each
            tile it touches, except the desert.
          </p>
          <ol className="steps">
            <li>
              <b>Roll the dice.</b> Press the button, or pick the dice up and throw them. You may
              play one development card first. Every roll is truly random.
            </li>
            <li>
              <b>Trade, build and buy</b> as often as you can afford, in any order. You may play a
              development card if you have not played one yet.
            </li>
            <li>
              <b>End your turn.</b>
            </li>
          </ol>
          <p>
            There are 19 cards of each resource. If the supply cannot pay everyone a resource,
            nobody gets that resource. If it is owed to only one player, they take what is left.
          </p>
        </Lesson>

        <Lesson title="Building">
          <table className="cost-table">
            <thead>
              <tr>
                <th scope="col">Piece</th>
                <th scope="col">Cost</th>
                <th scope="col">What it does</th>
                <th scope="col">You have</th>
              </tr>
            </thead>
            <tbody>
              {BUILD_ROWS.map(({ kind, name, worth, limit }) => (
                <tr key={kind}>
                  <th scope="row">
                    <PieceIcon kind={kind} player={0} size={44} />
                    {name}
                  </th>
                  <td>
                    <CostIcons cost={COSTS[kind]} size={30} />
                  </td>
                  <td>{worth}</td>
                  <td>{limit}</td>
                </tr>
              ))}
              <tr>
                <th scope="row">
                  <CardBack of="devCard" size={44} />
                  Development card
                </th>
                <td>
                  <CostIcons cost={COSTS.devCard} size={30} />
                </td>
                <td>The top card of the deck. See Cards</td>
                <td>
                  <span className="sr-only">No limit</span>
                </td>
              </tr>
            </tbody>
          </table>
          <ul className="rule-list">
            <li>
              A road must join your own roads or buildings. It cannot pass through an
              opponent&apos;s building.
            </li>
            <li>
              A settlement must touch one of your roads. The corners next to it must be empty,
              whoever owns the building there.
            </li>
          </ul>
        </Lesson>

        <Lesson title="Trading">
          <div className="lesson-columns">
            <div>
              <h4>With the other players</h4>
              <p>
                On your turn, offer cards for cards. Each opponent accepts, declines or names other
                terms, and you choose which deal to take. Both sides must give something, and not
                the same resource.
              </p>
              <p>
                You can also ask an open question: “What would you take for a rock?” Each opponent
                names a price or declines, and nothing changes hands until you pick one.
              </p>
              <p>
                Online you get {OFFERS_PER_TURN} offers a turn, with up to {MOST_CARDS} cards on
                each side.
              </p>
            </div>
            <div>
              <h4>With the supply</h4>
              <p>The supply always takes 4 of one resource for 1 of another, if it has the card.</p>
              <p>
                With a building at a <b>3:1</b> harbor you pay 3 of any one resource. At a{' '}
                <b>2:1</b> harbor you pay 2 of the resource it shows. A harbor works as soon as you
                build there.
              </p>
            </div>
          </div>
        </Lesson>

        <Lesson title="Rolling a 7">
          <ol className="steps">
            <li>
              Nobody gets any cards. Everyone with <b>more than 7 resource cards</b> discards half
              of them, rounded down. With 9 cards you discard 4.
            </li>
            <li>
              The roller moves the <b>robber</b> to another tile. That tile pays nothing while the
              robber stands on it.
            </li>
            <li>
              The roller <b>steals</b> one random resource card from an opponent with a building on
              that tile, choosing whom if there are several.
            </li>
          </ol>
        </Lesson>

        <Lesson title="Development cards">
          <p>
            Play at most one each turn, and never on the turn you bought it. Victory Point cards are
            not played: they count by themselves, even on the turn you buy them. These cards cannot
            be traded, stolen or discarded.
          </p>
          <ul className="card-list">
            {DEV_CARDS.map((card) => (
              <li key={card}>
                <DevCardIcon card={card} size={58} />
                <span>
                  <b>
                    {DEV_CARD_NAMES[card]} <small>{DEV_DECK[card]} in the deck</small>
                  </b>
                  {DEV_CARD_EFFECTS[card]}
                </span>
              </li>
            ))}
          </ul>
        </Lesson>

        <Lesson title="Two awards, 2 points each">
          <ul className="card-list">
            <li>
              <AwardIcon award="longestRoad" size={58} />
              <span>
                <b>Longest Road</b>
                The first unbroken road of 5 takes it, and only a longer one takes it away. Branches
                do not add up. An opponent&apos;s settlement on your road cuts it in two. If that
                leaves two others tied for longest, nobody holds the award until one is ahead.
              </span>
            </li>
            <li>
              <AwardIcon award="largestArmy" size={58} />
              <span>
                <b>Largest Army</b>
                The first to play 3 Knights takes it, and only someone who has played more takes it
                away.
              </span>
            </li>
          </ul>
        </Lesson>

        <Lesson title="House rules">
          <p>These are off unless you turn them on for a new game.</p>
          <ul className="rule-list">
            <li>
              <b>Friendly robber.</b> The robber cannot go to a tile where an opponent with 2 or
              fewer visible points has a building. If that leaves no tile, it can go anywhere.
            </li>
            <li>
              <b>Event deck.</b> Rolls are drawn from a deck of all 36 results of two dice. It is
              shuffled again when 6 are left.
            </li>
            <li>
              <b>Market day.</b> After the cards for a 12 are paid, each player in turn may make one
              offer to all the others.
            </li>
            <li>
              <b>Trade first, then build.</b> Once you build or buy something on your turn, you
              can’t trade any more until your next one.
            </li>
          </ul>
        </Lesson>
      </div>
    </div>
  );
};

export const HowToPlay = ({ onClose }: { onClose: () => void }) => (
  <Modal title="How to play" className="how-to" onClose={onClose}>
    <Rules />
  </Modal>
);
