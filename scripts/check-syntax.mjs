// Syntax check for every ES module the game runs. There is no bundler, so
// this catches the typo that would otherwise be a black screen.
// Runs under Node with `node scripts/check-syntax.mjs`.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', 'vendor', 'desktop', '.git', 'out', 'dist', 'publishing']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      walk(path.join(dir, entry.name), out);
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

const files = walk(ROOT).filter((f) => !f.includes(`${path.sep}scripts${path.sep}`));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pinball-syntax-'));
let failed = 0;

files.forEach((file, i) => {
  const copy = path.join(tmp, `check-${i}.mjs`);
  fs.copyFileSync(file, copy);
  try {
    execFileSync(process.execPath, ['--check', copy], { stdio: 'pipe' });
  } catch (err) {
    const msg = String(err.stderr || err.message || err).split('\n').slice(0, 6).join('\n');
    console.error(`Syntax error in ${path.relative(ROOT, file)}:\n${msg}`);
    failed++;
  }
});

fs.rmSync(tmp, { recursive: true, force: true });

if (failed) {
  console.error(`${failed} file(s) failed syntax check`);
  process.exit(1);
}
console.log(`Syntax OK: ${files.length} file(s) checked`);
