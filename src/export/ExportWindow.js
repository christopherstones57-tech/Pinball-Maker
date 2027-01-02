// The EXPORT AS WINDOWS GAME (.EXE) settings window. A DOM dialog in the
// editor's neon style: game information and icon, up to five tables with
// descriptions, start-screen design with live preview, window settings and
// the export itself. Build EXE packages the player, its resources and the
// chosen tables into one standalone Windows executable.

import { listTables, getTable, buildThumbnail, flushTableImages } from '../tableData.js';
import { resolveBgImage } from '../backgrounds.js';
import { MUSIC_TRACKS } from '../music.js';
import {
  PLAYER_BG_PRESETS,
  PLAYER_SCHEME_LIST,
  PLAYER_BUTTON_STYLES,
  PLAYER_RESOLUTIONS
} from '../playerBridge.js';
import {
  loadExportState,
  saveExportState,
  suggestedTitle,
  suggestedExeName,
  buildPreviewConfig
} from './exportState.js';
import { fetchHostStub } from './hostStub.js';
import { makeIconDib, iconSizes } from './peicon.js';
import {
  PAYLOAD_FILES,
  PLAYER_ENTRY,
  buildExportConfig,
  assemblePayloadFiles,
  buildExecutable,
  exeFileName,
  defaultTableDescription
} from './payload.js';

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That image could not be decoded.'));
    img.src = src;
  });
}

async function iconDibsFromDataUrl(dataUrl) {
  const img = await loadImage(dataUrl);
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const dibs = {};
  for (const size of iconSizes()) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#070a20';
    ctx.fillRect(0, 0, size, size);
    const k = Math.max(size / iw, size / ih);
    const dw = iw * k;
    const dh = ih * k;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
    const data = ctx.getImageData(0, 0, size, size).data;
    dibs[size] = makeIconDib(new Uint8Array(data.buffer.slice(0)), size, size);
  }
  return dibs;
}

