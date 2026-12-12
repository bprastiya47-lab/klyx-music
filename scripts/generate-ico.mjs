#!/usr/bin/env node
/**
 * Pure-Node Multi-Size Windows ICO Generator (zero native dependencies, K10).
 * Packs 16, 32, 48, 64, 128, and 256 px PNG frames of the KLYX mark into build/icon.ico.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderKlyxSquarePng } from './generate-brand.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

export const ICO_SIZES = [16, 32, 48, 64, 128, 256];

export function readPngDimensions(buf) {
  if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('Input file is not a valid PNG');
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

export function buildIcoBuffer(pngBuffers) {
  const count = pngBuffers.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + count * dirEntrySize;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const entries = [];
  for (const buf of pngBuffers) {
    const { width, height } = readPngDimensions(buf);
    const entry = Buffer.alloc(dirEntrySize);
    entry.writeUInt8(width >= 256 ? 0 : width, 0);
    entry.writeUInt8(height >= 256 ? 0 : height, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...entries, ...pngBuffers]);
}

export function readIcoFrameSizes(icoBuf) {
  if (icoBuf.length < 6 || icoBuf.readUInt16LE(2) !== 1) return [];
  const count = icoBuf.readUInt16LE(4);
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const base = 6 + i * 16;
    if (base + 16 > icoBuf.length) break;
    const w = icoBuf.readUInt8(base) || 256;
    sizes.push(w);
  }
  return sizes;
}

function main() {
  const brandPath = path.join(ROOT, 'src', 'brand', 'brand.json');
  const brand = fs.existsSync(brandPath)
    ? JSON.parse(fs.readFileSync(brandPath, 'utf8'))
    : { colors: { background: '#0B0F0C', accent: '#C4F135', foreground: '#F4F7F4' } };

  const pngBuffers = ICO_SIZES.map((sz) =>
    renderKlyxSquarePng(sz, {
      bgHex: brand.colors?.background || '#0B0F0C',
      accentHex: brand.colors?.accent || '#C4F135',
      fgHex: brand.colors?.foreground || '#F4F7F4',
    })
  );
  const icoBuffer = buildIcoBuffer(pngBuffers);

  const outDir = path.join(ROOT, 'build');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'icon.ico');
  fs.writeFileSync(outPath, icoBuffer);
  console.log(
    `[generate-ico] Generated ${outPath} (${icoBuffer.length} bytes, sizes: ${ICO_SIZES.join(', ')} px).`
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  main();
}
