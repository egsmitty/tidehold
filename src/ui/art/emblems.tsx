import type { EmblemName } from '../../shared/playerStyle.ts';

/** Drawn in a 24 by 24 box. Holes use the even-odd rule, so the piece's color shows through. */
const PATHS: Record<EmblemName, string> = {
  anchor:
    'M12 1.5a3.7 3.7 0 0 0-1.7 7V10H6.5v3h3.8v5.6C7.6 18 5.9 16.3 5.4 14L7 14.6 4.3 10 1 14.2l1.7-.1C3.3 19 7 22.5 12 22.5S20.7 19 21.3 14.1l1.7.1L19.7 10 17 14.6l1.6-.6c-.5 2.3-2.2 4-4.9 4.6V13h3.8v-3h-3.8V8.5a3.7 3.7 0 0 0-1.7-7Zm0 2.4a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z',
  fish: 'M1 12C4 6.5 8 4.5 12 5c2.6.3 4.5 1.7 6 3.8L23 5c-1.3 4.7-1.3 9.3 0 14l-5-3.8c-1.5 2.1-3.4 3.5-6 3.8-4 .5-8-1.5-11-7Zm5.6-2.6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm5-.9c1.5 2.3 1.5 4.7 0 7l1.9.4c1.7-2.6 1.7-5.2 0-7.8Z',
  star: 'M12 .8l3.2 7.5 8.1.7-6.1 5.4 1.8 8L12 18.2l-7 4.2 1.8-8L.7 9l8.1-.7Z',
  shell:
    'M12 2.5c1.5-1 3-.9 4.2.3 1.7-.2 2.9.8 3.3 2.4 1.6.5 2.5 1.8 2.3 3.4 1 1.4.9 2.9-.1 4.1L15 19.3l2 3.2H7l2-3.2-6.7-6.6c-1-1.2-1.1-2.7-.1-4.1-.2-1.6.7-2.9 2.3-3.4.4-1.6 1.6-2.6 3.3-2.4C9 1.6 10.5 1.5 12 2.5Zm-1 3.3.2 11.2h1.6L13 5.8Zm-5.3 2 4 9 1.3-.6-3.5-9.2Zm12.6 0-1.8-.8-3.5 9.2 1.3.6Z',
};

export const EmblemShape = ({ name, fill }: { name: EmblemName; fill: string }) => (
  <path d={PATHS[name]} fill={fill} fillRule="evenodd" />
);
