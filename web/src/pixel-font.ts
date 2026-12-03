// A tiny 3x5 bitmap font. Each glyph is five rows of three pixels.
const GLYPHS: Readonly<Record<string, string>> = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011",
  D: "110101101101110", E: "111100110100111", F: "111100110100100",
  G: "011100101101011", H: "101101111101101", I: "111010010010111",
  J: "001001001101010", K: "101101110101101", L: "100100100100111",
  M: "101111101101101", N: "110101101101101", O: "010101101101010",
  P: "110101110100100", Q: "010101101110011", R: "110101110101101",
  S: "011100010001110", T: "111010010010010", U: "101101101101111",
  V: "101101101101010", W: "101101101111101", X: "101101010101101",
  Y: "101101010010010", Z: "111001010100111",
  "0": "111101101101111", "1": "010110010010111", "2": "110001010100111",
  "3": "110001010001110", "4": "101101111001001", "5": "111100110001110",
  "6": "011100110101010", "7": "111001010010010", "8": "010101010101010",
  "9": "010101011001110",
  " ": "000000000000000", ":": "000010000010000", "#": "101111101111101",
  ".": "000000000000010", "!": "010010010000010", "-": "000000111000000",
  "/": "001001010100100", "?": "110001010000010", "+": "000010111010000",
  "<": "001010100010001", ">": "100010001010100", "'": "010010000000000",
};

export const GLYPH_W = 3;
export const GLYPH_H = 5;

export const textWidth = (text: string, scale = 1): number =>
  text.length === 0 ? 0 : (text.length * (GLYPH_W + 1) - 1) * scale;

export const drawText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
): void => {
  ctx.fillStyle = color;
  let cursorX = Math.round(x);
  const top = Math.round(y);

  for (const char of text.toUpperCase()) {
    const glyph = GLYPHS[char] ?? GLYPHS["?"] ?? "";

    for (let index = 0; index < glyph.length; index += 1) {
      if (glyph[index] === "1") {
        ctx.fillRect(
          cursorX + (index % GLYPH_W) * scale,
          top + Math.floor(index / GLYPH_W) * scale,
          scale,
          scale,
        );
      }
    }

    cursorX += (GLYPH_W + 1) * scale;
  }
};
