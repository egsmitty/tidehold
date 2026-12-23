import { Fragment } from 'react';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { ResourceIcon } from '../art/index.ts';
import type { Part } from './describe.ts';

interface PhraseProps {
  parts: readonly Part[];
  size?: number;
  /** Also writes the number beside a single card. */
  showOnes?: boolean;
}

/** A sentence with its cards drawn as icons. Screen readers get "2 wood" in words. */
export const Phrase = ({ parts, size = 20, showOnes = false }: PhraseProps) =>
  parts.map((part, i) =>
    typeof part === 'string' ? (
      <Fragment key={i}>{part}</Fragment>
    ) : (
      <span key={i} className="phrase-cards" title={RESOURCE_NAMES[part.resource]}>
        <span className={part.count === 1 && !showOnes ? 'sr-only' : undefined}>{part.count}</span>
        <span className="sr-only"> {RESOURCE_NAMES[part.resource]}</span>
        <ResourceIcon resource={part.resource} size={size} />
      </span>
    ),
  );
