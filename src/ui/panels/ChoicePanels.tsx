import { useRef, useState } from 'react';
import { countCards, emptyCounts } from '../../engine/index.ts';
import {
  RESOURCES,
  type Action,
  type PlayerId,
  type Resource,
  type ResourceCounts,
} from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { CardBack, Emblem } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { ResourceCard } from '../components/Cards.tsx';
import { Panel } from '../components/Panel.tsx';
import { HUMAN } from '../game/controller.ts';
import { cardsText, nameOf } from '../text/describe.ts';
import type { PanelProps } from './types.ts';

/** Two ways to choose cards share this: a row of places to fill, and how many are still empty. */
const ChosenCards = ({
  cards,
  places,
  labelOf,
  onTakeBack,
}: {
  cards: Resource[];
  places: number;
  /** What a click on a chosen card does, for screen readers. */
  labelOf: (resource: Resource) => string;
  onTakeBack: (index: number) => void;
}) => {
  const left = places - cards.length;
  return (
    <div className="chosen-cards">
      <p className={left === 0 ? 'chosen-count is-done' : 'chosen-count'} aria-live="polite">
        <b>
          {cards.length} of {places}
        </b>{' '}
        {left === 0 ? 'Ready' : `${left} more to choose`}
      </p>
      <div className="places">
        {Array.from({ length: places }, (_, i) => {
          const card = cards[i];
          return card ? (
            <button
              key={i}
              type="button"
              className="place-card"
              aria-label={labelOf(card)}
              onClick={() => onTakeBack(i)}
            >
              <ResourceCard resource={card} size={26} />
            </button>
          ) : (
            <span key={i} className="place" aria-hidden="true" />
          );
        })}
      </div>
    </div>
  );
};

/** Taking a card back removes its button, so the focus moves to the pile it came from. */
const usePileFocus = () => {
  const piles = useRef<HTMLDivElement>(null);
  const focusPile = (resource: Resource) =>
    piles.current?.querySelector<HTMLElement>(`[data-pile="${resource}"] button`)?.focus();
  return { piles, focusPile };
};

export const DiscardPanel = ({
  snapshot,
  controller,
  act,
  owed,
}: PanelProps & { owed: number }) => {
  const { hand } = snapshot.view.own;
  const [cards, setCards] = useState<ResourceCounts>(emptyCounts);
  const { piles, focusPile } = usePileFocus();
  const chosen = RESOURCES.flatMap((r) => Array<Resource>(cards[r]).fill(r));
  const kept = Object.fromEntries(RESOURCES.map((r) => [r, hand[r] - cards[r]])) as ResourceCounts;
  const discard: Action = { player: HUMAN, type: 'discard', cards };
  const move = (resource: Resource, change: 1 | -1) =>
    setCards({ ...cards, [resource]: cards[resource] + change });

  return (
    <Panel title={`Discard ${owed} ${owed === 1 ? 'card' : 'cards'}`}>
      <p>A 7 was rolled and you hold {countCards(hand)}. Click the cards to give up.</p>
      <div className="pick-and-place">
        <div ref={piles} className="big-cards">
          {RESOURCES.filter((r) => hand[r] > 0).map((resource) => (
            <div key={resource} data-pile={resource}>
              <ActionButton
                className={kept[resource] === 0 ? 'big-card is-used' : 'big-card'}
                label={`More ${RESOURCE_NAMES[resource]} to discard, ${kept[resource]} kept`}
                reason={
                  chosen.length === owed
                    ? 'You have chosen enough. Click a chosen card to take it back.'
                    : kept[resource] === 0
                      ? `You are giving up all your ${RESOURCE_NAMES[resource]}.`
                      : null
                }
                onClick={() => move(resource, 1)}
              >
                <ResourceCard resource={resource} size={48} />
                <span>
                  <b>{kept[resource]}</b> {RESOURCE_NAMES[resource]}
                </span>
              </ActionButton>
            </div>
          ))}
        </div>
        <ChosenCards
          cards={chosen}
          places={owed}
          labelOf={(resource) => `Keep 1 ${RESOURCE_NAMES[resource]} after all`}
          onTakeBack={(index) => {
            const resource = chosen[index]!;
            move(resource, -1);
            focusPile(resource);
          }}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        You keep {cardsText(kept)}.
      </p>
      <div className="choice-foot">
        <ActionButton
          className="button button-primary button-big button-wide"
          reason={controller.whyNot(discard)}
          onClick={() => act(discard)}
        >
          Discard
        </ActionButton>
      </div>
    </Panel>
  );
};

