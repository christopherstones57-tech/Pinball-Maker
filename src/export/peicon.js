// Per-game executable icons: reads the icon resources of the Windows player
// host (PE32/PE32+), replaces each icon image with the exported game's own
// artwork and keeps the executable valid. Icons are written as 32-bit BMP DIBs
// at the same fixed sizes as the host's placeholder icons, so they fit the
// existing resource slots exactly and the PE never needs re-linking.

const ICON_SIZES = [16, 32, 48, 64, 128, 256];

export function iconSizes() {
  return ICON_SIZES.slice();
}

// Build one icon image (BITMAPINFOHEADER + BGRA pixels + AND mask) from
// top-down RGBA pixels.
export function makeIconDib(rgba, width, height) {
  const andRow = Math.ceil(width / 32) * 4;
  const xorSize = width * height * 4;
  const andSize = andRow * height;
  const out = new Uint8Array(40 + xorSize + andSize);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 40, true);
  dv.setInt32(4, width, true);
  dv.setInt32(8, height * 2, true);
  dv.setUint16(12, 1, true);
  dv.setUint16(14, 32, true);
  dv.setUint32(16, 0, true); // BI_RGB
  dv.setUint32(20, xorSize + andSize, true);
  dv.setInt32(24, 0, true);
  dv.setInt32(28, 0, true);
  dv.setUint32(32, 0, true);
  dv.setUint32(36, 0, true);

  let p = 40;
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      out[p++] = rgba[i + 2];
      out[p++] = rgba[i + 1];
      out[p++] = rgba[i];
      out[p++] = rgba[i + 3];
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    const rowStart = p;
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a < 128) out[rowStart + (x >> 3)] |= 0x80 >> (x & 7);
    }
    p += andRow;
  }
  return out;
}

export function isPeExe(bytes) {
  if (!bytes || bytes.length < 0x100) return false;
  if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) return false;
  const pe = bytes[0x3c] | (bytes[0x3d] << 8) | (bytes[0x3e] << 16) | (bytes[0x3f] << 24);
  if (pe <= 0 || pe + 4 > bytes.length - 4) return false;
  return bytes[pe] === 0x50 && bytes[pe + 1] === 0x45 && bytes[pe + 2] === 0 && bytes[pe + 3] === 0;
}

// Locate the executable's first icon group and each icon image slot in it.
export function parsePeIconSlots(bytes) {
  if (!isPeExe(bytes)) throw new Error('The player host is not a valid Windows executable.');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const peOff = dv.getUint32(0x3c, true);
  const coff = peOff + 4;
  const numSections = dv.getUint16(coff + 2, true);
  const sizeOfOptional = dv.getUint16(coff + 16, true);
  const opt = coff + 20;
  const magic = dv.getUint16(opt, true);
  if (magic !== 0x10b && magic !== 0x20b) throw new Error('Unsupported executable format.');
  const ddOff = opt + (magic === 0x20b ? 112 : 96);
  const rsrcRva = dv.getUint32(ddOff + 16, true);
  if (!rsrcRva) throw new Error('The player host has no resources.');

  const secOff = opt + sizeOfOptional;
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const s = secOff + i * 40;
    sections.push({
      va: dv.getUint32(s + 12, true),
      vsize: dv.getUint32(s + 8, true),
      rawSize: dv.getUint32(s + 16, true),
      rawPtr: dv.getUint32(s + 20, true)
    });
  }
  const rvaToOff = (rva) => {
    for (const s of sections) {
      const span = Math.max(s.vsize, s.rawSize);
      if (rva >= s.va && rva < s.va + span) return s.rawPtr + (rva - s.va);
    }
    throw new Error(`Resource RVA 0x${rva.toString(16)} is outside every section.`);
  };
  const base = rvaToOff(rsrcRva);

  const readDir = (dirOff) => {
    const abs = base + dirOff;
    const named = dv.getUint16(abs + 12, true);
    const ids = dv.getUint16(abs + 14, true);
    const entries = [];
    for (let i = 0; i < named + ids; i++) {
      const e = abs + 16 + i * 8;
      const nameField = dv.getUint32(e, true);
      const dataField = dv.getUint32(e + 4, true);
      entries.push({
        named: (nameField & 0x80000000) !== 0,
        id: nameField & 0x7fffffff,
        subdir: (dataField & 0x80000000) !== 0,
        target: dataField & 0x7fffffff
      });
    }
    return entries;
  };

  // type (3 = RT_ICON, 14 = RT_GROUP_ICON) -> name id -> language -> data entry
  const collectType = (typeId) => {
    const out = new Map();
    const root = readDir(0);
    const typeEntry = root.find((e) => !e.named && e.id === typeId && e.subdir);
    if (!typeEntry) return out;
    for (const idEntry of readDir(typeEntry.target)) {
      if (!idEntry.named && idEntry.subdir) {
        for (const langEntry of readDir(idEntry.target)) {
          if (langEntry.subdir) continue;
          const entryOff = base + langEntry.target;
          const dataRva = dv.getUint32(entryOff, true);
          const size = dv.getUint32(entryOff + 4, true);
          out.set(idEntry.id, { id: idEntry.id, dataRva, off: rvaToOff(dataRva), size, entryOff });
          break;
        }
      }
    }
    return out;
  };

  const icons = collectType(3);
  const groups = collectType(14);
  if (!groups.size) throw new Error('The player host has no icon group.');
  const group = groups.values().next().value;
  const count = dv.getUint16(group.off + 4, true);
  const slots = [];
  let entryPos = group.off + 6;
  for (let i = 0; i < count; i++) {
    const bw = bytes[entryPos];
    const bh = bytes[entryPos + 1];
    const bytesInRes = dv.getUint32(entryPos + 8, true);
    const iconId = dv.getUint16(entryPos + 12, true);
    const width = bw === 0 ? 256 : bw;
    const height = bh === 0 ? 256 : bh;
    const icon = icons.get(iconId);
    if (icon) {
      slots.push({
        id: iconId,
        width,
        height,
        off: icon.off,
        size: icon.size,
        bytesInRes,
        entryOff: icon.entryOff,
        groupEntryOff: entryPos
      });
    }
    entryPos += 14;
  }
  return slots;
}

// dibsBySize: { 256: Uint8Array, 128: Uint8Array, ... }
export function patchExeIcons(hostBytes, dibsBySize) {
  const out = new Uint8Array(hostBytes);
  const slots = parsePeIconSlots(out);
  const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
  let patched = 0;
  for (const slot of slots) {
    const size = Math.min(slot.width, slot.height);
    const dib = dibsBySize[size] || dibsBySize[slot.width];
    if (!dib || dib.length > slot.size) continue;
    out.set(dib, slot.off);
    if (dib.length < slot.size) out.fill(0, slot.off + dib.length, slot.off + slot.size);
    dv.setUint32(slot.entryOff + 4, dib.length, true);
    dv.setUint32(slot.groupEntryOff + 8, dib.length, true);
    patched += 1;
  }
  return { bytes: out, patched, total: slots.length };
}