const TEMPLATE = `
  <div class="xe-panel" role="dialog" aria-modal="true" aria-label="Export Windows game">
    <header class="xe-head">
      <div class="xe-head-txt">
        <div class="xe-title">EXPORT AS WINDOWS GAME (.EXE)</div>
        <div class="xe-sub">STANDALONE WINDOWS 10 / 11 GAME · ONE PORTABLE FILE · NO INSTALL</div>
      </div>
      <button class="xe-x" type="button" aria-label="Close export window">✕</button>
    </header>
    <div class="xe-body">
      <section class="xe-sec">
        <h3>GAME INFORMATION</h3>
        <div class="xe-grid2">
          <label class="xe-field"><span>GAME TITLE</span><input data-f="title" type="text" maxlength="48" placeholder="MY PINBALL GAME" autocapitalize="off" spellcheck="false"></label>
          <label class="xe-field"><span>DEVELOPER NAME</span><input data-f="developer" type="text" maxlength="40" placeholder="OPTIONAL" autocapitalize="off" spellcheck="false"></label>
          <label class="xe-field"><span>VERSION NUMBER</span><input data-f="version" type="text" maxlength="16" placeholder="1.0.0" autocapitalize="off" spellcheck="false"></label>
          <label class="xe-field"><span>EXECUTABLE FILE NAME</span><span class="xe-exe"><input data-f="exeName" type="text" maxlength="48" autocapitalize="off" spellcheck="false"><i>.exe</i></span></label>
        </div>
        <div class="xe-iconrow">
          <div class="xe-iconprev" id="xeIconPrev"><img id="xeIconImg" alt=""><span id="xeIconDefault">DEFAULT</span></div>
          <div class="xe-iconinfo">
            <b>GAME ICON</b>
            <small>PNG or JPG, square works best. Becomes the .exe file icon in Windows Explorer and on the desktop.</small>
            <div class="xe-btnrow">
              <button type="button" class="xe-btn sm" id="xeIconPick">CHOOSE IMAGE</button>
              <button type="button" class="xe-btn sm ghost" id="xeIconReset">RESET</button>
            </div>
          </div>
          <input type="file" id="xeIconFile" accept="image/png,image/jpeg,image/webp" hidden>
        </div>
      </section>

      <section class="xe-sec">
        <h3>TABLE SELECTION <em id="xeSelCount"></em></h3>
        <p class="xe-hint">Tick 1 to 5 tables to include. Only the tables you tick are packaged into the game.</p>
        <div class="xe-tables" id="xeTables"></div>
        <label class="xe-field"><span id="xeDescLabel">TABLE DESCRIPTION</span><input data-f="desc" type="text" maxlength="120" placeholder="SHOWN ON THE SELECT TABLE SCREEN" autocapitalize="off" spellcheck="false"></label>
      </section>

      <section class="xe-sec">
        <h3>START SCREEN</h3>
        <div class="xe-grid2">
          <label class="xe-field"><span>BACKGROUND</span><select data-f="bg"></select></label>
          <div class="xe-field"><span>BACKGROUND IMAGE <em id="xeBgState"></em></span>
            <div class="xe-btnrow"><button type="button" class="xe-btn sm" id="xeBgPick">CHOOSE IMAGE</button><button type="button" class="xe-btn sm ghost" id="xeBgReset">RESET</button></div>
          </div>
          <div class="xe-field"><span>LOGO <em id="xeLogoState"></em></span>
            <div class="xe-btnrow"><button type="button" class="xe-btn sm" id="xeLogoPick">CHOOSE LOGO</button><button type="button" class="xe-btn sm ghost" id="xeLogoReset">RESET</button></div>
            <input type="file" id="xeLogoFile" accept="image/png,image/jpeg,image/webp" hidden>
          </div>
          <label class="xe-field"><span>MENU MUSIC</span><select data-f="music"></select></label>
          <label class="xe-field"><span>MENU COLOURS</span><select data-f="colours"></select></label>
          <label class="xe-field"><span>BUTTON APPEARANCE</span><select data-f="buttons"></select></label>
        </div>
        <button type="button" class="xe-btn" id="xePreview">PREVIEW START SCREEN</button>
        <input type="file" id="xeBgFile" accept="image/png,image/jpeg,image/webp" hidden>
      </section>

      <section class="xe-sec">
        <h3>WINDOW SETTINGS</h3>
        <div class="xe-grid3">
          <label class="xe-field"><span>DISPLAY MODE</span><select data-f="fullscreen"><option value="0">WINDOWED</option><option value="1">FULLSCREEN</option></select></label>
          <label class="xe-field"><span>SCREEN RESOLUTION</span><select data-f="resolution"></select></label>
          <label class="xe-field"><span>VSYNC</span><select data-f="vsync"><option value="1">ON</option><option value="0">OFF</option></select></label>
        </div>
      </section>

      <section class="xe-sec">
        <h3>EXPORT</h3>
        <div class="xe-out">
          <div><b>OUTPUT FOLDER</b><small id="xeOutText"></small></div>
          <button type="button" class="xe-btn sm" id="xeFolder">CHOOSE FOLDER</button>
        </div>
        <p class="xe-hint">The exported game is a single portable .exe containing the player, graphics, sounds, music, physics and your tables. Copy it to any Windows 10 or 11 PC and double-click to play. It runs offline and needs neither Pinball Maker nor an internet connection.</p>
      </section>
    </div>
    <footer class="xe-foot">
      <div class="xe-progwrap">
        <div class="xe-bar"><i id="xeBar"></i></div>
        <div class="xe-status" id="xeStatus">READY</div>
      </div>
      <button type="button" class="xe-build" id="xeBuild">BUILD EXE</button>
    </footer>
  </div>`;

export class ExportWindow {
  constructor(scene, { onClose, onPreview } = {}) {
    this.scene = scene;
    this.onClose = onClose;
    this.onPreview = onPreview;
    this.tables = listTables();
    this.state = loadExportState(this.tables);
    if (!this.state.title) this.state.title = suggestedTitle(this.tables);
    if (!this.state.exeName) this.state.exeName = suggestedExeName(this.state.title);
    this.dirHandle = null;
    this.busy = false;
    this.lastBlob = null;
    this.lastName = '';
    this.destroyed = false;

    this.root = el('div', 'xe-backdrop');
    this.root.innerHTML = TEMPLATE;
    this.panel = this.root.querySelector('.xe-panel');
    this.panel.tabIndex = -1;
    this.body = this.root.querySelector('.xe-body');
    this.statusEl = this.root.querySelector('#xeStatus');
    this.barEl = this.root.querySelector('#xeBar');
    this.buildBtn = this.root.querySelector('#xeBuild');

    this.fields = {};
    for (const input of this.root.querySelectorAll('[data-f]')) {
      this.fields[input.dataset.f] = input;
    }

    this.fillSelects();
    this.buildTableList();
    this.wire();
    this.syncUiFromState();
    document.body.appendChild(this.root);
    try {
      this.panel.focus({ preventScroll: true });
    } catch (e) {
      // focus is optional
    }
  }

