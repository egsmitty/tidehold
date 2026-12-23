const FIRST =
  'amber,birch,cedar,copper,ember,fern,gull,heron,kelp,lark,maple,otter,pine,slate'.split(',');
const SECOND =
  'bay,bluff,cove,creek,dune,ford,harbor,haven,isle,marsh,point,reef,shoal,sound'.split(',');

/** A seed that is easy to read out and type, such as "otter-cove-4821". */
export const randomSeed = (): string => {
  const [a, b, c] = crypto.getRandomValues(new Uint32Array(3));
  return `${FIRST[a! % FIRST.length]}-${SECOND[b! % SECOND.length]}-${1000 + (c! % 9000)}`;
};

/** Fresh randomness from the browser's cryptographic source, for the dice and the deck. */
export const freshEntropy = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
