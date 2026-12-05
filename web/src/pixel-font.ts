// A tiny bitmap font, five pixels tall. Most glyphs are three pixels wide.
// M and % are five wide, because at three they read as H and X. W is four:
// at three it reads as H, and at five it looked oversized beside its
// neighbours (in NEW, say), so its notch sits off-centre.
const GLYPHS: Readonly<Record<string, string>> = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011",
  D: "110101101101110", E: "111100110100111", F: "111100110100100",
  G: "011100101101011", H: "101101111101101", I: "111010010010111",
  J: "001001001101010", K: "101101110101101", L: "100100100100111",
  M: "1000111011101011000110001", N: "110101101101101", O: "010101101101010",
  P: "110101110100100", Q: "010101101110011", R: "110101110101101",
  S: "011100010001110", T: "111010010010010", U: "101101101101111",
  V: "101101101010010", W: "10011001101111111001", X: "101101010101101",
  Y: "101101010010010", Z: "111001010100111",
  "0": "111101101101111", "1": "010110010010111", "2": "110001010100111",
  "3": "110001010001110", "4": "101101111001001", "5": "111100110001110",
  "6": "011100110101010", "7": "111001010010010", "8": "111101111101111",
  "9": "010101011001110",
  " ": "000000000000000", ":": "000010000010000", "#": "101111101111101",
  ".": "000000000000010", "!": "010010010000010", "-": "000000111000000",
  "/": "001001010100100", "?": "110001010000010", "+": "000010111010000",
  "<": "001010100010001", ">": "100010001010100", "'": "010010000000000", "%": "1100111010001000101110011",
};

const GLYPH_H = 5;

const glyphFor = (char: string): string => GLYPHS[char] ?? GLYPHS["?"] ?? "";
const glyphWidth = (glyph: string): number => glyph.length / GLYPH_H;

// Width in pixels, with one pixel of spacing between glyphs.
export const textWidth = (text: string, scale = 1): number => {
  const glyphs = [...text.toUpperCase()].map(glyphFor);
  if (glyphs.length === 0) return 0;
  const inked = glyphs.reduce((sum, glyph) => sum + glyphWidth(glyph), 0);
  return (inked + glyphs.length - 1) * scale;
};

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
    const glyph = glyphFor(char);
    const width = glyphWidth(glyph);

    for (let index = 0; index < glyph.length; index += 1) {
      if (glyph[index] === "1") {
        ctx.fillRect(
          cursorX + (index % width) * scale,
          top + Math.floor(index / width) * scale,
          scale,
          scale,
        );
      }
    }

    cursorX += (width + 1) * scale;
  }
};
