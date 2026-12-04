import type { Card, Rank, Suit } from "@caheinz2/solitaire-core";
import { CARD_H, CARD_W } from "./layout";
import { PALETTE } from "./palette";
import { drawText } from "./pixel-font";

type Bitmap = ReadonlyArray<string>;

// Bold 5x7 rank glyphs for the card index (much easier to read than 3x5).
const RANK_GLYPHS: Readonly<Record<Rank, Bitmap>> = {
  A: [".111.", "11.11", "11.11", "11111", "11.11", "11.11", "11.11"],
  "2": ["1111.", "...11", "...11", ".111.", "11...", "11...", "11111"],
  "3": ["1111.", "...11", "...11", ".111.", "...11", "...11", "1111."],
  "4": ["11.11", "11.11", "11.11", "11111", "...11", "...11", "...11"],
  "5": ["11111", "11...", "1111.", "...11", "...11", "...11", "1111."],
  "6": [".111.", "11...", "11...", "1111.", "11.11", "11.11", ".111."],
  "7": ["11111", "...11", "..11.", "..11.", ".11..", ".11..", ".11.."],
  "8": [".111.", "11.11", "11.11", ".111.", "11.11", "11.11", ".111."],
  "9": [".111.", "11.11", "11.11", ".1111", "...11", "...11", ".111."],
  // Thin strokes keep "10" as narrow as the other ranks, so its corner
  // index fits the tight waste fan.
  "10": ["1.111", "1.1.1", "1.1.1", "1.1.1", "1.1.1", "1.1.1", "1.111"],
  J: ["..111", "...11", "...11", "...11", "...11", "11.11", ".111."],
  Q: [".111.", "11.11", "11.11", "11.11", "11.11", ".111.", "...11"],
  K: ["11.11", "11.11", "1111.", "111..", "1111.", "11.11", "11.11"],
};

const SMALL_SUITS: Readonly<Record<Suit, Bitmap>> = {
  hearts: [".1.1.", "11111", "11111", ".111.", "..1.."],
  diamonds: ["..1..", ".111.", "11111", ".111.", "..1.."],
  clubs: [".111.", ".111.", "11111", "11.11", "..1.."],
  spades: ["..1..", ".111.", "11111", "1.1.1", "..1.."],
};

const BIG_SUITS: Readonly<Record<Suit, Bitmap>> = {
  hearts: [".11.11.", "1111111", "1111111", "1111111", ".11111.", "..111..", "...1..."],
  diamonds: ["...1...", "..111..", ".11111.", "1111111", ".11111.", "..111..", "...1..."],
  clubs: ["..111..", "..111..", "11.1.11", "1111111", "11.1.11", "...1...", "..111.."],
  spades: ["...1...", "..111..", ".11111.", "1111111", "1111111", "...1...", "..111.."],
};

// Tiny court portraits. s = suit color, g = gold, f = skin, d = dark,
// h = hair, w = white, j = jewel.
const COURT: Readonly<Partial<Record<Rank, Bitmap>>> = {
  K: [
    "g..g.g..g",
    "ggggggggg",
    ".ggjgjgg.",
    ".fffffff.",
    ".ffdfdff.",
    ".fffffff.",
    ".wwfffww.",
    ".wwwwwww.",
    "sswwwwwss",
    "ssswwwsss",
    "sssswssss",
    "sssssssss",
    "sgsssssgs",
  ],
  Q: [
    "...ggg...",
    "..gjgjg..",
    ".hhhhhhh.",
    "hhfffffhh",
    "hhfdffdhh",
    "hhfffffhh",
    "hh.fsf.hh",
    "h..fff..h",
    "..sssss..",
    ".sswgwss.",
    "sssswssss",
    "sssssssss",
    "sgsssssgs",
  ],
  J: [
    "..sssss..",
    ".sssssssg",
    "sssssssgg",
    ".hfffffh.",
    ".hfdffdh.",
    ".hfffffh.",
    "..ffdff..",
    "...fff...",
    "..sgggs..",
    ".ssgsgss.",
    "ssssgssss",
    "sssssssss",
    "sgsssssgs",
  ],
};

const MOON: Bitmap = [
  "..ggg..",
  ".gg....",
  "gg.....",
  "gg.....",
  "gg.....",
  ".gg....",
  "..ggg..",
];

const INDEX_LEFT = 2;

// How far from a card's left edge its corner index (rank, gap, suit)
// reaches, so the waste fan can be checked against it in tests.
export const cornerIndexRight = (card: Card): number =>
  INDEX_LEFT + (RANK_GLYPHS[card.rank][0]?.length ?? 5) + 1 + (SMALL_SUITS[card.suit][0]?.length ?? 5);

const suitColor = (suit: Suit): string =>
  suit === "hearts" || suit === "diamonds" ? PALETTE.red : PALETTE.black;

const drawBitmap = (
  ctx: CanvasRenderingContext2D,
  bitmap: Bitmap,
  x: number,
  y: number,
  colors: Readonly<Record<string, string>>,
  scale = 1,
): void => {
  bitmap.forEach((row, rowIndex) => {
    [...row].forEach((pixel, columnIndex) => {
      const color = colors[pixel];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(
          x + columnIndex * scale,
          y + rowIndex * scale,
          scale,
          scale,
        );
      }
    });
  });
};

