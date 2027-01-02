# Pinball Maker — GameJolt publishing kit

This folder prepares everything needed to list **Pinball Maker** on GameJolt
and to ship it as a browser game and a Windows desktop `.exe`, including the
new in-app **EXPORT AS WINDOWS GAME (.EXE)** feature.

## Contents

- `README.md` — this guide
- `gamejolt-listing.md` — title, short description, full description, tags, controls
- `artwork/` — ready-to-upload capsule images, cover, banner, screenshots

## What's new in 0.7.13

Pinball Maker 0.7.13 uses the five original full-quality illustrated backgrounds — Neon City, Gothic Moon, Desert Sphinx, Cursed Arcade and Dragon Castle — as the only built-in table backgrounds to choose from, replacing all the earlier drawn defaults. They keep their original transparency and resolution, appear in the Maker and exported game start screens, and travel by reference in shared tables.

## What's new in 0.7.12

Pinball Maker 0.7.12 adds five new built-in table backgrounds — Neon City, Gothic Moon, Desert Sphinx, Cursed Arcade and Dragon Castle — for seven built-in backdrops in total. They are available to every table in the Maker, travel by reference in shared tables and appear in exported games' start screens.

## What's new in 0.7.11

Pinball Maker 0.7.11 makes exported games carry every imported GIF and picture: table images are now written as separate files in the exported game instead of one huge data file, and the exported player loads them all before starting a table. Saving a table also waits for its pictures to finish storing, with a clear message if the device cannot store one.

## What's new in 0.7.10

Pinball Maker 0.7.10 fixes saving tables with imported GIFs and photos: table pictures are now kept in browser IndexedDB storage instead of the small localStorage quota, so tables with several GIFs save reliably and reload with every picture intact. Existing saved pictures are moved over automatically.

## What's new in 0.7.9

Pinball Maker 0.7.9 adds five built-in pixel insert lights to the Table Maker: a green arrow, a purple shield, a ring of colour lights, green chevrons and a cyan arc. Each lights up as the ball rolls over it, can blink, and has an EDGES SOLID option in its settings so its visible edges can be made solid for the ball — or left off so the ball rolls straight over it.

## What's new in 0.7.8

Pinball Maker 0.7.8 makes the GIF outliner easy to find: the picture panel's buttons, including the scanner button next to MAKE EDGES SOLID, now draw on top of the panel background in the Table Maker instead of being hidden behind it.

## What's new in 0.7.7

Pinball Maker 0.7.7 fixes the PNG drop target: it now only drops when the ball strikes its front face squarely, its sides are fully solid so the ball bounces off them without knocking it down, and hits from behind bounce off without dropping it.

## What's new in 0.7.6

Pinball Maker 0.7.6 adds the GIF outliner tool: with an imported GIF or picture selected in the Table Maker, tap the scanner button to trace its edges into a visible outline that becomes solid collision walls for the ball, following the picture as it is moved, resized or rotated.

## What's new in 0.7.5

Pinball Maker 0.7.5 makes imported animated GIF pictures resizable: drag the corner handle or use the +/- size buttons to resize them live without reloading or interrupting the animation.

## What's new in 0.7.4

Pinball Maker 0.7.4 gives the jump ramp solid side rails so balls bounce off its sides, and the bullseye jump target now only flashes and awards its big score when struck by a ball that has just been launched up a jump ramp. Other balls bounce harmlessly off the target.

## What's new in 0.7.3

Pinball Maker 0.7.3 adds a stainless steel jump ramp that rides the ball up and launches it off the top lip, plus a solid bullseye jump target with solid chrome posts and a player-selected big score that flashes when hit. The PNG drop target now only drops when struck from the front; hits to its back bounce off it.

## What's new in 0.7.2

Pinball Maker 0.7.2 adds a photographic drop target block built from two PNG images — one raised target and one empty frame — that drops when the ball hits it, scores, and resets after its delay like the other drop targets.

## What's new in 0.7.1

Pinball Maker 0.7.1 adds four built-in retro chrome-ringed bumpers — red, purple, amber and blue — to the Table Maker palette, each with the same radius, bounce, points and colour settings and full physics and sound as the round bumper.

## What's new in 0.7.0

Pinball Maker can now export finished tables as standalone Windows games: on
the Tables screen tap **EXPORT AS WINDOWS GAME (.EXE)**, choose up to five
tables, design a custom start screen (title, background, logo, menu music,
menu colours, button style), set the game icon and window options, then press
**BUILD EXE**. The result is one portable Windows 10/11 `.exe` with its own
start screen, table selection, options, how-to-play, full gameplay (physics,
multiball, nudge/tilt) and persistent per-table high scores — it runs offline
and needs neither Pinball Maker nor an internet connection.

## 1. Browser build (HTML5)

The game is zero-build plain HTML/CSS/ES modules. The whole game is the
repository root minus build-only folders.

1. Download `Pinball-Maker-HTML5.zip` from the GitHub release (or the `dist`
   branch). Its root has `index.html` plus `assets/`, `src/`, `styles/`,
   `vendor/`, `player/` and `game.json`.
2. In GameJolt, open your game -> **Packages** -> your package ->
   **New Release** -> **Upload Browser Build** -> choose the zip.
3. Upload `Pinball-Maker-Windows.exe` under **Upload Downloadable Build** in
   the same release, so browser and Windows ship together.
4. Publish the release.

Direct download links (from the `dist` branch, served with CORS):

- `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/dist/Pinball-Maker-HTML5.zip`
- `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/dist/Pinball-Maker-Windows.exe`
- `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/dist/Pinball-Player-Host.exe` (Windows exporter runtime, fetched automatically by BUILD EXE)

## 2. Windows `.exe`

The Windows desktop build is produced by GitHub Actions in
`.github/workflows/windows-exe.yml` (Tauri 2 + WebView2 loading the same app):

- Push to `main` (or Actions -> **Release builds…** -> Run workflow).
- When the run finishes, download the `Pinball-Maker-Windows` artifact, or grab
  `Pinball-Maker-Windows.exe` from the `dist` branch / GitHub release, and
  upload it as a **Windows** build on GameJolt.

The same workflow builds the exported-game host (`Pinball-Player-Host.exe`) and
runs the two-table exporter test (build, launch, start screen, table loading,
physics, tilt, high scores and persistence across relaunch).

## 3. Artwork

Ready PNGs are produced by the GitHub Actions workflow (it converts the
`publishing/artwork/*.svg` designs with rsvg-convert and collects the game
screenshots) and are published on the `artwork` branch, so these URLs
download directly:

- Title picture / thumbnail (1280×720): `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/artwork/thumbnail-1280x720.png`
- GameJolt header (2000×500): `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/artwork/header-2000x500.png`
- Header banner (1600×600): `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/artwork/banner-1600x600.png`
- Cover (1260×1000): `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/artwork/cover-1260x1000.png`
- App icon (1024×1024): `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/artwork/icon-1024.png`
- Screenshots: `screenshot-play-phone.jpg`, `screenshot-play-landscape.jpg`,
  `screenshot-maker-phone.jpg`, `screenshot-maker-desktop.jpg`,
  `screenshot-creator-desktop.jpg`, `screenshot-tables-desktop.jpg` on the
  same branch.

Upload the thumbnail as the game **Thumbnail** (title picture), the 2000×500
header as the game **Header**, and the screenshots in the **Media** gallery.

## 4. Listing copy

Use `gamejolt-listing.md` for the title, short description, long description,
tags and controls.
