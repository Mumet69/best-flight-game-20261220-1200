// main.ts — hands the Cendrawasih game in: copies game/ and screenshots/
// to the output directory and writes dossier.json via the kit vendor helper.
import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

function copyTreeSorted(src: string, dst: string): void {
  mkdirSync(dst, { recursive: true });
  const entries = readdirSync(src, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const from = join(src, entry.name);
    const to = join(dst, entry.name);
    if (entry.isDirectory()) copyTreeSorted(from, to);
    else if (entry.isFile()) cpSync(from, to);
  }
}

for (const name of ['game', 'screenshots']) {
  const src = join(here, name);
  if (!statSync(src).isDirectory()) throw new Error(`missing ${name}/ directory`);
  const dst = join(outputDir, name);
  rmSync(dst, { recursive: true, force: true });
  copyTreeSorted(src, dst);
}

const dossier = buildDossier(outputDir, { text_max_bytes: 163_840 });
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`cendrawasih: wrote game, screenshots and dossier.json to ${outputDir}`);
