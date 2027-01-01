// End-to-end test for the Windows game exporter, run by CI on Windows:
//   1. Packages two test tables into a real .exe using the same exporter code
//      the app uses (payload.js / zip.js / peicon.js).
//   2. Copies the .exe to a clean temporary folder (portable game).
//   3. Launches it with --selftest=1: the exported game boots its custom start
//      screen, loads both tables, runs physics, tests nudge/tilt, saves a high
//      score with initials and returns to the menu without restarting.
//   4. Launches the same .exe again with --selftest=2 to verify high scores
//      persisted on disk after closing the game.
//
// Usage: node scripts/test-export.mjs <path-to-host-exe>

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  PAYLOAD_FILES,
  PLAYER_ENTRY,
  assemblePayloadFiles,
  buildExecutable,
  buildExportConfig,
  exeFileName
} from '../src/export/payload.js';
import { makeIconDib, parsePeIconSlots, iconSizes, isPeExe } from '../src/export/peicon.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hostPath = path.resolve(process.argv[2] || path.join(ROOT, 'out', 'Pinball-Player-Host.exe'));
const outDir = path.join(ROOT, 'out');

function fail(message, extra) {
  console.error(`\nEXPORT TEST FAILED: ${message}`);
  if (extra) console.error(extra);
  process.exit(1);
}

function makeTestIcon(size) {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = x + 0.5 - size / 2;
      const dy = y + 0.5 - size / 2;
      const d = Math.hypot(dx, dy) / (size / 2);
      const ring = d > 0.55 && d < 0.82;
      rgba[i] = ring ? 46 : Math.round(30 + 80 * (1 - d));
      rgba[i + 1] = ring ? 230 : Math.round(60 + 120 * (1 - d));
      rgba[i + 2] = ring ? 255 : Math.round(120 + 100 * (1 - d));
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

function makeTableLayout(variant) {
  const blocks = [
    { type: 'bumper', x: 270, y: 520, r: 30, bounce: 0.55, points: 100, color: 0x2ee6ff },
    { type: 'bumper', x: 150, y: 780, r: 30, bounce: 0.55, points: 100, color: 0xff3fb4 },
    { type: 'sling', x: 122, y: 1500, rot: 0, scale: 1, flip: false, kick: 780, points: 50, color: 0xff3fb4 },
    { type: 'targets', x: 330, y: 640, rot: 0, count: 3, points: 100, resetDelay: 2, color: 0xffb31f },
    { type: 'spinner', x: 270, y: 900, rot: 0, spinSpeed: 1, points: 50, color: 0x4dffb8 },
    { type: 'light', x: 200, y: 400, size: 10, blink: 0.5, color: 0xffb31f }
  ];
  if (variant === 2) {
    blocks.push({ type: 'bumper', x: 380, y: 820, r: 32, bounce: 0.6, points: 150, color: 0xffb31f });
    blocks.push({ type: 'wall', x: 270, y: 1150, rot: 0, len: 140, bounce: 0.42, color: 0x9a6bff });
  }
  return {
    bg: null,
    angle: variant === 2 ? 7.5 : 6.5,
    colors: {
      flipperL: 0x2ee6ff,
      flipperR: 0xff3fb4,
      plunger: 0xffb31f,
      outline: null,
      scoreboard: 0xffb31f
    },
    customBlocks: [],
    missions: [],
    decals: [],
    blocks
  };
}

function readPayloadSourceFiles() {
  const files = [];
  for (const rel of [PLAYER_ENTRY, ...PAYLOAD_FILES]) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) fail(`Missing payload resource: ${rel}`);
    files.push({ name: rel, data: new Uint8Array(fs.readFileSync(full)) });
  }
  return files;
}

function runExe(exePath, arg, timeoutMs) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(exePath, [arg], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ code: -1, output: String(e) });
      return;
    }
    let output = '';
    child.stdout.on('data', (d) => {
      output += d.toString();
    });
    child.stderr.on('data', (d) => {
      output += d.toString();
    });
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch (e) {
        // ignore
      }
      output += '\n[killed after timeout]';
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, output: `${output}\n${err}` });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

function gameDataDir(gameId) {
  const local = process.env.LOCALAPPDATA;
  const base = local && local.trim() ? path.join(local, 'PinballGames') : path.join(os.homedir(), '.pinball-games');
  return path.join(base, gameId);
}