  fillSelects() {
    const bg = this.fields.bg;
    for (const preset of PLAYER_BG_PRESETS) {
      const opt = el('option', '', preset.name);
      opt.value = preset.id;
      bg.appendChild(opt);
    }
    const custom = el('option', '', 'CUSTOM IMAGE…');
    custom.value = 'custom';
    bg.appendChild(custom);

    const music = this.fields.music;
    MUSIC_TRACKS.forEach((t, i) => {
      const opt = el('option', '', `${i + 1}. ${t.name} — ${t.genre}`);
      opt.value = String(i);
      music.appendChild(opt);
    });

    const colours = this.fields.colours;
    for (const s of PLAYER_SCHEME_LIST) {
      const opt = el('option', '', s.name);
      opt.value = s.id;
      colours.appendChild(opt);
    }

    const buttons = this.fields.buttons;
    for (const b of PLAYER_BUTTON_STYLES) {
      const opt = el('option', '', b.name);
      opt.value = b.id;
      buttons.appendChild(opt);
    }

    const res = this.fields.resolution;
    for (const r of PLAYER_RESOLUTIONS) {
      const opt = el('option', '', r.replace('x', ' × '));
      opt.value = r;
      res.appendChild(opt);
    }
  }

  buildTableList() {
    const wrap = this.root.querySelector('#xeTables');
    wrap.textContent = '';
    this.rowEls = new Map();
    for (const t of this.tables) {
      const row = el('div', 'xe-table');
      const label = el('label', 'xe-trow');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!this.state.selected[t.id];
      cb.addEventListener('change', () => {
        this.state.selected[t.id] = cb.checked;
        if (cb.checked) this.state.activeDescId = t.id;
        this.save();
        this.refreshTablesUi();
      });
      label.appendChild(cb);

      if (t.thumb && typeof t.thumb === 'string' && t.thumb.startsWith('data:image/')) {
        const img = document.createElement('img');
        img.className = 'xe-thumb';
        img.alt = '';
        img.src = t.thumb;
        label.appendChild(img);
      } else {
        const ph = el('span', 'xe-thumb xe-thumb-empty', 'PINBALL');
        label.appendChild(ph);
      }
      const info = el('span', 'xe-tinfo');
      info.appendChild(el('b', '', t.name));
      info.appendChild(el('small', '', `${t.blockCount} BLOCKS · ${t.customCount} CUSTOM`));
      label.appendChild(info);
      row.appendChild(label);

      const descBtn = el('button', 'xe-btn sm ghost xe-descbtn', 'DESC');
      descBtn.type = 'button';
      descBtn.addEventListener('click', () => {
        this.state.activeDescId = t.id;
        this.save();
        this.refreshTablesUi();
        this.fields.desc.focus();
      });
      row.appendChild(descBtn);
      wrap.appendChild(row);
      this.rowEls.set(t.id, { row, cb });
    }
    this.refreshTablesUi();
  }

  refreshTablesUi() {
    let count = 0;
    for (const t of this.tables) {
      const ui = this.rowEls.get(t.id);
      if (!ui) continue;
      if (this.state.selected[t.id]) count += 1;
      ui.cb.checked = !!this.state.selected[t.id];
      ui.row.classList.toggle('on', !!this.state.selected[t.id]);
      ui.row.classList.toggle('editing', this.state.activeDescId === t.id);
    }
    this.root.querySelector('#xeSelCount').textContent = `${count} OF ${this.tables.length} SELECTED`;
    const active = this.tables.find((t) => t.id === this.state.activeDescId) || null;
    const descLabel = this.root.querySelector('#xeDescLabel');
    const desc = this.fields.desc;
    if (active) {
      descLabel.textContent = `DESCRIPTION FOR ${String(active.name).toUpperCase()}`;
      desc.disabled = false;
      desc.value = this.state.descriptions[active.id] || '';
      desc.placeholder = 'SHOWN ON THE SELECT TABLE SCREEN';
    } else {
      descLabel.textContent = 'TABLE DESCRIPTION';
      desc.disabled = true;
      desc.value = '';
    }
  }

