import { COSTS, type Building } from '../../engine/index.ts';
import { DEV_CARDS } from '../../engine/types.ts';
import { createBoard, EDGES, HEXES, VERTICES } from '../../engine/index.ts';
import { DEV_CARD_EFFECTS, DEV_CARD_NAMES } from '../../shared/strings.ts';
import { AwardIcon, CardBack, DevCardIcon, Die, PieceIcon, ResourceIcon } from '../art/index.ts';
import { BoardView } from '../board/BoardView.tsx';
import { CostIcons } from '../components/Cards.tsx';
import { Modal } from '../components/Modal.tsx';

const EXAMPLE_BOARD = createBoard(
  {
    playerCount: 4,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
  },
  'example',
);

/** A settlement and road on the hill with an 6, and a rival further along. */
const exampleBuildings = (): (Building | null)[] => {
  const buildings = Array<Building | null>(VERTICES.length).fill(null);
  buildings[HEXES[4]!.vertices[1]!] = { player: 0, kind: 'settlement' };
  buildings[HEXES[13]!.vertices[3]!] = { player: 2, kind: 'city' };
  return buildings;
};
const exampleRoads = (): (number | null)[] => {
  const roads = Array<number | null>(EDGES.length).fill(null);
  roads[VERTICES[HEXES[4]!.vertices[1]!]!.edges[0]!] = 0;
  roads[VERTICES[HEXES[13]!.vertices[3]!]!.edges[0]!] = 2;
  return roads;
};
const BUILDINGS = exampleBuildings();
const ROADS = exampleRoads();

const BUILD_ROWS = [
  { kind: 'road', name: 'Road', cost: COSTS.road, worth: 'Reaches new corners' },
  {
    kind: 'settlement',
    name: 'Settlement',
    cost: COSTS.settlement,
    worth: '1 point, 1 card per roll',
  },
  { kind: 'city', name: 'City', cost: COSTS.city, worth: '2 points, 2 cards per roll' },
] as const;

export const HowToPlay = ({ onClose }: { onClose: () => void }) => (
  <Modal title="How to play" className="how-to" onClose={onClose}>
    <div className="lesson lesson-board">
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
      <div>
        <h3>Be first to 10 points</h3>
        <p>
          You settle an island. Settlements and cities stand on corners, where up to three tiles
          meet. Roads run along the edges between them.
        </p>
        <h3>Every roll pays someone</h3>
        <p className="with-dice">
          <Die value={2} size={34} />
          <Die value={4} size={34} />
          <span>
            Two dice are rolled each turn. Every tile with that number pays the settlements and
            cities on its corners. The dots under a number show how often it comes up, and 6 and 8
            are the best.
          </span>
        </p>
        <ul className="pays">
          {(
            [
              ['wood', 'Forest'],
              ['brick', 'Hills'],
              ['sheep', 'Pasture'],
              ['wheat', 'Fields'],
              ['rock', 'Mountains'],
            ] as const
          ).map(([resource, terrain]) => (
            <li key={resource}>
              <ResourceIcon resource={resource} size={34} />
              <span>
                {terrain}
                <b>{resource}</b>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>

    <div className="lesson">
      <h3>Your turn</h3>
      <p>
        Roll first. Then trade, build and buy as much as you can afford, in any order, and end your
        turn. New settlements need one of your roads and must be at least two edges from any other
        building.
      </p>
      <table className="cost-table">
        <tbody>
          {BUILD_ROWS.map(({ kind, name, cost, worth }) => (
            <tr key={kind}>
              <th scope="row">
                <PieceIcon kind={kind} player={0} size={36} />
                {name}
              </th>
              <td>
                <CostIcons cost={cost} size={26} />
              </td>
              <td>{worth}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">
              <CardBack size={36} />
              Development card
            </th>
            <td>
              <CostIcons cost={COSTS.devCard} size={26} />
            </td>
            <td>A surprise, listed below</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div className="lesson lesson-columns">
      <section>
        <h3>Trading</h3>
        <p>
          On your turn, offer cards to the other players. They can accept, decline or counter. The
          supply always takes 4 of one resource for 1 of another. Build at a harbor to pay only 3,
          or 2 of the resource it shows.
        </p>
      </section>
      <section>
        <h3>When a 7 is rolled</h3>
        <p>
          Anyone holding more than 7 resource cards discards half. Then the roller moves the robber.
          Its tile pays nothing while it stands there, and the roller steals a card from someone
          beside it.
        </p>
      </section>
    </div>

    <div className="lesson">
      <h3>Development cards</h3>
      <p>Play at most one each turn, and never on the turn you bought it.</p>
      <ul className="card-list">
        {DEV_CARDS.map((card) => (
          <li key={card}>
            <DevCardIcon card={card} size={44} />
            <span>
              <b>{DEV_CARD_NAMES[card]}</b>
              {DEV_CARD_EFFECTS[card]}
            </span>
          </li>
        ))}
      </ul>
    </div>

    <div className="lesson">
      <h3>Two awards, 2 points each</h3>
      <ul className="card-list">
        <li>
          <AwardIcon award="longestRoad" size={44} />
          <span>
            <b>Longest Road</b>The first unbroken road of 5 takes it. A longer one takes it away.
          </span>
        </li>
        <li>
          <AwardIcon award="largestArmy" size={44} />
          <span>
            <b>Largest Army</b>The first to play 3 Knights takes it. Playing more takes it away.
          </span>
        </li>
      </ul>
    </div>
  </Modal>
);