const createCanvas = (
  w: number,
  h: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas unavailable");
  }
  return [canvas, ctx];
};

// Rounded pixel rectangle: 1px outline with the four corner pixels cut.
const drawCardBody = (
  ctx: CanvasRenderingContext2D,
  fill: string,
  shade: string,
): void => {
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(1, 0, CARD_W - 2, CARD_H);
  ctx.fillRect(0, 1, CARD_W, CARD_H - 2);
  ctx.fillStyle = fill;
  ctx.fillRect(1, 1, CARD_W - 2, CARD_H - 2);
  ctx.fillStyle = shade;
  ctx.fillRect(1, CARD_H - 2, CARD_W - 2, 1);
  ctx.fillRect(CARD_W - 2, 1, 1, CARD_H - 2);
};

const buildFace = (card: Card): HTMLCanvasElement => {
  const [canvas, ctx] = createCanvas(CARD_W, CARD_H);
  const color = suitColor(card.suit);
  drawCardBody(ctx, PALETTE.cardFace, PALETTE.cardShade);

  // Corner index: rank then suit, readable in both stack directions
  // (the top strip shows in a tableau column, the left strip in the fan).
  const rankGlyph = RANK_GLYPHS[card.rank];
  drawBitmap(ctx, rankGlyph, INDEX_LEFT, 2, { "1": color });
  const suitX = INDEX_LEFT + (rankGlyph[0]?.length ?? 5) + 1;
  drawBitmap(ctx, SMALL_SUITS[card.suit], suitX, 3, { "1": color });

  const court = COURT[card.rank];
  if (court) {
    drawBitmap(ctx, court, 8, 15, {
      s: color,
      g: PALETTE.gold,
      f: PALETTE.skin,
      d: PALETTE.outline,
      h: PALETTE.hair,
      w: PALETTE.white,
      j: PALETTE.jewel,
    });
  } else if (card.rank === "A") {
    drawBitmap(ctx, BIG_SUITS[card.suit], 6, 13, { "1": color }, 2);
  } else {
    drawBitmap(ctx, BIG_SUITS[card.suit], 9, 18, { "1": color });
  }

  return canvas;
};

const buildBack = (): HTMLCanvasElement => {
  const [canvas, ctx] = createCanvas(CARD_W, CARD_H);
  drawCardBody(ctx, PALETTE.back, PALETTE.back);

  ctx.fillStyle = PALETTE.backLight;
  for (let y = 3; y < CARD_H - 3; y += 1) {
    for (let x = 3; x < CARD_W - 3; x += 1) {
      if ((x + y) % 4 === 0 || (x - y + 400) % 4 === 0) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  ctx.strokeStyle = PALETTE.cardFace;
  ctx.lineWidth = 1;
  ctx.strokeRect(2.5, 2.5, CARD_W - 5, CARD_H - 5);

  ctx.fillStyle = PALETTE.back;
  ctx.fillRect(7, 12, 11, 11);
  drawBitmap(ctx, MOON, 9, 14, { g: PALETTE.gold });
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(15, 14, 1, 1);
  ctx.fillRect(14, 19, 1, 1);

  return canvas;
};

// Dotted outline marking an empty pile, with an optional centered glyph.
const buildSlot = (label: "A" | "K" | "O" | ""): HTMLCanvasElement => {
  const [canvas, ctx] = createCanvas(CARD_W, CARD_H);
  ctx.fillStyle = PALETTE.slot;
  for (let x = 1; x < CARD_W - 1; x += 2) {
    ctx.fillRect(x, 0, 1, 1);
    ctx.fillRect(x, CARD_H - 1, 1, 1);
  }
  for (let y = 1; y < CARD_H - 1; y += 2) {
    ctx.fillRect(0, y, 1, 1);
    ctx.fillRect(CARD_W - 1, y, 1, 1);
  }
  if (label === "O") {
    drawBitmap(
      ctx,
      [".111.", "1...1", "1...1", "1.1.1", ".1111", "...1."],
      10,
      14,
      { "1": PALETTE.slot },
    );
  } else if (label) {
    drawText(ctx, label, 11, 15, PALETTE.slotDim);
  }
  return canvas;
};

export type SpriteSheet = Readonly<{
  face: (card: Card) => HTMLCanvasElement;
  back: HTMLCanvasElement;
  slots: Readonly<Record<"A" | "K" | "O" | "empty", HTMLCanvasElement>>;
}>;

export const createSpriteSheet = (): SpriteSheet => {
  const faces = new Map<string, HTMLCanvasElement>();
  return {
    face: (card) => {
      const key = `${card.rank}-${card.suit}`;
      let sprite = faces.get(key);
      if (!sprite) {
        sprite = buildFace(card);
        faces.set(key, sprite);
      }
      return sprite;
    },
    back: buildBack(),
    slots: {
      A: buildSlot("A"),
      K: buildSlot("K"),
      O: buildSlot("O"),
      empty: buildSlot(""),
    },
  };
};
