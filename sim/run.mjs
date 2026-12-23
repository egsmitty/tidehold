// Bundles one of the TypeScript commands in this folder, plus the worker its games run in, and
// starts it: node sim/run.mjs sim|bench|tune|learn [flags]. Node 20 can't run TypeScript directly.
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const [command, ...flags] = process.argv.slice(2);
if (!['sim', 'bench', 'tune', 'learn'].includes(command))
  throw new Error(`Unknown command: ${command}`);

const folder = dirname(fileURLToPath(import.meta.url));
// The process id keeps commands that run at the same time out of each other's way.
const outdir = join(folder, '..', '.cache', 'sim', String(process.pid));

process.on('exit', () => rmSync(outdir, { recursive: true, force: true }));
process.on('SIGINT', () => process.exit(130));
process.setSourceMapsEnabled(true);

await build({
  entryPoints: { main: join(folder, `${command}.ts`), worker: join(folder, 'worker.ts') },
  outdir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  sourcemap: 'inline',
  logLevel: 'warning',
});

process.argv = [process.argv[0], command, ...flags];
await import(pathToFileURL(join(outdir, 'main.mjs')).href);
