import { useEffect, useRef } from 'react';
import { DEV_CARD_EFFECTS, DEV_CARD_NAMES } from '../../shared/strings.ts';
import { AwardIcon, CardBack, DevCardIcon, Emblem } from '../art/index.ts';
import { ResourceCard } from '../components/Cards.tsx';
import { nameOf } from '../text/describe.ts';
import { PATH_MS, type Anchor, type Item } from './scene.ts';
import type { Flight } from './stage.ts';

interface Spot {
  x: number;
  y: number;
}

const centerOf = (anchor: Anchor): Spot | null => {
  const box = document.querySelector(`[data-anchor="${anchor}"]`)?.getBoundingClientRect();
  return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;
};

const place = ({ x, y }: Spot, scale: number, turn = 0) =>
  `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${turn}deg) scale(${scale})`;

const EDGE = 34;
const LIFT = 'cubic-bezier(0.3, 0, 0.3, 1)';
const FALL = 'cubic-bezier(0.5, 0, 0.9, 0.6)';

/** An arc from one place to another, sampled so that speed and curve are both smooth. */
const arc = (from: Spot, to: Spot, bow: 1 | -1, spin: number): Keyframe[] => {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const distance = Math.hypot(dx, dy) || 1;
  const height = Math.min(130, 40 + distance * 0.2) * bow;
  // Bows upward, or toward the board when the path runs straight up or down.
  const upright = dx < 0 ? 1 : -1;
  const side = { x: (-dy / distance) * upright * -1, y: (dx / distance) * upright };
  if (Math.abs(dx) < Math.abs(dy)) side.x = Math.abs(side.x);
  return Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const along = t * t * (3 - 2 * t);
    const lift = 4 * t * (1 - t);
    return {
      offset: t,
      opacity: i === 0 ? 0 : 1,
      transform: place(
        {
          // Players near the edge of the window must not send things out of sight.
          x: Math.max(EDGE, from.x + dx * along + side.x * height * lift),
          y: Math.max(EDGE, from.y + dy * along + side.y * height * lift),
        },
        0.72 + 0.4 * lift,
        spin * (1 - along),
      ),
    };
  });
};

/** `tilt` differs from card to card, so that a handful never moves like one block. */
const framesFor = ({ path, bow }: Flight, from: Spot, to: Spot, tilt: number): Keyframe[] => {
  const middle = centerOf('board') ?? { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  switch (path) {
    case 'toss':
      return arc(from, to, bow, tilt);
    case 'glide':
      return arc(from, to, bow, 0);
    case 'drop':
      return [
        { opacity: 1, transform: place(from, 1), easing: LIFT },
        {
          offset: 0.3,
          opacity: 1,
          transform: place({ x: from.x + tilt, y: from.y - 34 }, 1.06, tilt / 2),
          easing: FALL,
        },
        {
          opacity: 0,
          transform: place({ x: from.x + tilt * 3, y: from.y + 190 }, 0.8, tilt * 3),
        },
      ];
    case 'draw': {
      // Lifted off the deck, held up to look at (the face turns over here), then put away.
      const held = { x: (from.x + middle.x * 2) / 3, y: middle.y };
      return [
        { opacity: 0, transform: place(from, 0.45) },
        { offset: 0.08, opacity: 1, transform: place(from, 0.5), easing: LIFT },
        { offset: 0.42, opacity: 1, transform: place(held, 2.7, -4) },
        { offset: 0.7, opacity: 1, transform: place(held, 2.7, 0), easing: LIFT },
        { opacity: 1, transform: place(to, 0.7, 0) },
      ];
    }
    case 'show':
    case 'showOwn':
      return [
        { opacity: 0, transform: place(from, 0.3, -12), easing: LIFT },
        { offset: 0.24, opacity: 1, transform: place(middle, 1.06, 2) },
        { offset: 0.32, opacity: 1, transform: place(middle, 1) },
        { offset: 0.8, opacity: 1, transform: place(middle, 1), easing: FALL },
        { opacity: 0, transform: place({ x: middle.x, y: middle.y - 40 }, 1.12) },
      ];
    case 'award':
      return [
        { opacity: 0, transform: place(from, 0.4), easing: LIFT },
        { offset: 0.32, opacity: 1, transform: place(middle, 1.15, -5) },
        { offset: 0.6, opacity: 1, transform: place(middle, 1), easing: LIFT },
        { opacity: 1, transform: place(to, 0.3) },
      ];
  }
};

const AWARD_NAMES = { longestRoad: 'Longest Road', largestArmy: 'Largest Army' };

const ItemFace = ({ item }: { item: Item }) => {
  switch (item.kind) {
    case 'resource':
      return <ResourceCard resource={item.resource} />;
    case 'secret':
      return <CardBack size={46} />;
    case 'devCard':
      return (
        <span className={item.card ? 'flip' : undefined}>
          <span className="dev-back">
            <CardBack size={52} />
          </span>
          {item.card && (
            <span className="flip-face">
              <DevCardIcon card={item.card} size={34} />
            </span>
          )}
        </span>
      );
    case 'played':
      return (
        <span className="played-card">
          <DevCardIcon card={item.card} size={96} />
          <b>{DEV_CARD_NAMES[item.card]}</b>
          <span>{DEV_CARD_EFFECTS[item.card]}</span>
          <span className="played-by">
            <Emblem player={item.player} size={24} /> {nameOf(item.player)}
          </span>
        </span>
      );
    case 'award':
      return (
        <span className="flying-award">
          <AwardIcon award={item.award} size={84} />
          <b>{AWARD_NAMES[item.award]}</b>
        </span>
      );
    case 'offer':
      return <span className="offer-slip">?</span>;
    case 'turn':
      return <Emblem player={item.player} size={34} />;
  }
};

const FlyingItem = ({
  flight,
  tempo,
  onLand,
}: {
  flight: Flight;
  tempo: number;
  onLand: (id: number) => void;
}) => {
  const element = useRef<HTMLSpanElement>(null);
  const landed = useRef(onLand);
  useEffect(() => {
    landed.current = onLand;
  });

  useEffect(() => {
    const from = centerOf(flight.from) ?? centerOf('board');
    const to = centerOf(flight.to) ?? centerOf('board');
    if (!from || !to) {
      landed.current(flight.id);
      return;
    }
    const tilt = ((flight.id * 37) % 5) * 7 - 14;
    const animation = element.current!.animate(framesFor(flight, from, to, tilt), {
      duration: PATH_MS[flight.path] * tempo,
      delay: flight.start * tempo,
      fill: 'both',
    });
    animation.onfinish = () => landed.current(flight.id);
    return () => animation.cancel();
    // A flight keeps the speed it set off with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight]);

  return (
    <span
      ref={element}
      className={`flying flying-${flight.item.kind}`}
      style={{ '--start': `${flight.start * tempo}ms` } as React.CSSProperties}
    >
      <ItemFace item={flight.item} />
    </span>
  );
};

/** Everything in the air, above the table. It never takes a click. */
export const Flights = ({
  flights,
  tempo,
  onLand,
}: {
  flights: readonly Flight[];
  tempo: number;
  onLand: (id: number) => void;
}) => (
  <div className="flights" aria-hidden="true">
    {flights.map((flight) => (
      <FlyingItem key={flight.id} flight={flight} tempo={tempo} onLand={onLand} />
    ))}
  </div>
);
