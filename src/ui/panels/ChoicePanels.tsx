import { useState } from 'react';
import { countCards, emptyCounts } from '../../engine/index.ts';
import {
  RESOURCES,
  type Action,
  type PlayerId,
  type Resource,
  type ResourceCounts,
} from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { CardBack, Emblem, ResourceIcon } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { ResourceCard } from '../components/Cards.tsx';
import { Stepper } from '../components/controls.tsx';
import { Panel } from '../components/Panel.tsx';
import { HUMAN } from '../game/controller.ts';
import { cardsText, joinWords, nameOf } from '../text/describe.ts';
import type { PanelProps } from './types.ts';

export const DiscardPanel = ({
  snapshot,
  controller,
  act,
  owed,
}: PanelProps & { owed: number }) => {
  const { hand } = snapshot.view.own;
  const [cards, setCards] = useState<ResourceCounts>(emptyCounts);
  const chosen = countCards(cards);
  const kept = Object.fromEntries(RESOURCES.map((r) => [r, hand[r] - cards[r]])) as ResourceCounts;
  const discard: Action = { player: HUMAN, type: 'discard', cards };

  return (
    <Panel title={`Discard ${owed} ${owed === 1 ? 'card' : 'cards'}`}>
      <p>A 7 was rolled and you hold {countCards(hand)} cards. Choose which to give up.</p>
      <ul className="discard-list">
        {RESOURCES.filter((r) => hand[r] > 0).map((resource) => (
          <li key={resource}>
            <ResourceIcon resource={resource} size={30} />
            <span className="discard-name">
              {RESOURCE_NAMES[resource]}
              <small>keep {kept[resource]}</small>
            </span>
            <Stepper
              label={`${RESOURCE_NAMES[resource]} to discard`}
              value={cards[resource]}
              max={Math.min(hand[resource], cards[resource] + owed - chosen)}
              onChange={(count) => setCards({ ...cards, [resource]: count })}
            />
          </li>
        ))}
      </ul>
      <p className="keep-line" aria-live="polite">
        <b>
          {chosen} of {owed} chosen.
        </b>{' '}
        You keep {cardsText(kept)}.
      </p>
      <ActionButton
        className="button button-primary button-wide"
        reason={controller.whyNot(discard)}
        onClick={() => act(discard)}
      >
        Discard
      </ActionButton>
    </Panel>
  );
};

export const StealPanel = ({ snapshot, act, victims }: PanelProps & { victims: PlayerId[] }) => (
  <Panel title="Steal from">
    <p>You take one card at random.</p>
    <div className="victims">
      {victims.map((victim) => (
        <button
          key={victim}
          type="button"
          className="victim"
          onClick={() => act({ player: HUMAN, type: 'steal', victim })}
        >
          <Emblem player={victim} size={40} />
          <span>
            <b>{nameOf(victim)}</b>
            <small>
              {snapshot.view.players[victim]!.handCount} cards,{' '}
              {snapshot.view.players[victim]!.visiblePoints} points
            </small>
          </span>
          <CardBack size={34} />
        </button>
      ))}
    </div>
  </Panel>
);

const sameCards = (a: readonly Resource[], b: readonly Resource[]) =>
  [...a].sort().join() === [...b].sort().join();

export const HarvestPanel = ({
  snapshot,
  controller,
  act,
  onClose,
}: PanelProps & { onClose: () => void }) => {
  const [chosen, setChosen] = useState<Resource[]>([]);
  const options = snapshot.legal.flatMap((a) => (a.type === 'playHarvest' ? [a.resources] : []));
  const needed = options[0]?.length ?? 0;
  /** Whether some legal pair still contains these cards. */
  const fits = (cards: Resource[]) =>
    options.some((option) =>
      cards.length === option.length ? sameCards(cards, option) : option.includes(cards[0]!),
    );
  const play: Action = { player: HUMAN, type: 'playHarvest', resources: chosen };

  return (
    <Panel title="Harvest" onClose={onClose}>
      <p>Take {needed === 1 ? 'the last card' : 'any 2 cards'} from the supply.</p>
      <div className="pick-row">
        {RESOURCES.map((resource) => (
          <ActionButton
            key={resource}
            className="pick"
            label={`Add 1 ${RESOURCE_NAMES[resource]}`}
            reason={
              chosen.length >= needed
                ? 'You have chosen enough. Clear the choice to change it.'
                : fits([...chosen, resource])
                  ? null
                  : `The supply has no ${RESOURCE_NAMES[resource]} for you.`
            }
            onClick={() => setChosen([...chosen, resource])}
          >
            <ResourceIcon resource={resource} size={34} />
            <span>{RESOURCE_NAMES[resource]}</span>
          </ActionButton>
        ))}
      </div>
      <div className="chosen" aria-live="polite">
        <span className="sr-only">
          Chosen: {joinWords(chosen.map((r) => RESOURCE_NAMES[r])) || 'nothing yet'}
        </span>
        {Array.from({ length: needed }, (_, i) =>
          chosen[i] ? (
            <ResourceCard key={i} resource={chosen[i]} />
          ) : (
            <span key={i} className="empty-card" aria-hidden="true" />
          ),
        )}
        {chosen.length > 0 && (
          <button type="button" className="button button-small" onClick={() => setChosen([])}>
            Clear
          </button>
        )}
      </div>
      <ActionButton
        className="button button-primary button-wide"
        reason={controller.whyNot(play)}
        onClick={() => act(play)}
      >
        Play Harvest
      </ActionButton>
    </Panel>
  );
};

export const MonopolyPanel = ({
  controller,
  act,
  onClose,
}: PanelProps & { onClose: () => void }) => {
  const [resource, setResource] = useState<Resource | null>(null);
  const play: Action | null = resource && { player: HUMAN, type: 'playMonopoly', resource };

  return (
    <Panel title="Monopoly" onClose={onClose}>
      <p>Name a resource. Every opponent gives you all they hold of it.</p>
      <div className="pick-row">
        {RESOURCES.map((option) => (
          <ActionButton
            key={option}
            className="pick"
            pressed={option === resource}
            onClick={() => setResource(option)}
          >
            <ResourceIcon resource={option} size={34} />
            <span>{RESOURCE_NAMES[option]}</span>
          </ActionButton>
        ))}
      </div>
      <ActionButton
        className="button button-primary button-wide"
        reason={play ? controller.whyNot(play) : 'Name a resource.'}
        onClick={() => act(play!)}
      >
        {resource ? `Collect all ${RESOURCE_NAMES[resource]}` : 'Play Monopoly'}
      </ActionButton>
    </Panel>
  );
};
