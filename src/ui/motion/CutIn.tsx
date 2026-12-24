import { useEffect, useLayoutEffect, type CSSProperties, type ReactNode } from 'react';
import type { PlayerId, Resource } from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { AwardIcon, Emblem } from '../art/index.ts';
import { ResourceArt } from '../art/ResourceIcon.tsx';
import { HUMAN } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';
import type { Cut } from './cuts.ts';

/*
 * The pictures are drawn for a stage of 1600 by 900 that always fills the window, so whatever
 * matters stays near the middle. All timing is in cuts.css, as parts of --cut.
 */

const INK = '#120b08';

/** Wedges that point at (x, y), as in a comic when something rushes at you. */
const SpeedLines = ({ x, y, color }: { x: number; y: number; color: string }) => (
  <g className="cut-lines" fill={color}>
    {Array.from({ length: 34 }, (_, i) => {
      const angle = (i / 34) * Math.PI * 2 + (i % 3) * 0.05;
      const width = 0.018 + (i % 4) * 0.012;
      const near = 330 + ((i * 97) % 170);
      const at = (turn: number, far: number) =>
        `${(x + Math.cos(turn) * far).toFixed(0)} ${(y + Math.sin(turn) * far * 0.8).toFixed(0)}`;
      return (
        <path
          key={i}
          d={`M${at(angle, near)}L${at(angle - width, 1500)} ${at(angle + width, 1500)}Z`}
        />
      );
    })}
  </g>
);

const Card = ({ resource }: { resource: Resource }) => (
  <g>
    <rect
      x="-85"
      y="-120"
      width="170"
      height="240"
      rx="16"
      fill="#f3e3c0"
      stroke={INK}
      strokeWidth="9"
    />
    <rect
      x="-68"
      y="-103"
      width="136"
      height="206"
      rx="9"
      fill="none"
      stroke="#c9a868"
      strokeWidth="5"
    />
    <g transform="translate(-58 -58) scale(3.6)">
      <ResourceArt resource={resource} />
    </g>
  </g>
);

const EYES = 'M-125-28Q-70-62-22-8-70 14-112 2ZM125-28Q70-62 22-8 70 14 112 2Z';

/** The robber's hooded head and shoulders, 700 wide, with a grin nobody should trust. */
const BigRobber = () => (
  <g strokeLinejoin="round">
    <path
      d="M0-330C-175-325-215-190-190-70-250-20-340 60-370 330V700H370V330C340 60 250-20 190-70 215-190 175-325 0-330Z"
      fill="#8995a0"
      stroke={INK}
      strokeWidth="16"
    />
    <path
      d="M0-330C175-325 215-190 190-70 250-20 340 60 370 330V700H130V330C190 60 160-40 95-130Z"
      fill="#59646e"
    />
    <path
      d="M-150-90C-155-250 155-250 150-90 145 60 70 110 0 110S-145 60-150-90Z"
      fill="#17110e"
      stroke={INK}
      strokeWidth="10"
    />
    <g className="cut-eyes" transform="translate(0 -70)">
      <path d={EYES} fill="#ffd34d" />
      <path d="M-66-28V0M66-28V0" stroke={INK} strokeWidth="13" strokeLinecap="round" />
    </g>
    <path
      className="cut-grin"
      d="M-82 8Q0 62 82 8 62 82 0 84T-82 8Z"
      fill="#fff3d2"
      stroke={INK}
      strokeWidth="6"
    />
    <path d="M-50 27V66M-18 36V80M18 36V80M50 27V66" stroke={INK} strokeWidth="4" />
    <path
      d="M-150 125Q0 210 150 125L120 175Q0 235-120 175Z"
      fill="#b3271c"
      stroke={INK}
      strokeWidth="10"
    />
  </g>
);

/** An arm that reaches in from the right and pinches whatever lies at (0, 0). */
const Hand = () => (
  <g stroke={INK} strokeWidth="13" strokeLinejoin="round">
    <path d="M190-75 1100-190V210L190 95Z" fill="#59646e" />
    <path d="M165-90 265-102V118L165 104Z" fill="#b3271c" />
    <path
      d="M175-80C90-118 40-112-30-78-62-62-48-20-10-28L52-42C20-14-38-6-62 6-88 22-66 58-34 48L48 26C16 44-22 50-38 66-54 88-24 112 4 98L72 66C52 84 40 92 40 110 46 132 74 130 92 118L175 96Z"
      fill="#2c211b"
    />
  </g>
);

