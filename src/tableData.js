// The editable table layout: the blocks the player places in the Table Maker.
// Handles the default table, persistence in localStorage and the session
// draft. Block shapes and settings live in blocks.js.

import { migrateLayout } from './blocks.js';

export const GRID = 24;
const STORAGE_KEY = 'pinballMaker.activeTable.v1';
const BG_KEY = 'pinballMaker.activeBg.v1';

export function defaultLayout() {
  return {
    bg: null,
    blocks: [
      { type: 'bumper', x: 150, y: 400, r: 30, bounce: 0.55, points: 100, color: 0x2ee6ff },
      { type: 'bumper', x: 344, y: 400, r: 30, bounce: 0.55, points: 100, color: 0xff3fb4 },
      { type: 'bumper', x: 247, y: 285, r: 32, bounce: 0.55, points: 150, color: 0xffb31f },
      { type: 'sling', x: 93.7, y: 708, rot: 0, flip: false, scale: 1, kick: 780, points: 50, color: 0xff3fb4 },
      { type: 'sling', x: 400.3, y: 708, rot: 0, flip: true, scale: 1, kick: 780, points: 50, color: 0x2ee6ff }
    ]
  };
}

export function cloneLayout(layout) {
  return JSON.parse(JSON.stringify(layout));
}

export function loadActiveLayout() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultLayout();
    const migrated = migrateLayout(JSON.parse(raw));
    if (migrated) {
      if (!migrated.bg) migrated.bg = window.localStorage.getItem(BG_KEY) || null;
      return migrated;
    }
  } catch (e) {
    // storage unavailable or corrupt: fall back to the built-in layout
  }
  return defaultLayout();
}

// The photo is stored under its own key (it can be a few hundred KB), while
// the layout JSON stays small. Returns { ok, bgSaved }.
export function saveActiveLayout(layout) {
  let ok = false;
  let bgSaved = true;
  try {
    const { bg, ...rest } = layout;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
    ok = true;
    if (bg) {
      try {
        window.localStorage.setItem(BG_KEY, bg);
      } catch (e) {
        bgSaved = false;
      }
    } else {
      window.localStorage.removeItem(BG_KEY);
    }
  } catch (e) {
    ok = false;
  }
  return { ok, bgSaved };
}

// A session draft: what the Table Maker is editing, kept in memory so a live
// preview returns to the editor with the unsaved edits intact.
let sessionDraft = null;

export function setDraft(layout) {
  sessionDraft = cloneLayout(layout);
}

export function getDraft() {
  return sessionDraft ? cloneLayout(sessionDraft) : null;
}