/** More card backs than this would not fit, and the number is written beside them anyway. */
const MOST_BACKS = 5;

export const StealPanel = ({ snapshot, act, victims }: PanelProps & { victims: PlayerId[] }) => (
  <Panel title="Steal from">
    <p>Pick a player. You take one of their cards at random.</p>
    <div className="victims">
      {victims.map((victim) => {
        const { handCount, visiblePoints } = snapshot.view.players[victim]!;
        return (
          <button
            key={victim}
            type="button"
            className="victim"
            onClick={() => act({ player: HUMAN, type: 'steal', victim })}
          >
            <Emblem player={victim} size={52} />
            <span className="victim-name">
              <b>{nameOf(victim)}</b>
              <span>
                {visiblePoints} {visiblePoints === 1 ? 'point' : 'points'}
              </span>
            </span>
            <span className="victim-cards">
              <span className="card-backs">
                {Array.from({ length: Math.min(handCount, MOST_BACKS) }, (_, i) => (
                  <CardBack key={i} size={40} />
                ))}
              </span>
              <span>
                <b>{handCount}</b> {handCount === 1 ? 'card' : 'cards'}
              </span>
            </span>
          </button>
        );
      })}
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
  const { piles, focusPile } = usePileFocus();
  const { supply } = snapshot.view;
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
      <div className="pick-and-place">
        <div ref={piles} className="big-cards">
          {RESOURCES.map((resource) => {
            const left = supply[resource] - chosen.filter((r) => r === resource).length;
            return (
              <div key={resource} data-pile={resource}>
                <ActionButton
                  className={left === 0 ? 'pick big-card is-used' : 'pick big-card'}
                  label={`Take 1 ${RESOURCE_NAMES[resource]}, ${left} in the supply`}
                  reason={
                    chosen.length >= needed
                      ? 'You have chosen enough. Click a chosen card to put it back.'
                      : fits([...chosen, resource])
                        ? null
                        : `The supply has no ${RESOURCE_NAMES[resource]} for you.`
                  }
                  onClick={() => setChosen([...chosen, resource])}
                >
                  <ResourceCard resource={resource} size={48} />
                  <span>
                    <b>{left}</b> {RESOURCE_NAMES[resource]}
                  </span>
                </ActionButton>
              </div>
            );
          })}
        </div>
        <ChosenCards
          cards={chosen}
          places={needed}
          labelOf={(resource) => `Put 1 ${RESOURCE_NAMES[resource]} back`}
          onTakeBack={(index) => {
            setChosen(chosen.filter((_, i) => i !== index));
            focusPile(chosen[index]!);
          }}
        />
      </div>
      <div className="choice-foot">
        <ActionButton
          className="button button-primary button-big button-wide"
          reason={controller.whyNot(play)}
          onClick={() => act(play)}
        >
          Play Harvest
        </ActionButton>
      </div>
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
      <div className="big-cards">
        {RESOURCES.map((option) => (
          <ActionButton
            key={option}
            className="pick big-card"
            pressed={option === resource}
            onClick={() => setResource(option)}
          >
            <ResourceCard resource={option} size={48} />
            <span>{RESOURCE_NAMES[option]}</span>
          </ActionButton>
        ))}
      </div>
      <div className="choice-foot">
        <ActionButton
          className="button button-primary button-big button-wide"
          reason={play ? controller.whyNot(play) : 'Name a resource first.'}
          onClick={() => act(play!)}
        >
          {resource ? `Collect all ${RESOURCE_NAMES[resource]}` : 'Play Monopoly'}
        </ActionButton>
      </div>
    </Panel>
  );
};