const Words = ({ big, small }: { big: string; small?: ReactNode }) => (
  <div className="cut-words">
    <b data-text={big}>{big}</b>
    {small && <span>{small}</span>}
  </div>
);

const Stage = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    {children}
  </svg>
);

const Heist = ({ thief, resource }: { thief: PlayerId; resource: Resource }) => {
  const mine = thief === HUMAN;
  const card = RESOURCE_NAMES[resource].toUpperCase();
  return (
    <>
      <Stage>
        <rect width="1600" height="900" fill={mine ? '#17351f' : '#40100c'} />
        <SpeedLines x={800} y={430} color={mine ? '#4d9a55' : '#b8301f'} />
        <g transform="translate(800 470)">
          <g className="cut-robber">
            <BigRobber />
          </g>
        </g>
        <g transform="translate(800 610)">
          <g className="cut-loot">
            <Card resource={resource} />
          </g>
          <g className="cut-hand">
            <Hand />
          </g>
        </g>
        <rect className="cut-bar is-top" width="1600" height="110" fill={INK} />
        <rect className="cut-bar is-bottom" y="790" width="1600" height="110" fill={INK} />
        <rect className="cut-flash" width="1600" height="900" fill="#fff" />
      </Stage>
      <Words
        big={mine ? 'Yoink!' : 'Robbed!'}
        small={mine ? `You got 1 ${card}` : `${nameOf(thief)} took your ${card}`}
      />
    </>
  );
};

const Seven = () => (
  <>
    <Stage>
      <g className="cut-slit">
        <path d="M-50 330 1650 250V600L-50 680Z" fill={INK} stroke="#f6c453" strokeWidth="10" />
        <g className="cut-eyes" transform="translate(800 480) scale(3.6 2.7)">
          <path d={EYES} fill="#ffd34d" />
          <path d="M-66-28V0M66-28V0" stroke={INK} strokeWidth="11" strokeLinecap="round" />
        </g>
      </g>
    </Stage>
    <Words big="Seven!" />
  </>
);

const Knight = ({ player }: { player: PlayerId }) => (
  <>
    <Stage>
      <path
        className="cut-band"
        d="M-60 300 1660 200V640L-60 740Z"
        fill={playerStyle(player).color}
        stroke={INK}
        strokeWidth="14"
      />
      <g className="cut-charge" stroke={INK} strokeWidth="13" strokeLinejoin="round">
        <path d="M760 300C640 90 420 110 330 250 470 190 560 260 640 380Z" fill="#c8372d" />
        <path
          d="M600 330C620 230 860 210 930 330L950 520C900 640 700 660 620 560Z"
          fill="#aab6c0"
        />
        <path d="M930 330 1010 440 950 520 780 500V400Z" fill="#7a8791" />
        <path d="M800 440 990 432" stroke="#ffd34d" strokeWidth="15" />
        <path d="M820 530V600M870 525V592" strokeWidth="9" />
        <path
          d="M590 560C480 610 430 700 420 940H1040C1040 740 1010 650 930 590 830 660 690 650 590 560Z"
          fill="#59646e"
        />
      </g>
      <path className="cut-slash" d="M180 800Q760 520 1500 70 860 600 180 800Z" fill="#fff" />
    </Stage>
    <Words
      big="Charge!"
      small={`${nameOf(player)} ${player === HUMAN ? 'play' : 'plays'} a Knight`}
    />
  </>
);

const Monopoly = ({
  player,
  resource,
  count,
}: {
  player: PlayerId;
  resource: Resource;
  count: number;
}) => (
  <>
    <Stage>
      <rect width="1600" height="900" fill="#25102a" opacity="0.93" />
      <g className="cut-vortex">
        <SpeedLines x={800} y={450} color="#7c3c86" />
      </g>
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i} transform={`translate(800 450) rotate(${i * 30})`}>
          <g className="cut-sucked" style={{ '--i': i % 4 } as CSSProperties}>
            <g transform="scale(0.72)">
              <Card resource={resource} />
            </g>
          </g>
        </g>
      ))}
    </Stage>
    <Words
      big="Mine! All mine!"
      small={`${nameOf(player)} ${player === HUMAN ? 'take' : 'takes'} ${count} ${RESOURCE_NAMES[resource]}`}
    />
  </>
);

