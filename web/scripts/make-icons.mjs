// Draws the app icons as pixel art and writes them as PNGs into public/icons.
// Run with `node web/scripts/make-icons.mjs` after changing the design; the
// output is committed so builds don't depend on this script.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

// Colours from src/palette.ts.
const C = {
  void: "#14111a",
  outline: "#1a1420",
  face: "#efe4cc",
  shade: "#d6c7a8",
  back: "#5d4670",
  backLight: "#7a5f8c",
  red: "#b8323f",
  gold: "#e8b860",
};

const MOTIF = 32; // the design is a 32x32 pixel grid

/** @returns {Map<string, string>} "x,y" -> colour for the 32x32 motif */
function motif() {
  const px = new Map();
  const set = (x, y, c) => px.set(`${x},${y}`, c);
  const card = (x0, y0, w, h, fill) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const edgeX = x === x0 || x === x0 + w - 1;
        const edgeY = y === y0 || y === y0 + h - 1;
        if (edgeX && edgeY) continue; // rounded corner
        set(x, y, edgeX || edgeY ? C.outline : fill(x - x0, y - y0, w, h));
      }
    }
  };
  const bitmap = (x0, y0, rows, c, scale = 1) =>
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== "1") return;
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++) set(x0 + x * scale + dx, y0 + y * scale + dy, c);
      }),
    );

  // Card back, fanned behind: the same lattice the game's card backs use.
  card(3, 2, 18, 24, (x, y, w, h) => {
    if (x === 1 || y === 1 || x === w - 2 || y === h - 2) return C.backLight;
    return (x + y) % 4 === 0 || (x - y + 64) % 4 === 0 ? C.backLight : C.back;
  });
  // Ace of hearts in front, with the shaded right/bottom edge of the game's cards.
  card(11, 5, 18, 26, (x, y, w, h) => (x === w - 2 || y === h - 2 ? C.shade : C.face));
  bitmap(13, 7, [".1.", "1.1", "111", "1.1", "1.1"], C.red);
  bitmap(
    13,
    14,
    [".11.11.", "1111111", "1111111", "1111111", ".11111.", "..111..", "...1..."],
    C.red,
    2,
  );
  return px;
}

function hex(c) {
  return [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
}

/** Renders the motif at an integer `scale`, centred on a `size` square of void. */
function render(size, scale) {
  const rgb = new Uint8Array(size * size * 3);
  const bg = hex(C.void);
  const offset = Math.floor((size - MOTIF * scale) / 2);
  const px = motif();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mx = Math.floor((x - offset) / scale);
      const my = Math.floor((y - offset) / scale);
      const inside = x >= offset && y >= offset && mx < MOTIF && my < MOTIF;
      const c = (inside && px.get(`${mx},${my}`)) || null;
      rgb.set(c ? hex(c) : bg, (y * size + x) * 3);
    }
  }
  return encodePng(size, size, rgb);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** Minimal opaque 8-bit RGB PNG (icons must be opaque for iOS anyway). */
function encodePng(w, h, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // bit depth 8, colour type RGB
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0; // filter: none
    Buffer.from(rgb.subarray(y * w * 3, (y + 1) * w * 3)).copy(raw, y * (w * 3 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
mkdirSync(outDir, { recursive: true });
// Integer scales keep the pixels square. The maskable icon keeps the motif
// inside the central safe zone, since launchers crop it to a circle or squircle.
const icons = [
  ["icon-192.png", 192, 6],
  ["icon-512.png", 512, 16],
  ["icon-maskable-512.png", 512, 10],
  ["apple-touch-icon.png", 180, 5],
];
for (const [name, size, scale] of icons) {
  writeFileSync(join(outDir, name), render(size, scale));
  console.log(`wrote ${name}`);
}
