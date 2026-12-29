# Pinball Maker

Version 0.1.0

A neon HD pinball game and table builder. Play a full physics pinball table — plunger, flippers, glowing bumpers, slingshots and drain — then build your own table in the Table Maker: place, drag, rotate, tweak, duplicate, delete, undo, clear, save, and set a PNG/JPG background photo before previewing your table instantly.

Everything runs client-side with no build step: plain HTML, CSS, ES modules and a vendored Phaser 4 runtime.

## Features

- **Play** — launch the steel ball with the plunger, work the left and right flippers, score on bumping neon bumpers and slingshots, three balls per game, a live score HUD, pause, and a Game Over screen with Restart.
- **Table Maker** — a palette of bumpers and slingshots, drag to place and move with grid snapping, resize bumpers, rotate slingshots, change points and colours, duplicate, delete, undo, clear, Save (becomes the active table) and Play (instant live preview).
- **Photo backgrounds** — pick a PNG or JPG from the device in the Maker; it is cover-cropped into the playfield with a dark veil so the neon walls and ball stay readable, and saved with the active table.
- **Controls** — left/right arrows or A/D (or on-screen buttons) for flippers; hold/release Space (or on-screen Launch) for the plunger; M for the Maker; P/Esc pause; R restart. Touch and keyboard both work everywhere; the on-screen controls appear only on touch screens.
- **Responsive** — fits portrait phones, tablets and wide desktop windows, rotating the table in landscape.

## Project layout

```
index.html              App shell (Phaser is a classic script from vendor/)
game.json               Game metadata
styles/main.css         Page styling
src/main.js             Phaser game configuration and scene list
src/table.js            Fixed table geometry and physics constants
src/tableData.js        Editable layout (bumpers, slingshots, photo), storage
src/physics.js          Ball, flipper, bumper and slingshot physics
src/art.js              Code-drawn HD artwork and backgrounds
src/uiart.js            Neon UI textures
src/hud.js              Score / balls HUD strip
src/chip.js             Icon chip button helper
src/layout.js           Responsive layout calculations
src/scenes/PlayScene.js Playable table scene
src/scenes/MakerScene.js Table Maker scene
src/haptics.js          Haptic effects
src/icons.js            Lucide symbol textures
scripts/check-syntax.mjs Syntax check used by CI
desktop/                Tauri Windows wrapper (src-tauri: Rust shell and config)
publishing/             GameJolt publishing kit (listing copy, artwork, README)
.github/workflows/      CI: Windows exe, HTML5 zip, GitHub Pages and GameJolt artwork
vendor/                 Phaser 4 runtime and icon symbols (with licenses)
assets/icon.png         App icon
```

## Builds

- **Browser / HTML5:** zip `index.html`, `game.json`, `src/`, `styles/`, `vendor/` and `assets/` and upload as an HTML5 build.
- **Windows `.exe`:** built by the GitHub Actions workflow in `desktop/` (Tauri 2 + WebView2) and published to the `dist` branch and a GitHub release.
- **GitHub Pages:** the same browser app is published automatically from `main`.
