// Downloads the Windows player host (the native launcher that wraps an
// exported game) from the project's public build channel and caches it on the
// device so the first export needs a connection and later ones do not.

import { isPeExe } from './peicon.js';

const HOST_URLS = [
  'https://raw.githubusercontent.com/christopherstones57-tech/Pinball-Maker/dist/Pinball-Player-Host.exe',
  'https://github.com/christopherstones57-tech/Pinball-Maker/raw/dist/Pinball-Player-Host.exe'
];
const DB_NAME = 'pinballMakerExport';
const STORE = 'assets';
const HOST_KEY = 'player-host-v1';

let memoryHost = null;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('no indexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
  });
}

async function readCache() {
  if (memoryHost) return memoryHost;
  try {
    const db = await openDb();
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(HOST_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (value && (value instanceof Uint8Array || value instanceof ArrayBuffer)) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      if (isPeExe(bytes)) {
        memoryHost = bytes;
        return bytes;
      }
    }
  } catch (e) {
    // cache unavailable
  }
  return null;
}

async function writeCache(bytes) {
  memoryHost = bytes;
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(bytes, HOST_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (e) {
    // cache write failed: keep memory copy for this session
  }
}

function looksLikeHtml(buffer) {
  const head = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(64, buffer.byteLength))).trim().toLowerCase();
  return head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('404');
}

export async function fetchHostStub({ force = false } = {}) {
  if (!force) {
    const cached = await readCache();
    if (cached) return { bytes: cached, cached: true };
  }
  let lastErr = null;
  for (const url of HOST_URLS) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 100000 || looksLikeHtml(buf)) {
        lastErr = new Error('unexpected response');
        continue;
      }
      const bytes = new Uint8Array(buf);
      if (!isPeExe(bytes)) {
        lastErr = new Error('downloaded file is not a Windows executable');
        continue;
      }
      await writeCache(bytes);
      return { bytes, cached: false };
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(
    `Could not download the Windows player runtime${lastErr ? ` (${lastErr.message})` : ''}. ` +
      'Connect to the internet once to fetch it, then try again.'
  );
}