  wire() {
    this.root.querySelector('.xe-x').addEventListener('click', () => this.close());

    const bindText = (name, onSet) => {
      const input = this.fields[name];
      input.value = this.state[name] || '';
      input.addEventListener('input', () => {
        onSet(input.value);
        this.save();
      });
    };
    bindText('title', (v) => {
      this.state.title = v;
      if (!this.state.exeNameTouched) {
        this.state.exeName = suggestedExeName(v || 'Pinball Game');
        this.fields.exeName.value = this.state.exeName;
      }
    });
    bindText('developer', (v) => {
      this.state.developer = v;
    });
    bindText('version', (v) => {
      this.state.version = v;
    });
    bindText('exeName', (v) => {
      this.state.exeName = v;
      this.state.exeNameTouched = true;
    });
    this.fields.exeName.value = this.state.exeName || '';
    this.fields.desc.addEventListener('input', () => {
      const id = this.state.activeDescId;
      if (!id) return;
      const v = this.fields.desc.value.slice(0, 120);
      if (v.trim()) this.state.descriptions[id] = v;
      else delete this.state.descriptions[id];
      this.save();
    });

    const bindSelect = (name, onSet) => {
      const sel = this.fields[name];
      sel.addEventListener('change', () => {
        onSet(sel.value);
        this.save();
        this.syncUiFromState();
      });
    };
    bindSelect('bg', (v) => {
      this.state.bg = v;
    });
    bindSelect('music', (v) => {
      this.state.music = Math.max(0, Math.min(MUSIC_TRACKS.length - 1, parseInt(v, 10) || 0));
    });
    bindSelect('colours', (v) => {
      this.state.colours = v;
    });
    bindSelect('buttons', (v) => {
      this.state.buttons = v;
    });
    bindSelect('fullscreen', (v) => {
      this.state.fullscreen = v === '1';
    });
    bindSelect('resolution', (v) => {
      this.state.resolution = v;
    });
    bindSelect('vsync', (v) => {
      this.state.vsync = v === '1';
    });

    // pictures
    const wirePick = (buttonId, fileId, handler) => {
      const fileInput = this.root.querySelector(`#${fileId}`);
      this.root.querySelector(`#${buttonId}`).addEventListener('click', () => {
        fileInput.value = '';
        fileInput.click();
      });
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        try {
          if (file.size > 6 * 1024 * 1024) {
            this.setStatus('That image is too large — choose one under 6 MB.', 'error');
            return;
          }
          const dataUrl = await readFileAsDataUrl(file);
          if (!dataUrl.startsWith('data:image/')) throw new Error('not an image');
          handler(dataUrl);
          this.save();
          this.syncUiFromState();
        } catch (e) {
          this.setStatus(e.message || 'Could not use that image.', 'error');
        }
      });
    };

    wirePick('xeIconPick', 'xeIconFile', (dataUrl) => {
      this.state.icon = dataUrl;
    });
    wirePick('xeBgPick', 'xeBgFile', (dataUrl) => {
      this.state.customBg = dataUrl;
      this.state.bg = 'custom';
    });
    wirePick('xeLogoPick', 'xeLogoFile', (dataUrl) => {
      this.state.logo = dataUrl;
    });

    this.root.querySelector('#xeIconReset').addEventListener('click', () => {
      this.state.icon = null;
      this.save();
      this.syncUiFromState();
    });
    this.root.querySelector('#xeBgReset').addEventListener('click', () => {
      this.state.customBg = null;
      if (this.state.bg === 'custom') this.state.bg = 'preset:grid';
      this.save();
      this.syncUiFromState();
    });
    this.root.querySelector('#xeLogoReset').addEventListener('click', () => {
      this.state.logo = null;
      this.save();
      this.syncUiFromState();
    });

    // output folder
    const folderBtn = this.root.querySelector('#xeFolder');
    if (typeof window.showDirectoryPicker === 'function') {
      folderBtn.addEventListener('click', async () => {
        try {
          const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
          this.dirHandle = handle;
          this.syncUiFromState();
        } catch (e) {
          // cancelled
        }
      });
    } else {
      folderBtn.addEventListener('click', () => this.setStatus('This browser saves the game in its Downloads folder.', ''));
      folderBtn.textContent = 'DOWNLOADS';
    }

    this.root.querySelector('#xePreview').addEventListener('click', () => this.preview());
    this.buildBtn.addEventListener('click', () => this.build());

    // Keys typed inside the dialog must not trigger the game's hotkeys.
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!this.busy) this.close();
      }
    });
    this.root.addEventListener('keyup', (e) => e.stopPropagation());
  }

  syncUiFromState() {
    const s = this.state;
    for (const name of ['title', 'developer', 'version', 'exeName']) {
      if (this.fields[name] !== document.activeElement) this.fields[name].value = s[name] || '';
    }
    this.fields.bg.value = s.bg;
    this.fields.music.value = String(s.music);
    this.fields.colours.value = s.colours;
    this.fields.buttons.value = s.buttons;
    this.fields.fullscreen.value = s.fullscreen ? '1' : '0';
    this.fields.resolution.value = s.resolution;
    this.fields.vsync.value = s.vsync ? '1' : '0';

    const iconImg = this.root.querySelector('#xeIconImg');
    const iconDefault = this.root.querySelector('#xeIconDefault');
    if (s.icon) {
      iconImg.src = s.icon;
      iconImg.style.display = 'block';
      iconDefault.style.display = 'none';
    } else {
      iconImg.removeAttribute('src');
      iconImg.style.display = 'none';
      iconDefault.style.display = 'block';
    }
    this.root.querySelector('#xeBgState').textContent = s.bg === 'custom' && s.customBg ? ' · CUSTOM SET' : '';
    this.root.querySelector('#xeLogoState').textContent = s.logo ? ' · LOGO SET' : ' · TITLE TEXT';
    this.root.querySelector('#xeOutText').textContent = this.dirHandle
      ? `Folder: ${this.dirHandle.name}`
      : typeof window.showDirectoryPicker === 'function'
        ? 'Not chosen — defaults to your Downloads folder'
        : 'Downloads folder (browser default)';
    this.refreshTablesUi();
  }

  save() {
    saveExportState(this.state);
  }

  setStatus(text, kind = '') {
    this.statusEl.textContent = text;
    this.statusEl.className = `xe-status ${kind}`;
  }

  setProgress(pct, text, kind = '') {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    this.barEl.style.width = `${p}%`;
    if (text) this.setStatus(`${text}`, kind);
  }

  close() {
    if (this.destroyed) return;
    this.save();
    this.destroyed = true;
    this.root.remove();
    if (this.onClose) this.onClose();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.root.remove();
  }

  preview() {
    if (this.busy) return;
    this.save();
    const config = buildPreviewConfig(this.state, this.tables);
    window.__pinballReopenExport = true;
    if (this.onPreview) this.onPreview(config);
  }

  selectedTableIds() {
    return this.tables.filter((t) => this.state.selected[t.id]).map((t) => t.id);
  }

  async collectTables() {
    try {
      await flushTableImages();
    } catch (e) {
      // the in-memory tables are still complete
    }
    const out = [];
    for (const id of this.selectedTableIds()) {
      const t = getTable(id);
      if (!t) continue;
      const layout = t.layout;
      if (typeof layout.bg === 'string' && layout.bg.startsWith('lib:')) {
        layout.bg = resolveBgImage(layout.bg) || null;
      }
      if (!Array.isArray(layout.customBlocks)) layout.customBlocks = [];
      const desc = (this.state.descriptions[id] || '').trim() || defaultTableDescription(layout);
      let thumb = t.thumb;
      if (!thumb || typeof thumb !== 'string') thumb = buildThumbnail(layout) || null;
      out.push({
        id: t.id,
        name: String(t.name || 'PINBALL TABLE').slice(0, 32),
        description: desc.slice(0, 120),
        thumb,
        updatedAt: t.updatedAt || Date.now(),
        layout
      });
    }
    return out;
  }

  async fetchPlayerFiles(onProgress) {
    const paths = [PLAYER_ENTRY, ...PAYLOAD_FILES];
    const files = [];
    let done = 0;
    for (const path of paths) {
      const url = new URL(path, document.baseURI).href;
      let res;
      try {
        res = await fetch(url, { cache: 'no-store' });
      } catch (e) {
        throw new Error(`Could not read game resource ${path}.`);
      }
      if (!res.ok) throw new Error(`Game resource ${path} is missing (${res.status}).`);
      const buf = await res.arrayBuffer();
      files.push({ name: path, data: new Uint8Array(buf) });
      done += 1;
      if (onProgress) onProgress(done / paths.length, path);
    }
    return files;
  }

  async writeOutput(blob, fileName) {
    if (this.dirHandle) {
      try {
        if (this.dirHandle.requestPermission) {
          const perm = await this.dirHandle.requestPermission({ mode: 'readwrite' });
          if (perm !== 'granted') throw new Error('Write permission for that folder was not granted.');
        }
        const fh = await this.dirHandle.getFileHandle(fileName, { create: true });
        const w = await fh.createWritable();
        await w.write(blob);
        await w.close();
        return `Saved to folder ${this.dirHandle.name}`;
      } catch (e) {
        // fall back to a browser download if the folder cannot be written
        this.dirHandle = null;
        this.setStatus(`Folder unavailable (${e.message}) — saving to Downloads instead.`, '');
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.position = 'fixed';
    a.style.left = '-9999px';
    a.style.top = '0';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 4000);
    return 'Saved to your Downloads folder';
  }

  async build() {
    if (this.busy) return;
    const ids = this.selectedTableIds();
    if (!ids.length) {
      this.setStatus('Tick at least one table to export.', 'error');
      this.root.querySelector('#xeTables').scrollIntoView({ block: 'center' });
      return;
    }
    this.busy = true;
    this.buildBtn.disabled = true;
    this.buildBtn.textContent = 'BUILDING…';
    this.barEl.style.width = '0%';
    this.barEl.classList.remove('done');
    const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));

    try {
      this.setProgress(3, 'Collecting your tables…');
      await pause();
      const exportTables = await this.collectTables();
      if (!exportTables.length) throw new Error('The selected tables could not be loaded.');

      const config = buildExportConfig(this.state, exportTables);
      const fileName = exeFileName(config.exeName || config.title);

      this.setProgress(10, 'Fetching the Windows player runtime…');
      await pause();
      const host = await fetchHostStub();
      this.setProgress(24, host.cached ? 'Using cached Windows player runtime…' : 'Downloaded Windows player runtime');

      const files = await this.fetchPlayerFiles((ratio, path) => {
        this.setProgress(24 + ratio * 36, `Packaging resources… ${path}`);
      });

      this.setProgress(63, 'Assembling the game payload…');
      await pause();
      const payloadFiles = assemblePayloadFiles({ config, tables: exportTables, files });

      let iconDibs = null;
      if (this.state.icon) {
        this.setProgress(69, 'Applying your game icon…');
        await pause();
        try {
          iconDibs = await iconDibsFromDataUrl(this.state.icon);
        } catch (e) {
          this.setProgress(69, `Icon skipped: ${e.message}`);
          await pause(120);
          iconDibs = null;
        }
      }

      this.setProgress(74, 'Building the Windows executable…');
      await pause();
      const built = buildExecutable({ hostBytes: host.bytes, files: payloadFiles, iconDibs });
      const blob = new Blob([built.bytes], { type: 'application/vnd.microsoft.portable-executable' });
      this.lastBlob = blob;
      this.lastName = fileName;

      this.setProgress(88, `Writing ${fileName}…`);
      await pause();
      const where = await this.writeOutput(blob, fileName);
      const mb = (blob.size / (1024 * 1024)).toFixed(1);
      this.barEl.classList.add('done');
      this.setProgress(100, `BUILT ${fileName} · ${mb} MB · ${where}`, 'ok');
      if (built.warnings && built.warnings.length) {
        this.setStatus(`${this.statusEl.textContent} · ${built.warnings[0]}`, 'ok');
      }
    } catch (e) {
      console.error('[export] build failed', e);
      this.setProgress(0, `BUILD FAILED — ${e && e.message ? e.message : e}`, 'error');
    } finally {
      this.busy = false;
      if (!this.destroyed) {
        this.buildBtn.disabled = false;
        this.buildBtn.textContent = this.lastBlob ? 'BUILD AGAIN' : 'BUILD EXE';
      }
    }
  }
}

export { SANS as EXPORT_FONT };