async function runSelftest(exePath, mode, dataDir) {
  const resultPath = path.join(dataDir, 'selftest-result.json');
  const logPath = path.join(dataDir, 'player.log');
  try {
    fs.rmSync(resultPath, { force: true });
  } catch (e) {
    // ignore
  }
  const run = await runExe(exePath, `--selftest=${mode}`, 150000);
  let result = null;
  if (fs.existsSync(resultPath)) {
    try {
      result = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
    } catch (e) {
      result = null;
    }
  }
  const log = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
  if (!result) {
    fail(
      `selftest ${mode}: the exported game did not report a result (exit ${run.code})`,
      `${run.output}\n--- player.log ---\n${log}`
    );
  }
  console.log(`Selftest ${mode}: ${result.ok ? 'PASS' : 'FAIL'}`);
  for (const c of result.checks || []) {
    console.log(`  [${c.ok ? 'ok' : 'FAIL'}] ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
  }
  if (!result.ok) {
    fail(`selftest ${mode} reported failing checks`, `${run.output}\n--- player.log ---\n${log}`);
  }
  const failed = (result.checks || []).filter((c) => !c.ok);
  if (failed.length) fail(`selftest ${mode} had failing checks`);
  return result;
}

async function main() {
  if (!fs.existsSync(hostPath)) fail(`Player host not found: ${hostPath}`);
  const hostBytes = new Uint8Array(fs.readFileSync(hostPath));
  if (!isPeExe(hostBytes)) fail('Player host is not a PE executable');

  const tables = [
    {
      id: 'test-table-space',
      name: 'Space Adventure',
      description: 'TEST TABLE ONE · NEON BUMPERS AND TARGETS',
      thumb: null,
      updatedAt: Date.now(),
      layout: makeTableLayout(1)
    },
    {
      id: 'test-table-castle',
      name: 'Haunted Castle',
      description: 'TEST TABLE TWO · STEEP INCLINE AND EXTRA WALL',
      thumb: null,
      updatedAt: Date.now(),
      layout: makeTableLayout(2)
    }
  ];

  const state = {
    title: 'Pinball Test Game',
    developer: 'Pinball Maker CI',
    version: '1.0.0',
    exeName: 'Pinball Test Game',
    bg: 'preset:grid',
    customBg: null,
    logo: null,
    music: 0,
    colours: 'neon',
    buttons: 'neon',
    fullscreen: false,
    resolution: '1280x720',
    vsync: true
  };
  const config = buildExportConfig(state, tables);

  // Custom icon for the exported game: verifies the PE icon resource patch.
  const iconDibs = {};
  for (const size of iconSizes()) iconDibs[size] = makeIconDib(makeTestIcon(size), size, size);

  const sourceFiles = readPayloadSourceFiles();
  const payloadFiles = assemblePayloadFiles({ config, tables, files: sourceFiles });
  const built = buildExecutable({ hostBytes, files: payloadFiles, iconDibs });
  if (built.warnings.length) console.warn('Warnings:', built.warnings.join(' | '));
  if (built.iconPatched !== built.iconTotal || built.iconTotal !== iconSizes().length) {
    fail(`Icon patch expected ${iconSizes().length} icons, patched ${built.iconPatched}/${built.iconTotal}`);
  }
  const slots = parsePeIconSlots(built.bytes);
  for (const slot of slots) {
    const dib = iconDibs[Math.min(slot.width, slot.height)];
    if (!dib) continue;
    if (slot.size !== dib.length) fail(`Icon slot ${slot.width}px has size ${slot.size}, expected ${dib.length}`);
  }

  const fileName = exeFileName(config.exeName);
  fs.mkdirSync(outDir, { recursive: true });
  const builtExePath = path.join(outDir, fileName.replace(/ /g, '-'));
  fs.writeFileSync(builtExePath, built.bytes);
  console.log(`Built ${builtExePath} (${(built.bytes.length / (1024 * 1024)).toFixed(1)} MB, payload ${(built.payloadSize / 1024).toFixed(0)} KB)`);

  // Portable check: copy the exe alone to a fresh temp folder and run it there.
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pinball-export-test-'));
  const portableExe = path.join(sandbox, fileName);
  fs.copyFileSync(builtExePath, portableExe);

  const dataDir = gameDataDir(config.gameId);
  fs.rmSync(dataDir, { recursive: true, force: true });

  console.log(`Launching ${portableExe} (selftest 1: start screen, tables, physics, tilt, scores)`);
  await runSelftest(portableExe, '1', dataDir);

  console.log(`Launching ${portableExe} again (selftest 2: persistence after closing)`);
  await runSelftest(portableExe, '2', dataDir);

  const scoresPath = path.join(dataDir, 'scores.json');
  if (!fs.existsSync(scoresPath)) fail('scores.json was not written next to the game data');
  const savedScores = JSON.parse(fs.readFileSync(scoresPath, 'utf8'));
  const totalEntries = Object.values(savedScores).reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0);
  if (totalEntries < 2) fail(`Expected saved high scores for both tables, found ${totalEntries}`);
  console.log(`High scores on disk: ${totalEntries} entries for ${Object.keys(savedScores).length} tables`);

  console.log('\nEXPORT TEST PASSED: the standalone Windows game launched, showed its custom start screen, loaded both tables, ran physics and tilt, saved high scores and remembered them after closing.');
}

main().catch((err) => {
  fail(String(err && err.stack ? err.stack : err));
});
