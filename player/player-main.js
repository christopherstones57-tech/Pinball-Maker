// Entry point of an exported standalone game. It loads game-data.json (the
// tables, start-screen design and window settings packed by Pinball Maker's
// exporter), switches the shared game code into player mode, hooks up local
// high-score storage and starts the custom start screen.

import { PlayScene } from '../src/scenes/PlayScene.js';
import { LeaderboardScene } from '../src/scenes/LeaderboardScene.js';
import { setExternalTables, setScoreAdapter } from '../src/tableData.js';
import { setPlayerMode, setPlayerConfig, normaliseStartConfig } from '../src/playerBridge.js';
import { setMusicTrack } from '../src/music.js';
import { PlayerMenuScene } from './PlayerMenuScene.js';
import { PlayerSelectScene } from './PlayerSelectScene.js';
import { PlayerScoresScene } from './PlayerScoresScene.js';
import { PlayerOptionsScene } from './PlayerOptionsScene.js';
import { PlayerHowToScene } from './PlayerHowToScene.js';
import { createScoreAdapter, hostLog } from './playerRuntime.js';
import { runSelfTest } from './playerSelftest.js';

function showBootError(err) {
  const box = document.getElementById('boot-error');
  const msg = err && err.message ? err.message : String(err || 'Unknown error');
  hostLog(`boot-error: ${msg}`);
  if (!box) return;
  box.hidden = false;
  box.textContent = `The game could not start.\n\n${msg}`;
}

// Table pictures in an export travel as separate files next to game-data.json
// so large GIFs never bloat the JSON. Fetch them back into the table layouts
// before the tables are handed to the game.
async function loadGameMedia(data) {
  const jobs = [];
  const fetchInto = (path, apply) => {
    if (typeof path !== 'string' || !path) return;
    jobs.push(
      fetch(path, { cache: 'no-store' })
        .then((res) => (res.ok ? res.text() : ''))
        .then((text) => {
          if (text) apply(text);
        })
        .catch(() => {})
    );
  };
  for (const t of data.tables || []) {
    const layout = t && t.layout;
    if (!layout || typeof layout !== 'object') continue;
    if (!layout.bg && typeof layout.bgMedia === 'string') {
      fetchInto(layout.bgMedia, (text) => {
        layout.bg = text;
      });
    }
    if (Array.isArray(layout.decals)) {
      for (const d of layout.decals) {
        if (!d || typeof d.src === 'string') continue;
        if (typeof d.media === 'string') {
          fetchInto(d.media, (text) => {
            d.src = text;
          });
        }
      }
    }
  }
  if (jobs.length) await Promise.all(jobs);
}

export function applyExportMusic(cfg) {
  try {
    if (window.localStorage.getItem('pinballMaker.music.v1') !== null) return;
  } catch (e) {
    // storage unavailable: still use the exported track this session
  }
  try {
    setMusicTrack(cfg.start.music);
  } catch (e) {
    // music is optional
  }
}

async function boot() {
  const res = await fetch('game-data.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('game-data.json is missing from this build');
  const data = await res.json();
  if (!data || !Array.isArray(data.tables) || !data.tables.length) {
    throw new Error('This game has no tables');
  }
  await loadGameMedia(data);
  const start = normaliseStartConfig(data.start);
  const win = data.window && typeof data.window === 'object' ? data.window : {};
  const cfg = {
    gameId: String(data.gameId || 'pinball-game'),
    title: String(data.title || 'PINBALL GAME'),
    developer: String(data.developer || ''),
    version: String(data.version || '1.0.0'),
    start,
    window: {
      fullscreen: !!win.fullscreen,
      width: Number(win.width) || 1280,
      height: Number(win.height) || 720,
      vsync: win.vsync !== false
    },
    tables: data.tables.map((t) => ({
      id: String(t.id),
      name: String(t.name || 'PINBALL TABLE'),
      description: String(t.description || ''),
      thumb: typeof t.thumb === 'string' ? t.thumb : null
    }))
  };

  setPlayerMode(true);
  setPlayerConfig(cfg);
  setExternalTables(data.tables, data.tables[0].id);

  const adapter = await createScoreAdapter(!!data.hostStorage);
  if (adapter) setScoreAdapter(adapter);

  applyExportMusic(cfg);
  document.title = cfg.title;

  const gameConfig = {
    type: Phaser.AUTO,
    parent: 'stage',
    backgroundColor: '#04051a',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH
    },
    physics: {
      default: 'arcade',
      arcade: { gravity: { y: 0 }, debug: false }
    },
    input: { activePointers: 3 },
    scene: [
      PlayerMenuScene,
      PlayerSelectScene,
      PlayerScoresScene,
      PlayerOptionsScene,
      PlayerHowToScene,
      PlayScene,
      LeaderboardScene
    ]
  };
  // VSync OFF runs the loop on a timer without display sync. VSync ON (the
  // default) uses the browser's normal animation-frame sync.
  if (cfg.window.vsync === false) {
    gameConfig.fps = { target: 240, limit: 240, forceSetTimeOut: true };
  }

  const game = new Phaser.Game(gameConfig);
  window.game = game;
  hostLog(`player-ready title=${cfg.title} tables=${cfg.tables.length} host=${!!adapter}`);

  const params = new URLSearchParams(window.location.search);
  const selftest = params.get('selftest');
  if (selftest) runSelfTest(game, selftest, cfg);
}

boot().catch((err) => {
  showBootError(err);
  fetch('/__selftest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'boot',
      ok: false,
      checks: [{ name: 'boot', ok: false, detail: String(err && err.message ? err.message : err) }]
    })
  }).catch(() => {});
});
