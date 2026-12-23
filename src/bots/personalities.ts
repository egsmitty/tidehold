import type { Personality } from './types.ts';

export const PERSONALITIES: Record<Personality, { name: string; blurb: string }> = {
  balanced: { name: 'Balanced', blurb: 'Weighs every plan on its merits.' },
  expander: { name: 'Expander', blurb: 'Loves new ground and long roads.' },
  cityBuilder: { name: 'City builder', blurb: 'Hoards wheat and rock for grand cities.' },
  army: { name: 'Army', blurb: 'Buys development cards and sends Knights at rivals.' },
};
