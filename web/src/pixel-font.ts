import { BUFFER_SCALE } from "./layout";
import type { Painter } from "./frame-recorder";

// A bitmap font drawn at twice the board's resolution: each glyph pixel is
// half a board pixel. At the board's own resolution letters only had 3x5
// pixels, too few for a W that is symmetric yet no wider than its neighbours
// (issues #25 and #46). The render buffer is twice the board's size, so these
// half pixels land on real buffer pixels and stay crisp.
//
// Glyphs are nine half-pixels tall. Strokes are two half-pixels wide, so the
// text keeps the weight of the chunky board art. Every glyph advances eight
// half-pixels (four board pixels, as most glyphs did before), so layouts
// measured with textWidth barely moved; only text with the old wider M or W
// got a pixel or two narrower. Most glyphs are six wide with a two-wide gap.
// M, N, V, W and # need an odd width to be symmetric, so they take seven and
// leave a one-wide gap.
// Kept out of Prettier so each glyph stays on one line and the table reads
// as a font sheet.
// prettier-ignore
const GLYPHS: Readonly<Record<string, ReadonlyArray<string>>> = {
  A: [".1111.", "11..11", "11..11", "11..11", "111111", "11..11", "11..11", "11..11", "11..11"],
  B: ["11111.", "11..11", "11..11", "11..11", "11111.", "11..11", "11..11", "11..11", "11111."],
  C: [".1111.", "11..11", "11....", "11....", "11....", "11....", "11....", "11..11", ".1111."],
  D: ["11111.", "11..11", "11..11", "11..11", "11..11", "11..11", "11..11", "11..11", "11111."],
  E: ["111111", "11....", "11....", "11....", "11111.", "11....", "11....", "11....", "111111"],
  F: ["111111", "11....", "11....", "11....", "11111.", "11....", "11....", "11....", "11...."],
  G: [".1111.", "11..11", "11....", "11....", "11.111", "11..11", "11..11", "11..11", ".11111"],
  H: ["11..11", "11..11", "11..11", "11..11", "111111", "11..11", "11..11", "11..11", "11..11"],
  I: ["111111", "..11..", "..11..", "..11..", "..11..", "..11..", "..11..", "..11..", "111111"],
  J: ["....11", "....11", "....11", "....11", "....11", "....11", "11..11", "11..11", ".1111."],
  K: ["11..11", "11..11", "11.11.", "1111..", "111...", "1111..", "11.11.", "11..11", "11..11"],
  L: ["11....", "11....", "11....", "11....", "11....", "11....", "11....", "11....", "111111"],
  M: [
    "11...11", "111.111", "1111111", "11.1.11", "11...11", "11...11", "11...11", "11...11",
    "11...11",
  ],
  N: [
    "11...11", "111..11", "111..11", "11.1.11", "11.1.11", "11..111", "11..111", "11...11",
    "11...11",
  ],
  O: [".1111.", "11..11", "11..11", "11..11", "11..11", "11..11", "11..11", "11..11", ".1111."],
  P: ["11111.", "11..11", "11..11", "11..11", "11111.", "11....", "11....", "11....", "11...."],
  Q: [".1111.", "11..11", "11..11", "11..11", "11..11", "11..11", "11.111", ".1111.", "....11"],
  R: ["11111.", "11..11", "11..11", "11..11", "11111.", "1111..", "11.11.", "11..11", "11..11"],
  S: [".1111.", "11..11", "11....", "11....", ".1111.", "....11", "....11", "11..11", ".1111."],
  T: ["111111", "..11..", "..11..", "..11..", "..11..", "..11..", "..11..", "..11..", "..11.."],
  U: ["11..11", "11..11", "11..11", "11..11", "11..11", "11..11", "11..11", "11..11", ".1111."],
  V: [
    "11...11", "11...11", "11...11", "11...11", "11...11", ".11.11.", ".11.11.", "..111..",
    "...1...",
  ],
  W: [
    "11...11", "11...11", "11...11", "11...11", "11.1.11", "11.1.11", "1111111", "111.111",
    "11...11",
  ],
  X: ["11..11", "11..11", "11..11", ".1111.", "..11..", ".1111.", "11..11", "11..11", "11..11"],
  Y: ["11..11", "11..11", "11..11", ".1111.", "..11..", "..11..", "..11..", "..11..", "..11.."],
  Z: ["111111", "....11", "....11", "...11.", "..11..", ".11...", "11....", "11....", "111111"],
  // Slashed, so it reads as neither O nor D.
  "0": [".1111.", "11..11", "11..11", "11.111", "11.111", "111.11", "111.11", "11..11", ".1111."],
  "1": ["..11..", ".111..", "1111..", "..11..", "..11..", "..11..", "..11..", "..11..", "111111"],
  "2": [".1111.", "11..11", "....11", "....11", "...11.", "..11..", ".11...", "11....", "111111"],
  "3": [".1111.", "11..11", "....11", "....11", "..111.", "....11", "....11", "11..11", ".1111."],
  "4": ["11..11", "11..11", "11..11", "11..11", "111111", "....11", "....11", "....11", "....11"],
  "5": ["111111", "11....", "11....", "11111.", "....11", "....11", "....11", "11..11", ".1111."],
  "6": [".1111.", "11....", "11....", "11111.", "11..11", "11..11", "11..11", "11..11", ".1111."],
  "7": ["111111", "....11", "....11", "...11.", "...11.", "..11..", "..11..", "..11..", "..11.."],
  "8": [".1111.", "11..11", "11..11", "11..11", ".1111.", "11..11", "11..11", "11..11", ".1111."],
  "9": [".1111.", "11..11", "11..11", "11..11", ".11111", "....11", "....11", "....11", ".1111."],
  " ": ["......", "......", "......", "......", "......", "......", "......", "......", "......"],
  ":": ["......", "......", "..11..", "..11..", "......", "......", "..11..", "..11..", "......"],
  "#": [
    ".11.11.", ".11.11.", "1111111", ".11.11.", ".11.11.", ".11.11.", "1111111", ".11.11.",
    ".11.11.",
  ],
  ".": ["......", "......", "......", "......", "......", "......", "......", "..11..", "..11.."],
  "!": ["..11..", "..11..", "..11..", "..11..", "..11..", "..11..", "......", "..11..", "..11.."],
  "-": ["......", "......", "......", "......", ".1111.", "......", "......", "......", "......"],
  "/": ["....11", "....11", "...11.", "...11.", "..11..", ".11...", ".11...", "11....", "11...."],
  "?": [".1111.", "11..11", "....11", "...11.", "..11..", "..11..", "......", "..11..", "..11.."],
  "+": ["......", "......", "..11..", "..11..", "111111", "..11..", "..11..", "......", "......"],
  "<": ["......", "....11", "...11.", "..11..", ".11...", "..11..", "...11.", "....11", "......"],
  ">": ["......", "11....", ".11...", "..11..", "...11.", "..11..", ".11...", "11....", "......"],
  "'": ["..11..", "..11..", "..11..", "......", "......", "......", "......", "......", "......"],
  "%": ["11..11", "11..11", "....11", "...11.", "..11..", ".11...", "11....", "11..11", "11..11"],
};

