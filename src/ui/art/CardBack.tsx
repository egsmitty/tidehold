const Waves = () => (
  <>
    <rect x="4" y="4" width="27" height="42" rx="1.5" fill="#11535c" stroke="#1b110b" />
    <circle cx="17.5" cy="19" r="7" fill="#e6ae42" />
    <path d="M4 24q4.5-6 9 0t9 0 9 0V46H4Z" fill="#1f7378" />
    <path d="M4 31q4.5-6 9 0t9 0 9 0V46H4Z" fill="#11535c" />
    <path d="M4 38q4.5-6 9 0t9 0 9 0V46H4Z" fill="#0a3c45" />
    <path
      d="M4 24q4.5-6 9 0t9 0 9 0M4 31q4.5-6 9 0t9 0 9 0M4 38q4.5-6 9 0t9 0 9 0"
      fill="none"
      stroke="#9fd6cd"
      strokeWidth="1.3"
    />
  </>
);

/** A compass star. It has four points, so that it can't be taken for a player's emblem. */
const Star = () => (
  <>
    <rect x="4" y="4" width="27" height="42" rx="1.5" fill="#6b2c63" stroke="#1b110b" />
    <path d="M4 14 14 4M21 4 31 14M4 36 14 46M21 46 31 36" stroke="#d79bcb" strokeWidth="1.6" />
    <path
      d="M17.5 11 20.5 22 29 25 20.5 28 17.5 39 14.5 28 6 25 14.5 22Z"
      fill="#f3dba4"
      stroke="#1b110b"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </>
);

interface CardBackProps {
  /** Its height. */
  size?: number;
  of?: 'resource' | 'devCard';
}

/** The back of a face-down card in its wooden frame: teal for resources, plum for development. */
export const CardBack = ({ size = 48, of = 'resource' }: CardBackProps) => (
  <svg
    width={size * 0.7}
    height={size}
    viewBox="0 0 35 50"
    aria-hidden="true"
    focusable="false"
    style={{ flex: 'none' }}
  >
    <rect
      x="1"
      y="1"
      width="33"
      height="48"
      rx="3.5"
      fill="#8f6b49"
      stroke="#1b110b"
      strokeWidth="1.6"
    />
    {of === 'devCard' ? <Star /> : <Waves />}
  </svg>
);
