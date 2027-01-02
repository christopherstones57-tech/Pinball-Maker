# Pinball Maker

Version 0.7.12

A neon HD pinball game and table builder with a built-in Windows game exporter. Play a full physics pinball table — plunger, flippers, glowing bumpers, slingshots, drain, multiball and tilt — then build your own table in the Table Maker: place, drag, rotate, tweak, duplicate, delete, undo, clear, save, and set a PNG/JPG background before previewing your table instantly. Share any table as a copyable code or JSON file, import one into a free slot, and export up to five tables as a standalone Windows `.exe` with its own custom start screen, icon and high scores.

Everything runs client-side with no build step: plain HTML, CSS, ES modules and a vendored Phaser 4 runtime.

## Features

- **Windows game exporter** — on the Tables screen tap **EXPORT AS WINDOWS GAME (.EXE)** to open the export settings window: set the game title, developer, version, executable filename and game icon; tick 1–5 tables and give each a short description; design the custom start screen (built-in or custom background image, logo, menu music, menu colours, button appearance) with a live **PREVIEW START SCREEN**; choose fullscreen or windowed play, resolution and VSync; then press **BUILD EXE**. The exporter packages the standalone Windows player, every resource the chosen tables need (blocks, custom blocks, colours, angles, missions, backgrounds, picture layers, sounds, music, physics) and builds one portable Windows 10/11 `.exe` with your icon, custom start screen, table select screen, options, how-to-play, per-table high scores and an EXIT GAME button. The game runs offline, keeps high scores locally in `%LOCALAPPDATA%\\PinballGames\\<game>\\scores.json`, and needs neither Pinball Maker nor an internet connection to play. The Windows player host is built by the GitHub Actions workflow and served from the `dist` branch; the exporter caches it on the device after the first download.
- **Play** — launch the steel ball with the plunger, work the left and right flippers, score on glowing bumpers, slingshots, drop targets, spinners, rollovers and rails, with three balls per game, pause, and a Game Over screen with Restart. Complete a lit drop-target bank or land a rapid bumper combo to start a two-extra-ball multiball: live balls collide with each other, scoring doubles while more than one ball is live, and a ball is only lost when the last one drains.
- **Nudge and tilt** — N or Shift + Left/Right (plus gamepad Y and on-screen NUDGE buttons) shove the table sideways. A TILT meter on the playfield fills with every nudge and drains over time; two nudges inside the window flash TILT WARNING with a beep, and a third triggers TILT, sounds a buzzer and cuts off the flippers and plunger for the rest of the ball.
- **Start screen** — an animated attract-mode title screen for every table with flashing lights, ball selector, table angle, 1P/2P choice, high score and a big Play button.
- **High scores** — every table keeps its own local top-ten leaderboard. A qualifying score asks for three-letter initials on Game Over and is saved with the chosen ball and table angle; the HIGH SCORES button on the start screen opens a full-screen pixel-art leaderboard with gold, silver and bronze top ranks, the newest entry in cyan, a CLEAR SCORES button with confirmation and an empty state.
- **Pixel scoreboard** — a chunky LED score display with rolling, flashing digits and an animated feature strip (bumpers firing, combo meter, lane lights, a multiball indicator that shows how many balls are live, pixel equalizer).
- **Neon show** — bloom, streak reflections and glass sheen on the playfield, sparks on bumper hits, a chase light show on start and jackpots, screen shake on hard hits, animated depth backdrop, and a one-way gate that stops the ball falling back to the plunger.
- **Ball selector** — eight pinballs with their own HD looks and physics: steel, chrome, neon orb, golden, rubber, heavy iron, comet and rainbow.
- **Table angle** — set the incline from 3° to 10°; gravity and speeds scale so each angle plays differently, and the table tilts visibly in 3D-styled HD art.
- **Game speed** — choose a speed from 1 to 5, slow to very fast, on the start screen.
- **Music** — fifteen original synthesized tunes ranging from happy hardcore through hard dance, punk, rock and metal to thrash, each a long evolving arrangement; pick and switch them in the audio panel, or import your own WAV, MP3, OGG or MP4 audio file as an extra track that loops while you play.
- **Magnet crane** — a swinging crane with a magnet that lifts the ball, carries it across and drops it, plus big, mini and star drop targets.
- **Missions** — set up to five hit-count missions per table in the Maker; finishing them all awards the jackpot.
- **Sound effects** — every block, flipper, plunger, drain, bonus and game over is synthesized with Web Audio, with editable pitch, waveform, decay, sweep and noise per block plus master volume and mute.
- **256-colour palette** — every block, custom block and table colour (left/right flippers, plunger, table outline and the dot-matrix scoreboard) can be picked from a 256-swatch colour grid.
- **Table Maker** — a full block library with loop rails, uphill left/right loop ramps and left/right loop blocks, four built-in retro chrome-ringed bumpers (red, purple, amber, blue), a solid-sided stainless steel jump ramp that captures and launches the ball, a solid bullseye jump target with solid chrome posts that only flashes and awards its player-chosen big score to a ball launched from a jump ramp, a photographic PNG drop target with fully solid sides that only drops from the front, five built-in pixel insert lights (green arrow, purple shield, colour ring, green chevrons and cyan arc) whose edges can be switched solid or left as roll-over lights, custom block creator, ramp builder, zoom from 100% to 500% with on-screen buttons, a slider, pinch or mouse wheel, drag-to-pan when zoomed in for accurate placement, drag to place and move with grid snapping, duplicate, delete, undo, clear, Save and Play (instant live preview).
- **Photo backgrounds** — pick one of seven built-in backdrops drawn in code (Neon Pinball, Stonkies Pinball, Neon City, Gothic Moon, Desert Sphinx, Cursed Arcade and Dragon Castle), or a PNG/JPG from the device; imported backgrounds are cover-cropped into the playfield with a dark veil so the neon walls and ball stay readable, saved to My Backgrounds so any table can reuse them, and kept with the active table. Imported GIFs are added as animated imported pictures that keep moving in the Maker and in play, and can be dragged, resized (with the corner handle or the +/- buttons) and rotated live without interrupting the animation. Select any picture or GIF and tap the scanner button to trace its edges into a visible solid outline the ball bounces off. Import more pictures with the picture button and place, resize and rotate them onto the background. Export a transparent empty-table PNG template to draw over in GIMP or another art app, then import it back as the background.
- **Share and import tables** — tap the share button on any saved table to build a compact share code containing its blocks, custom blocks, colours, angle, missions, background and picture layers; copy the code or download it as a JSON file. Import a pasted code or downloaded JSON from the Tables screen to recreate the table exactly in a free slot.
- **Spinners** — any touch of the ball spins a spinner, and rim hits spin it faster and score more.
- **Controls** — left/right arrows or A/D (or on-screen buttons/joystick) for flippers; hold/release Space for the plunger; N or Shift+Left/Right for nudge, with a tilt meter and TILT on the third quick nudge; gamepad LT/RT flippers, A launch, Y nudge; M for the Maker (or Main Menu in an exported game); T rotate table; P/Esc pause; R restart. In the Maker, use the zoom dock, pinch or mouse wheel to zoom, drag empty table space to pan when zoomed in, and press +/− or 0 to zoom or fit; Delete or Backspace removes the selected block or highlighted imported picture. Touch and keyboard both work everywhere.
- **Responsive** — fits portrait phones, tablets and wide desktop windows, rotating the table in landscape.