// Glyph metrics in half-pixels.
const ADVANCE = 8;
const SUBPIXELS = BUFFER_SCALE;
// How far each glyph advances, in board pixels.
export const GLYPH_ADVANCE = ADVANCE / SUBPIXELS;

const glyphFor = (char: string): ReadonlyArray<string> => GLYPHS[char] ?? GLYPHS["?"] ?? [];
const inkWidth = (glyph: ReadonlyArray<string>): number => glyph[0]?.length ?? 0;

// Width in board pixels, from the left edge of the first glyph to the right
// edge of the last one's ink. Multiply-by-scale applies as for drawText.
export const textWidth = (text: string, scale = 1): number => {
  const glyphs = [...text.toUpperCase()].map(glyphFor);
  const last = glyphs.at(-1);
  if (!last) return 0;
  return (((glyphs.length - 1) * ADVANCE + inkWidth(last)) * scale) / SUBPIXELS;
};

// Draws onto a context whose transform maps board pixels to SUBPIXELS buffer
// pixels each; x and y are in board pixels, and snap to the nearest buffer
// pixel. Runs of ink in a row become one rect, which keeps the per-frame fill
// count down.
export const drawText = (
  ctx: Painter,
  text: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
): void => {
  ctx.fillStyle = color;
  const unit = scale / SUBPIXELS;
  const top = Math.round(y * SUBPIXELS) / SUBPIXELS;
  let cursorX = Math.round(x * SUBPIXELS) / SUBPIXELS;

  for (const char of text.toUpperCase()) {
    glyphFor(char).forEach((row, rowIndex) => {
      let runStart = -1;
      for (let col = 0; col <= row.length; col += 1) {
        const inked = row[col] === "1";
        if (inked && runStart < 0) runStart = col;
        if (!inked && runStart >= 0) {
          ctx.fillRect(
            cursorX + runStart * unit,
            top + rowIndex * unit,
            (col - runStart) * unit,
            unit,
          );
          runStart = -1;
        }
      }
    });
    cursorX += ADVANCE * unit;
  }
};

// Exposed so tests can check every glyph's shape.
export const glyphTable = GLYPHS;
