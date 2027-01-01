// Standalone game host bridge: local high-score storage, fullscreen, exit and
// diagnostics. Inside the exported Windows player these talk to the bundled
// host's local endpoints; in a plain browser they fall back gracefully.

export async function hostPost(path, body = '') {
  try {
    const res = await fetch(path, { method: 'POST', body });
    return res.ok;
  } catch (e) {
    return false;
  }
}

// If the game is running inside the exported Windows host, keep high scores in
// the host's local file (survives restarts and port changes). Returns null in a
// plain browser so tableData keeps using localStorage.
export async function createScoreAdapter(hostStorage) {
  if (!hostStorage) return null;
  let res;
  try {
    res = await fetch('/__scores', { cache: 'no-store' });
    if (!res.ok) return null;
  } catch (e) {
    return null;
  }
  let map = {};
  try {
    const data = await res.json();
    if (data && typeof data === 'object' && !Array.isArray(data)) map = data;
  } catch (e) {
    map = {};
  }
  return {
    load(tableId) {
      const list = map[tableId];
      return Array.isArray(list) ? list : [];
    },
    save(tableId, list) {
      map = { ...map, [tableId]: list };
      fetch('/__scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(map)
      }).catch(() => {});
    }
  };
}

export async function exitGame() {
  const ok = await hostPost('/__exit', '1');
  if (!ok) {
    try {
      window.close();
    } catch (e) {
      // browser may refuse to close a tab it did not open
    }
  }
  return ok;
}

export async function setFullscreen(on) {
  const ok = await hostPost('/__fullscreen', on ? '1' : '0');
  if (ok) return true;
  try {
    if (on) {
      if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    } else if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    }
    return true;
  } catch (e) {
    return false;
  }
}

export function hostLog(message) {
  try {
    fetch('/__log', { method: 'POST', body: String(message) }).catch(() => {});
  } catch (e) {
    // diagnostics are best-effort only
  }
}