## Project layout

```
index.html              App shell (Phaser is a classic script from vendor/)
game.json               Game metadata
styles/main.css         Page styling
src/main.js             Phaser game configuration and scene list
src/table.js            Fixed table geometry and physics constants
src/tableData.js        Editable layout (bumpers, slingshots, photo), storage
src/pixelfont.js        5x7 pixel bitmap font for the leaderboard
src/backgrounds.js      Built-in background backdrops and the player's background library
src/builtinart.js       Code-drawn backgrounds: neon city, gothic moon, sphinx, arcade, dragon
src/gif.js              Pure-JS GIF decoder for animated imported pictures
src/tableShare.js       Table share code / JSON export and import validation
src/music.js            Synthesized music engine and imported audio track
src/customAudio.js      IndexedDB storage for imported audio files
src/physics.js          Ball, flipper, bumper and slingshot physics
src/art.js              Code-drawn HD artwork and backgrounds
src/uiart.js            Neon UI textures
src/hud.js              Score / balls HUD strip
src/chip.js             Icon chip button helper
src/layout.js           Responsive layout calculations
src/scenes/PlayScene.js Playable table scene
src/scenes/MakerScene.js Table Maker scene
src/scenes/TablesScene.js Tables screen (saved tables, share, import, export button)
src/scenes/LeaderboardScene.js Full-screen per-table high-score leaderboard
src/playerBridge.js     Player-mode state and exported-game config shared with the player
src/export/             Windows game exporter: settings, packaging, ZIP writer, PE icon patcher
player/                 Standalone game player used inside exported .exe files
src/haptics.js          Haptic effects
src/icons.js            Lucide symbol textures
scripts/check-syntax.mjs Syntax check used by CI
scripts/make-host-icons.mjs Generates the player host icon files
scripts/test-export.mjs Builds and launches a two-table test .exe (Windows CI)
desktop/                Tauri Windows wrapper (src-tauri: Rust shell and config)
desktop/player-host/    Tauri Windows player host appended to exported games
publishing/             GameJolt publishing kit (listing copy, artwork, README)
.github/workflows/      CI: Windows player host + exporter tests, Windows exe, HTML5 zip, GameJolt artwork
vendor/                 Phaser 4 runtime and icon symbols (with licenses)
assets/icon.png         App icon
```

## Builds

- **Browser / HTML5:** zip `index.html`, `game.json`, `src/`, `styles/`, `vendor/`, `assets/` and `player/` and upload as an HTML5 build.
- **Windows `.exe` (editor):** built by the GitHub Actions workflow in `desktop/` (Tauri 2 + WebView2) and published to the `dist` branch and a GitHub release.
- **Windows `.exe` (exported games):** the workflow also builds the standalone Windows player host (`desktop/player-host`, Tauri 2 + WebView2) and runs `scripts/test-export.mjs`, which packages a two-table game with the exporter's own code, launches it on a Windows runner, verifies the start screen, both tables, physics, tilt, high-score entry and persistence after relaunch, and publishes `Pinball-Player-Host.exe` to the `dist` branch. The in-app exporter downloads that host once (then caches it), appends the chosen game as a ZIP payload, patches the icon and writes a single portable `.exe` for Windows 10/11. Exporting needs a one-time internet connection to fetch or update the host; playing never does.
- **Building the host locally:** install Rust (MSVC toolchain on Windows) and Node 20, then run `node scripts/make-host-icons.mjs` and `cargo build --release --manifest-path desktop/player-host/Cargo.toml` (and `node scripts/test-export.mjs out/Pinball-Player-Host.exe` after copying the exe to `out/`).
