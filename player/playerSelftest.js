// Automated self-test used by the build pipeline to verify an exported
// executable on Windows. In normal play nothing here runs: the host appends
// ?selftest=1 (first launch) or ?selftest=2 (relaunch, checks saved high
// scores) and the player posts a JSON report to /__selftest before exiting.

import { setActiveTable, getActiveTableName, loadLeaderboard, getTable } from '../src/tableData.js';
import { PLAYER_MENU_ITEMS } from '../src/playerBridge.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      const v = fn();
      if (v) return v;
    } catch (e) {
      // keep polling until timeout
    }
    await wait(120);
  }
  return null;
}

async function hostScores() {
  try {
    const res = await fetch('/__scores', { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

export function runSelfTest(game, mode, cfg) {
  const checks = [];
  const check = (name, ok, detail = '') => {
    checks.push({ name, ok: !!ok, detail: String(detail) });
  };

  const finish = async (ok) => {
    await wait(500);
    try {
      await fetch('/__selftest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, ok: !!ok, checks, title: cfg.title, tables: cfg.tables.length })
      });
    } catch (e) {
      // host stops the process after receiving the report
    }
  };

  (async () => {
    try {
      const menu = await waitFor(() => game.scene.isActive('PlayerMenu') && game.scene.getScene('PlayerMenu'));
      await wait(700);
      check('custom-start-screen', !!menu);
      check(
        'start-menu-buttons',
        !!menu && PLAYER_MENU_ITEMS.every((m) => (menu.menuIds || []).includes(m.id)),
        menu ? (menu.menuIds || []).join(',') : ''
      );
      check('table-count-two', cfg.tables.length === 2, String(cfg.tables.length));

      const tablesScene = await waitFor(() => {
        const m = game.scene.getScene('PlayerMenu');
        if (!m || !m.scene) return null;
        return m;
      });

      if (mode === '2') {
        // Relaunch check: high scores from the first run must still be there.
        const persisted = await hostScores();
        const tableId = cfg.tables[0].id;
        const list = persisted && Array.isArray(persisted[tableId]) ? persisted[tableId] : [];
        check('high-scores-persisted', list.length >= 1 && list.some((e) => e.score >= 4200), `entries=${list.length}`);
        for (let i = 0; i < cfg.tables.length; i++) {
          const t = cfg.tables[i];
          const okSet = setActiveTable(t.id);
          const table = getTable(t.id);
          const blocks = table && table.layout && Array.isArray(table.layout.blocks) ? table.layout.blocks.length : 0;
          const savedEntries = persisted && Array.isArray(persisted[t.id]) ? persisted[t.id] : [];
          check(
            `relaunch-table-${i + 1}`,
            okSet && getActiveTableName() === t.name && blocks >= 0 && savedEntries.length >= 1,
            `${t.name} entries=${savedEntries.length}`
          );
        }
        await finish(checks.every((c) => c.ok));
        return;
      }

      // ---- First launch: load every table, play a little, save a score.
      for (let i = 0; i < cfg.tables.length; i++) {
        const t = cfg.tables[i];
        const okSet = setActiveTable(t.id);
        check(`table-${i + 1}-select`, okSet && getActiveTableName() === t.name, getActiveTableName());
        const table = getTable(t.id);
        const blockCount = table && table.layout && Array.isArray(table.layout.blocks) ? table.layout.blocks.length : 0;

        const starter = tablesScene || menu;
        starter.scene.start('Play');
        const play = await waitFor(() => {
          if (!game.scene.isActive('Play')) return null;
          const p = game.scene.getScene('Play');
          return p && p.sim && p.lay ? p : null;
        });
        await wait(250);
        check(`table-${i + 1}-loads`, !!play && play.tableId === t.id, play ? play.tableId : 'missing');
        check(
          `table-${i + 1}-layout`,
          !!play && Array.isArray(play.layout.blocks) && play.layout.blocks.length === blockCount,
          `${blockCount} blocks`
        );
        if (!play) continue;

        // physics: start a game, launch the ball, let the simulation run
        play.startGame();
        await wait(120);
        const ball = play.sim.ball;
        const startY = ball ? ball.y : NaN;
        play.sim.plunger = 0.95;
        play.launchedOnce = false;
        await wait(900);
        const b2 = play.sim.ball;
        const finite = !!b2 && Number.isFinite(b2.x) && Number.isFinite(b2.y) && Number.isFinite(b2.vx) && Number.isFinite(b2.vy);
        const moved = !!b2 && (Math.abs(b2.y - startY) > 30 || Math.abs(b2.vx) + Math.abs(b2.vy) > 40);
        check(`table-${i + 1}-physics`, finite && moved, finite ? `dy=${Math.round((b2 ? b2.y : 0) - startY)}` : 'non-finite');

        // nudge / tilt system
        play.tiltMeter = 0;
        play.tiltWarned = false;
        play.tilted = false;
        play.tiltCooldown = 0;
        play.nudgeTable(1);
        const m1 = play.tiltMeter;
        play.tiltCooldown = 0;
        play.nudgeTable(1);
        const warned = play.tiltWarned;
        play.tiltCooldown = 0;
        play.nudgeTable(1);
        check(`table-${i + 1}-tilt`, m1 > 0.2 && warned && play.tilted, `meter=${m1.toFixed(2)} warned=${warned} tilted=${play.tilted}`);

        // score, game over and high-score save with initials
        play.addScore(4200 + i * 100, 270, 1200, 0x2ee6ff);
        const gained = play.score;
        play.gameOver();
        await wait(80);
        const canEnter = !!play.initialsEntry && !play.initialsEntry.saved;
        if (canEnter) {
          play.initialsEntry.letters = ['T', 'E', 'S'];
          play.saveInitials();
        }
        const board = loadLeaderboard(t.id);
        check(
          `table-${i + 1}-score-save`,
          gained >= 4200 && board.some((e) => e.score >= 4200 && e.initials === 'TES'),
          `score=${gained} entries=${board.length}`
        );

        // back to the main menu without restarting the game
        play.scene.start('PlayerMenu');
        await waitFor(() => game.scene.isActive('PlayerMenu'));
        await wait(350);
        check(`table-${i + 1}-back-to-menu`, game.scene.isActive('PlayerMenu'));
      }

      // table select screen shows every exported table
      const menuNow = game.scene.getScene('PlayerMenu');
      menuNow.scene.start('PlayerSelect');
      const select = await waitFor(() => game.scene.isActive('PlayerSelect') && game.scene.getScene('PlayerSelect'));
      await wait(300);
      check('table-select-screen', !!select && select.cards.length === cfg.tables.length, select ? `${select.cards.length} cards` : 'missing');
      if (select) {
        select.scene.start('PlayerMenu');
        await waitFor(() => game.scene.isActive('PlayerMenu'));
      }

      await wait(900);
      const saved = await hostScores();
      const firstScores = saved && Array.isArray(saved[cfg.tables[0].id]) ? saved[cfg.tables[0].id] : [];
      check('high-scores-on-disk', firstScores.some((e) => e.score >= 4200), `entries=${firstScores.length}`);

      await finish(checks.every((c) => c.ok));
    } catch (err) {
      check('exception', false, err && err.stack ? String(err.stack).slice(0, 400) : String(err));
      await finish(false);
    }
  })();
}
