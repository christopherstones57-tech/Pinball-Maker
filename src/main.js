// Entry point: the Phaser game configuration and nothing else. Gameplay lives
// in scenes under src/scenes/.

import { PlayScene } from './scenes/PlayScene.js';
import { MakerScene } from './scenes/MakerScene.js';
import { TablesScene } from './scenes/TablesScene.js';
import { LeaderboardScene } from './scenes/LeaderboardScene.js';
import { PlayerMenuScene } from '../player/PlayerMenuScene.js';
import { hydrateTableImages } from './tableData.js';

async function boot() {
  // Table pictures (GIFs and photos) live in IndexedDB, so load them before
  // the first scene reads a table. The rest of the app stays synchronous.
  try {
    await hydrateTableImages();
  } catch (e) {
    // fall back to localStorage-only storage
  }

  // On window so the running game can be inspected from outside the module graph.
  window.game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'stage',
    backgroundColor: '#04051a',

    scale: {
      // The panel can be any shape, a phone's or a wide window's, and can change
      // size, so the game fills whatever it is given rather than assuming a
      // fixed resolution.
      // Scenes read this.scale.gameSize instead of hardcoding width and height.
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH
    },

    // Arcade physics is set up but idle: gravity is zero until a scene asks for
    // it, so a game that does not need physics pays nothing for it being here.
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { y: 0 },
        debug: false
      }
    },

    input: {
      // Phaser tracks one pointer by default, which silently breaks on-screen
      // controls: holding a direction pad and tapping jump is two fingers down
      // at once, and the second tap would never register.
      activePointers: 3
    },

    // PlayerMenuScene is only started for the exporter's start-screen preview.
    scene: [PlayScene, MakerScene, TablesScene, LeaderboardScene, PlayerMenuScene]
  });
}

boot();
