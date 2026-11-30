#!/usr/bin/env node
/**
 * Pure-Node PNG-to-ICO generator (zero native dependencies).
 * Produces a Windows Vista+ compatible multi-entry ICO wrapping PNG frames
 * from public/pwa-192x192.png and public/pwa-512x512.png into build/icon.ico.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readPngDimensions(buf) {
  // PNG signature (8 bytes) + IHDR length (4) + "IHDR" (4) + width (4) + height (4)
  if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('Input file is not a valid PNG');
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function buildIcoBuffer(pngBuffers) {
  const count = pngBuffers.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + count * dirEntrySize;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = ICO
  header.writeUInt16LE(count, 4);

  const entries = [];
  for (const buf of pngBuffers) {
    const { width, height } = readPngDimensions(buf);
    const entry = Buffer.alloc(dirEntrySize);
    // Width/height byte: 0 represents 256px (or >=256px PNG frame in Vista+ ICO)
    entry.writeUInt8(width >= 256 ? 0 : width, 0);
    entry.writeUInt8(height >= 256 ? 0 : height, 1);
    entry.writeUInt8(0, 2); // color palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(buf.length, 8); // image size
    entry.writeUInt32LE(offset, 12); // offset
    entries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...entries, ...pngBuffers]);
}

const candidates = [
  path.join(ROOT, 'public', 'pwa-192x192.png'),
  path.join(ROOT, 'public', 'pwa-512x512.png'),
].filter((p) => fs.existsSync(p));

if (candidates.length === 0) {
  console.error('[generate-ico] No source PNG icons found in public/.');
  process.exit(1);
}

const pngBuffers = candidates.map((p) => fs.readFileSync(p));
const icoBuffer = buildIcoBuffer(pngBuffers);

const outDir = path.join(ROOT, 'build');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'icon.ico');
fs.writeFileSync(outPath, icoBuffer);
console.log(`[generate-ico] Generated ${outPath} (${icoBuffer.length} bytes, ${candidates.length} PNG frames).`);