const Award = ({ award, holder, last }: Extract<Cut, { kind: 'award' }>) => (
  <>
    <Stage>
      <path
        className="cut-left"
        d="M0 0H900L700 900H0Z"
        fill={playerStyle(holder).color}
        stroke={INK}
        strokeWidth="14"
      />
      <path
        className="cut-right"
        d="M900 0H1600V900H700Z"
        fill={last === null ? '#5a4026' : playerStyle(last).dark}
        stroke={INK}
        strokeWidth="14"
      />
      <path
        className="cut-slash"
        d="M905-20 760 420 850 440 690 920 740 480 650 460Z"
        fill="#fff2b8"
      />
    </Stage>
    <div className="cut-award">
      <Emblem player={holder} size={130} />
      <AwardIcon award={award} size={150} />
    </div>
    <Words
      big={award === 'longestRoad' ? 'Longest Road' : 'Largest Army'}
      small={
        last === null
          ? `${nameOf(holder)} ${holder === HUMAN ? 'claim' : 'claims'} it first`
          : `Snatched from ${last === HUMAN ? 'you' : nameOf(last)} by ${holder === HUMAN ? 'you' : nameOf(holder)}`
      }
    />
  </>
);

const MatchPoint = ({ player }: { player: PlayerId }) => (
  <>
    <Stage>
      <rect
        className="cut-alarm"
        width="1600"
        height="900"
        fill={player === HUMAN ? '#e6ae42' : '#d3281a'}
      />
      <g className="cut-band">
        <path d="M-50 310H1650V640H-50Z" fill={INK} />
        <path
          d="M-50 318H1650M-50 632H1650"
          stroke="#ffcc4d"
          strokeWidth="26"
          strokeDasharray="60 34"
        />
      </g>
    </Stage>
    <Words
      big="Match point!"
      small={player === HUMAN ? 'You need 1 more point' : `${nameOf(player)} needs 1 more point`}
    />
  </>
);

const pictureOf = (cut: Cut): ReactNode => {
  switch (cut.kind) {
    case 'heist':
      return <Heist {...cut} />;
    case 'seven':
      return <Seven />;
    case 'knight':
      return <Knight {...cut} />;
    case 'monopoly':
      return <Monopoly {...cut} />;
    case 'award':
      return <Award {...cut} />;
    case 'matchPoint':
      return <MatchPoint {...cut} />;
    case 'city':
      return null;
  }
};

/** The table jumps under a new city. */
const JOLT: Keyframe[] = [
  { transform: 'none' },
  { transform: 'translate(0, 14px) scale(1.018)' },
  { transform: 'translate(-9px, -8px) scale(1.01)' },
  { transform: 'translate(7px, 5px)' },
  { transform: 'translate(-3px, -2px)' },
  { transform: 'none' },
];

interface CutInProps {
  cut: Cut;
  /** In milliseconds. */
  length: number;
  onSkip: () => void;
}

/**
 * A big moment across the whole screen. Any click or key skips it. Screen readers don't hear about
 * it, because the log says the same.
 */
export const CutIn = ({ cut, length, onSkip }: CutInProps) => {
  const quiet = cut.kind === 'city';
  useLayoutEffect(() => {
    if (!quiet) return;
    const jolt = document.querySelector('.board-area')?.animate(JOLT, { duration: length });
    return () => jolt?.cancel();
  }, [quiet, length]);
  useEffect(() => {
    if (quiet) return;
    const skip = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      onSkip();
    };
    addEventListener('click', skip, true);
    addEventListener('keydown', skip, true);
    return () => {
      removeEventListener('click', skip, true);
      removeEventListener('keydown', skip, true);
    };
  }, [quiet, onSkip]);
  if (quiet) return null;
  return (
    <div
      className="cut"
      data-kind={cut.kind}
      aria-hidden="true"
      style={{ '--cut': `${length}ms` } as CSSProperties}
    >
      {pictureOf(cut)}
    </div>
  );
};
