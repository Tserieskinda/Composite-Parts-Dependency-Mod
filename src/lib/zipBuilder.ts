export interface ZipEntryInput {
  path: string;
  content: string | Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeUtf8(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function writeU16(view: DataView, offset: number, val: number) {
  view.setUint16(offset, val & 0xffff, true);
}

function writeU32(view: DataView, offset: number, val: number) {
  view.setUint32(offset, val >>> 0, true);
}

/**
 * Creates a standard PKZIP archive (STORE compression, UTF-8 filenames)
 * with zero external runtime dependencies.
 */
export function buildZip(entries: ZipEntryInput[]): Uint8Array {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanPath = entry.path.replace(/^\/+/, '');
    const nameBytes = encodeUtf8(cleanPath);
    const dataBytes =
      typeof entry.content === 'string' ? encodeUtf8(entry.content) : entry.content;
    const sum = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lView = new DataView(localHeader.buffer);
    writeU32(lView, 0, 0x04034b50); // signature
    writeU16(lView, 4, 20); // version needed
    writeU16(lView, 6, 0x0800); // UTF-8 flag
    writeU16(lView, 8, 0); // method: STORE
    writeU16(lView, 10, 0); // mod time
    writeU16(lView, 12, 0x5421); // mod date
    writeU32(lView, 14, sum);
    writeU32(lView, 18, dataBytes.length);
    writeU32(lView, 22, dataBytes.length);
    writeU16(lView, 26, nameBytes.length);
    writeU16(lView, 28, 0); // extra length
    localHeader.set(nameBytes, 30);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cView = new DataView(centralHeader.buffer);
    writeU32(cView, 0, 0x02014b50); // signature
    writeU16(cView, 4, 20); // version made by
    writeU16(cView, 6, 20); // version needed
    writeU16(cView, 8, 0x0800); // UTF-8 flag
    writeU16(cView, 10, 0); // method: STORE
    writeU16(cView, 12, 0); // mod time
    writeU16(cView, 14, 0x5421); // mod date
    writeU32(cView, 16, sum);
    writeU32(cView, 20, dataBytes.length);
    writeU32(cView, 24, dataBytes.length);
    writeU16(cView, 28, nameBytes.length);
    writeU16(cView, 30, 0); // extra length
    writeU16(cView, 32, 0); // comment length
    writeU16(cView, 34, 0); // disk start
    writeU16(cView, 36, 0); // internal attrs
    writeU32(cView, 38, 0); // external attrs
    writeU32(cView, 42, offset); // relative offset of local header
    centralHeader.set(nameBytes, 46);

    localChunks.push(localHeader, dataBytes);
    centralChunks.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const chunk of centralChunks) centralSize += chunk.length;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const eView = new DataView(eocd.buffer);
  writeU32(eView, 0, 0x06054b50);
  writeU16(eView, 4, 0);
  writeU16(eView, 6, 0);
  writeU16(eView, 8, entries.length);
  writeU16(eView, 10, entries.length);
  writeU32(eView, 12, centralSize);
  writeU32(eView, 16, offset);
  writeU16(eView, 20, 0);

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const chunk of localChunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  for (const chunk of centralChunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  output.set(eocd, cursor);
  return output;
}
