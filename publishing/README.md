# Pinball Maker — GameJolt publishing kit

This folder prepares everything needed to list **Pinball Maker** on GameJolt
and to ship it as a browser game and a Windows desktop `.exe`.

## Contents

- `README.md` — this guide
- `gamejolt-listing.md` — title, short description, full description, tags, controls
- `artwork/` — ready-to-upload capsule images, cover, banner, screenshots
- `browser/` — the web build to upload as a GameJolt "HTML5" build
- `windows/` — the Windows build script and instructions for the `.exe`

## 1. Browser build (HTML5)

The game is zero-build plain HTML/CSS/ES modules. The whole game is the
repository root minus build-only folders.

1. Download `Pinball-Maker-HTML5.zip` from the GitHub release (or the `dist`
   branch). Its root has `index.html` plus `assets/`, `src/`, `styles/`,
   `vendor/` and `game.json`.
2. In GameJolt, open your game -> **Packages** -> your package ->
   **New Release** -> **Upload Browser Build** -> choose the zip.
3. Upload `Pinball-Maker-Windows.exe` under **Upload Downloadable Build** in
   the same release, so browser and Windows ship together.
4. Publish the release.

Direct download links (from the `dist` branch, served with CORS):

- `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/dist/Pinball-Maker-HTML5.zip`
- `https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/dist/Pinball-Maker-Windows.exe`

## 2. Windows `.exe`

A Windows build is produced by GitHub Actions from the `desktop` workflow in
this repo (Electron wrapper loading the same `index.html`):

- Push the repository to GitHub.
- Actions -> **Build Windows EXE** -> Run workflow (or push a tag `v*`).
- When the run finishes, download the `PinballMaker-Windows` artifact, unzip
  it, and upload the whole folder (or the `.zip`) as a **Windows** build on
  GameJolt.

The `.exe` can also be built locally on any Windows machine with Node.js
installed:

```powershell
cd desktop
npm install
npm run dist
```

The installer and portable exe appear in `desktop/dist/`.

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
