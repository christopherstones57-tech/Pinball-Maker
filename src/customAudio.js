// Persistent storage for one player-imported audio track (music), kept in
// IndexedDB so WAV, OGG or MP4/MP3 files can be larger than localStorage
// allows. Falls back silently when IndexedDB is unavailable (the track still
// works for the current session).

const DB_NAME = 'pinballMaker.audio.v1';
const STORE = 'files';
const KEY = 'customMusic';

export const MAX_AUDIO_BYTES = 30 * 1024 * 1024;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let req;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open audio storage'));
  });
}

export async function saveCustomAudio(record) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save audio'));
      tx.onabort = () => reject(tx.error || new Error('Could not save audio'));
    });
    db.close();
    return true;
  } catch (e) {
    return false;
  }
}

export async function loadCustomAudio() {
  try {
    const db = await openDb();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('Could not read audio'));
      tx.onabort = () => reject(tx.error || new Error('Could not read audio'));
    });
    db.close();
    if (!record || !record.data) return null;
    return record;
  } catch (e) {
    return null;
  }
}

export function isSupportedAudioFile(file) {
  if (!file) return false;
  const name = String(file.name || '');
  const type = String(file.type || '').toLowerCase();
  return (
    /\.(wav|wave|mp3|ogg|oga|m4a|mp4|aac)$/i.test(name) ||
    type.startsWith('audio/') ||
    type === 'video/mp4'
  );
}

export function audioMimeFor(file) {
  const type = String((file && file.type) || '').toLowerCase();
  if (type.startsWith('audio/') || type === 'video/mp4') return type;
  const name = String((file && file.name) || '');
  if (/\.wav$/i.test(name) || /\.wave$/i.test(name)) return 'audio/wav';
  if (/\.mp3$/i.test(name)) return 'audio/mpeg';
  if (/\.ogg$/i.test(name) || /\.oga$/i.test(name)) return 'audio/ogg';
  if (/\.m4a$/i.test(name) || /\.mp4$/i.test(name)) return 'audio/mp4';
  if (/\.aac$/i.test(name)) return 'audio/aac';
  return 'audio/mpeg';
}

export function audioTrackName(fileName) {
  const base = String(fileName || '')
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .trim()
    .toUpperCase()
    .slice(0, 24);
  return base || 'IMPORTED AUDIO';
}
