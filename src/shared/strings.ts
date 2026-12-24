import type { BoardType, DevCard, Resource, Terrain } from '../engine/types.ts';

/** The one place the game's name lives. Rename it here. */
export const GAME_TITLE = 'Tidehold';

/** Seat 0 is always the person playing. */
export const PLAYER_NAMES = ['You', 'Maren', 'Tobias', 'Ines'] as const;

export const RESOURCE_NAMES: Record<Resource, string> = {
  wood: 'wood',
  brick: 'brick',
  sheep: 'sheep',
  wheat: 'wheat',
  rock: 'rock',
};

export const TERRAIN_NAMES: Record<Terrain, string> = {
  forest: 'forest',
  hills: 'hills',
  pasture: 'pasture',
  fields: 'fields',
  mountains: 'mountains',
  desert: 'desert',
};

export const DEV_CARD_NAMES: Record<DevCard, string> = {
  knight: 'Knight',
  victoryPoint: 'Victory Point',
  roadBuilder: 'Road Builder',
  harvest: 'Harvest',
  monopoly: 'Monopoly',
};

export const DEV_CARD_EFFECTS: Record<DevCard, string> = {
  knight: 'Move the robber and steal a card. Three played Knights earn Largest Army.',
  victoryPoint: 'Worth 1 point. It counts at once and stays hidden until you win.',
  roadBuilder: 'Place 2 roads for free.',
  harvest: 'Take any 2 resource cards from the supply.',
  monopoly: 'Name a resource. Every opponent gives you all they hold of it.',
};

export const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;
/** In seconds; 0 is off. */
export const TURN_LIMIT_NAMES = {
  0: 'Off',
  60: '60 s',
  90: '90 s',
  120: '120 s',
} as const;

export const SPEED_NAMES = {
  slow: 'Slow',
  medium: 'Medium',
  fast: 'Fast',
  instant: 'Instant',
} as const;

export const BOARD_TYPE_TEXT: Record<BoardType, { name: string; detail: string }> = {
  classic: { name: 'Classic', detail: 'The fixed beginner island. Good for a first game.' },
  randomTiles: {
    name: 'Random tiles',
    detail: 'Shuffled land and harbors. Numbers follow the usual spiral.',
  },
  randomAll: {
    name: 'Random tiles and numbers',
    detail: 'Everything is shuffled. No 6 or 8 side by side, and no equal numbers side by side.',
  },
  custom: { name: 'Create your own', detail: 'Paint the land, numbers and harbors yourself.' },
};

export const HOUSE_RULE_TEXT = {
  friendlyRobber: {
    name: 'Friendly robber',
    detail: 'The robber leaves players with 2 or fewer visible points alone.',
  },
  eventDeck: {
    name: 'Event deck',
    detail: 'Draw rolls from a deck of all 36 dice results, so luck evens out.',
  },
  marketDay: {
    name: 'Market day',
    detail: 'After a 12, everyone may make one trade offer to anyone.',
  },
  tradeFirst: {
    name: 'Trade first, then build',
    detail: 'Once you build or buy something, you can’t trade for the rest of your turn.',
  },
} as const;

/** The keyboard cheat sheet. Handlers live in src/ui/screens/useShortcuts.ts. */
export const SHORTCUTS: { title: string; keys: [key: string, does: string][] }[] = [
  {
    title: 'Your turn',
    keys: [
      ['R', 'Roll the dice'],
      ['1', 'Build a road'],
      ['2', 'Build a settlement'],
      ['3', 'Build a city'],
      ['4', 'Buy a development card'],
      ['T', 'Trade'],
      ['E', 'End your turn'],
    ],
  },
  {
    title: 'Development cards',
    keys: [
      ['K', 'Play a Knight'],
      ['B', 'Play Road Builder'],
      ['H', 'Play Harvest'],
      ['M', 'Play Monopoly'],
    ],
  },
  {
    title: 'On the board',
    keys: [
      ['Arrows', 'Move between legal spots'],
      ['Enter', 'Choose a spot, then confirm it'],
      ['Esc', 'Cancel, or open the menu and pause'],
      ['Q', 'Emotes'],
    ],
  },
  {
    title: 'When you get an offer',
    keys: [
      ['A', 'Accept'],
      ['D', 'Decline'],
      ['C', 'Counter'],
    ],
  },
  {
    title: 'Any time',
    keys: [
      ['Space', "Skip the dice, or ahead in opponents' turns"],
      ['S', 'Turn the coach on or off'],
      ['L', 'Show the log'],
      ['?', 'Show this list'],
    ],
  },
];
