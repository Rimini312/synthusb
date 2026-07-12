// Genera los iconos PNG de la PWA sin dependencias externas:
// codificador PNG mínimo (zlib de Node) + dibujo por píxel.
// Uso: node scripts/make-icons.mjs <directorio-de-salida>
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const outDir = process.argv[2] ?? "public/icons";
mkdirSync(outDir, { recursive: true });

const BG = [0x0b, 0x0d, 0x0f];
const AMBER = [0xff, 0xb0, 0x00];
const CYAN = [0x6f, 0xb3, 0xc8];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, pixels) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filtro: ninguno
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // profundidad
  ihdr[9] = 6;  // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeIcon(size) {
  const px = Buffer.alloc(size * size * 4);
  const set = (x, y, [r, g, b]) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, BG);

  // Onda senoidal ámbar gruesa (la "onda" del nombre).
  const amp = size * 0.16;
  const mid = size * 0.52;
  const thick = Math.max(2, Math.round(size * 0.06));
  for (let x = Math.round(size * 0.14); x < size * 0.86; x++) {
    const t = (x - size * 0.14) / (size * 0.72);
    const y = mid + Math.sin(t * Math.PI * 2) * amp;
    for (let dy = -thick; dy <= thick; dy++) {
      for (let dx = -1; dx <= 1; dx++) set(x + dx, Math.round(y) + dy, AMBER);
    }
  }
  // Punto de actividad MIDI (cian), arriba a la derecha.
  const cx = Math.round(size * 0.78), cy = Math.round(size * 0.24);
  const r = Math.max(2, Math.round(size * 0.05));
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++)
      if (dx * dx + dy * dy <= r * r) set(cx + dx, cy + dy, CYAN);

  return encodePng(size, px);
}

for (const size of [192, 512]) {
  writeFileSync(join(outDir, `icon-${size}.png`), makeIcon(size));
  console.log(`✓ ${join(outDir, `icon-${size}.png`)}`);
}
