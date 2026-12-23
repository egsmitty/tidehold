import process from 'node:process';
import { parentPort } from 'node:worker_threads';
import { playGame } from './game.ts';
import type { GameSpec } from './game.ts';

// Stack traces then point at the TypeScript source instead of the bundle.
process.setSourceMapsEnabled(true);

parentPort!.on('message', (spec: GameSpec) => parentPort!.postMessage(playGame(spec)));
