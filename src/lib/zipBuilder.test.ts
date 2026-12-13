import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZip, crc32 } from './zipBuilder';

test('crc32 matches standard IEEE 802.3 vector for "123456789"', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('buildZip produces valid PKZIP headers and EOCD count', () => {
  const archive = buildZip([
    { path: 'CompositeParts/README.md', content: '# Test\n' },
    { path: 'CompositeParts/Mod.cs', content: 'public class Mod {}' },
  ]);

  // Local file header signature PK\x03\x04
  assert.equal(archive[0], 0x50);
  assert.equal(archive[1], 0x4b);
  assert.equal(archive[2], 0x03);
  assert.equal(archive[3], 0x04);

  // EOCD at the end (22 bytes)
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const eocdOffset = archive.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
});
