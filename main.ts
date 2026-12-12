// HONK ROUTE — hand-in program for the make.fun maze bounty.
//
// The game itself is the static site under game/ (index.html plus its
// ES modules, no library, no network). This program copies game/ and
// screenshots/ beside this file into the output directory and writes
// dossier.json with the vendored make.fun library, exactly the shape
// the grader re-derives and compares byte for byte.
//
//   node serve.ts                                  play it locally
//   MAKEFUN_OUTPUT_DIR=out node main.ts            hand it in locally
//
// Paths resolve from this file, not the working directory, because the
// grader runs the program from somewhere else with the repo read-only.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

console.log('[honk-route] loading passengers, depot gate ahead');

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
const shotsHere = join(repoRoot, 'screenshots');
if (existsSync(shotsHere)) {
  cpSync(shotsHere, join(outputDir, 'screenshots'), { recursive: true });
}

// The scorer's caps: dossier text budget, at most four screenshots of
// 256 KiB each, and the game tree limits that share /output's own cap.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    '[honk-route] dossier written: ' +
      Buffer.byteLength(dossier) +
      ' bytes, route complete',
  );
} catch (err) {
  if (err instanceof DossierError) {
    console.error('[honk-route] dossier refused: ' + err.message);
    console.error(
      '[honk-route] check screenshots/ (3-4 images, each at most ' +
        '256 KiB, long side at most 1280, short side at least 480) ' +
        'and that game/index.html exists',
    );
    process.exitCode = 1;
  } else {
    throw err;
  }
}
