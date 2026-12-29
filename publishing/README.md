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

1. Zip the contents of the repository (or run
   `tools/package-browser.sh` from the repo root) so the archive has
   `index.html` at its top level, plus `assets/`, `src/`, `styles/`, `vendor/`.
2. In GameJolt, open your game -> **Edit game** -> **Builds** ->
   **Upload build** -> choose **HTML5 / WebGL**.
3. Upload the zip. Set the game's **Width** and **Height** to `800` x `1200`
   (portrait) or choose "responsive" if offered.
4. Save, then test in the GameJolt browser embed.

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

Ready PNGs are produced by the GitHub Actions workflow (it renders the
`publishing/artwork/*.html` designs with headless Chrome and collects the
real game screenshots) and appear as the **Pinball-Maker-GameJolt-Artwork**
run artifact; the screenshots and HTML designs are already in `artwork/`:

- `thumbnail-1280x720.png` — GameJolt 16:9 thumbnail / card cover (from `thumbnail.html`)
- `banner-1600x600.png` — GameJolt header / cover banner (from `banner.html`)
- `cover-1260x1000.png` — square-ish cover art (from `cover.html`)
- `icon-1024.png` — app icon / store icon (same as `assets/icon.png`)
- `screenshot-play-phone.jpg`, `screenshot-play-desktop.jpg`,
  `screenshot-maker-phone.jpg`, `screenshot-maker-desktop.jpg`

Upload the thumbnail as the game **Thumbnail**, the banner as the game
**Header**, and the screenshots in the **Media** gallery.

## 4. Listing copy

Use `gamejolt-listing.md` for the title, short description, long description,
tags and controls.
