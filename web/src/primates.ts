// Pure data and maths for the "monkey business" background: the primate
// sprites, where they stand, and their little bits of motion. Canvas code
// lives in background.ts.

import { BAR_H } from "./layout";
import type { Rect } from "./layout";
import { hash01 } from "./scenes";

// One character per pixel, "." for transparent. Letters are looked up in the
// primate's palette, so the same art conventions hold across species:
//   o outline   f/d/l fur, its shade and its light   s/z skin and its shade
//   w eye white   e pupil   g sunglasses   m lipstick   p/y flower
type SpriteArt = ReadonlyArray<string>;

export type PrimateId = "gorilla" | "chimp" | "orangutan" | "monkey";

export type Sprite = Readonly<{
  width: number;
  height: number;
  // Row-major characters, already padded to a rectangle.
  rows: ReadonlyArray<string>;
  palette: Readonly<Record<string, string>>;
}>;

// Rows may be ragged in the source; they're padded with transparency so the
// art stays easy to edit by hand.
export const parseSprite = (
  art: SpriteArt,
  palette: Readonly<Record<string, string>>,
): Sprite => {
  const width = Math.max(...art.map((row) => row.length));
  return { width, height: art.length, rows: art.map((row) => row.padEnd(width, ".")), palette };
};

const OUTLINE = "#0a0710";
const SHARED = {
  o: OUTLINE,
  w: "#efe4cc",
  e: "#14111a",
  g: "#121018",
  m: "#d0405a",
  p: "#e87898",
  y: "#f0d070",
} as const;

// Lounging on its side, chin propped on one hand, a flower behind its ear.
const GORILLA_ART: SpriteArt = [
  ".....oooooo",
  "....offffffo",
  "...offffffffo.pp",
  "..offffffffffopyp",
  "..ofdddddddddfopp",
  "..odsowesowesdo",
  "..ofsssszssssfo",
  "..ofsszsssszsfo",
  "...ofssmmmmsfo",
  "..osofzsmmszfoooooo....oooo",
  ".osssoofffffoflllllooooffffoo",
  ".oszso.offofllllllllfffffffffo",
  ".ofzfo.offlllllllllffsssfddddfo",
  ".offfo.offlllllllllfosssodddddfo",
  ".offfoofffffffffffffooooodddddfo",
  "..ooooooooooooooooooooooooooooo",
];

// Hand on hip, other hand behind the head, shades on.
const CHIMP_ART: SpriteArt = [
  "......oooo",
  "..oo.offffo",
  ".osso.offffo",
  ".offofofffffo",
  ".offoofssssffo",
  "..offofggggggo",
  "..oofgggggggfo",
  "...ofsssszssfo",
  "....ofszzzsfo",
  ".....osmmmso",
  "....oofosofo",
  "...offffffffo",
  "..offffssffffo",
  "..offoossffofo",
  "..offo.ossfoofo",
  "...ofo.osffoffo",
  "....oo.offfofoo",
  ".......offffo",
  ".......offfffo",
  "......offo.offo",
  "......offo..ofo",
  ".....offo...ofo",
  ".....ofo....ofo",
  "....oddo...oddo",
  "....oooo...oooo",
];

// Sitting pretty: one arm behind the head, shades on, knee up.
const ORANGUTAN_ART: SpriteArt = [
  ".oo...oooooo",
  "osso.offffffo",
  "oflfoffllllffo",
  "oflfoflggggllfo",
  ".olfofgggggglfo",
  ".olfozsssssszfo",
  "..ofozsszzsszfo",
  "..offozsmmszofo",
  "..offfozzzzofffo",
  "..offlffoofflfffo",
  "...oflllfffflllffo",
  "...ofllllllllllfffo",
  "...offllllllllfoffo",
  "..offffffffffffozzo",
  ".ozzffffffffffffoo",
  ".ozzzffooooffffffo",
  "..oooo....oooooooo",
];

// Hanging from a branch by one hand, the other on its hip, with a wink.
const MONKEY_ART: SpriteArt = [
  ".oo",
  "osso",
  ".ofo.oooo",
  "..ofoffffo",
  "..offfssffo",
  "..offsoszsfo",
  "...ofsssszo",
  "...oofsmmso",
  "...offoooo",
  "..offffffo",
  "..ofsffofo",
  "..ofssfoso",
  "...offffo",
  "...offfo",
  "...ofofoo",
  "..ofofofo..oo",
  "..ofoofo..ofo",
  "..ofo.ofoofo",
  ".odo...odoo",
  ".ooo...ooo",
];

export const PRIMATES: Readonly<Record<PrimateId, Sprite>> = {
  gorilla: parseSprite(GORILLA_ART, {
    ...SHARED,
    f: "#3a3442",
    d: "#26212e",
    l: "#6a6276",
    s: "#7a6a74",
    z: "#5a4c58",
  }),
  chimp: parseSprite(CHIMP_ART, {
    ...SHARED,
    f: "#8a5a3a",
    d: "#6a4028",
    s: "#d8a878",
    z: "#b88a60",
  }),
  orangutan: parseSprite(ORANGUTAN_ART, {
    ...SHARED,
    f: "#c8682a",
    d: "#94461e",
    l: "#e8904a",
    s: "#d8a878",
    z: "#b88a60",
  }),
  monkey: parseSprite(MONKEY_ART, {
    ...SHARED,
    f: "#9a6a42",
    d: "#6a4028",
    s: "#e0b488",
    z: "#b88a60",
  }),
};

// The gorilla's left eye ("owe" on row 5), which closes for the wink, and
// where its hearts float up from (beside the flower), relative to the sprite.
export const GORILLA_WINK = { x: 5, y: 5, w: 3 } as const;
export const GORILLA_HEART = { x: 15, y: -1 } as const;

export const PRIMATE_IDS = Object.keys(PRIMATES) as ReadonlyArray<PrimateId>;

export type Spot = Readonly<{ id: PrimateId; x: number; y: number }>;

export type Clearing = Readonly<{
  // Centre of the flames' base.
  fireX: number;
  fireY: number;
  // The top row of the bottom bar; everyone stands on the row just above.
  groundY: number;
  // The bough the monkey hangs from: from the left edge out to branchEnd.
  branchY: number;
  branchEnd: number;
  spots: ReadonlyArray<Spot>;
}>;

// Where the fire and every primate go on a screen `width` x `height`. All of
// it is anchored to the bottom bar, so it looks the same on short and tall
// screens and the bar never covers anyone.
export const clearing = (width: number, height: number): Clearing => {
  const groundY = height - BAR_H;
  const fireX = Math.round(width / 2);
  const fireY = groundY - 2;
  const stand = (id: PrimateId, x: number): Spot => ({
    id,
    x: Math.round(x),
    y: groundY - PRIMATES[id].height,
  });
  const branchY = groundY - 52;
  return {
    fireX,
    fireY,
    groundY,
    branchY,
    branchEnd: Math.round(width * 0.2),
    spots: [
      // The monkey's raised hand (row 1) grips the bough.
      { id: "monkey", x: Math.round(width * 0.12), y: branchY - 1 },
      stand("gorilla", fireX - 22 - PRIMATES.gorilla.width),
      stand("chimp", fireX + 18),
      stand("orangutan", fireX + 42),
    ],
  };
};

export const spotRect = (spot: Spot): Rect => {
  const sprite = PRIMATES[spot.id];
  return { x: spot.x, y: spot.y, w: sprite.width, h: sprite.height };
};

// Every pixel of a sprite drawn with a given character, e.g. the lenses.
export const pixelsOf = (sprite: Sprite, char: string): Array<readonly [number, number]> =>
  sprite.rows.flatMap((row, y) =>
    [...row].flatMap((c, x) => (c === char ? [[x, y] as const] : [])),
  );

// ---------------------------------------------------------------------------
// Motion (stateless: a function of the clock)

export const WINK_PERIOD_MS = 4200;
export const WINK_MS = 260;

// The gorilla winks once a period, at a moment that varies period to period.
export const winking = (nowMs: number): boolean => {
  const slot = Math.floor(nowMs / WINK_PERIOD_MS);
  const start = hash01(slot + 77) * (WINK_PERIOD_MS - WINK_MS);
  const into = nowMs - slot * WINK_PERIOD_MS - start;
  return into >= 0 && into < WINK_MS;
};

export const GLINT_PERIOD_MS = 3600;
export const GLINT_MS = 500;

// A glint sweeps diagonally across a pair of shades: returns the diagonal
// (x - y) it's on, or null between glints. `offsetMs` keeps two pairs of
// shades from flashing together. Diagonals run from `from` to `to`.
export const glintAt = (
  nowMs: number,
  offsetMs: number,
  from: number,
  to: number,
): number | null => {
  const into = (((nowMs + offsetMs) % GLINT_PERIOD_MS) + GLINT_PERIOD_MS) % GLINT_PERIOD_MS;
  if (into >= GLINT_MS) return null;
  return Math.round(from + ((to - from) * into) / GLINT_MS);
};

export const HEART_PERIOD_MS = 5000;
export const HEART_FLIGHT_MS = 2400;

export type Heart = Readonly<{ x: number; y: number; fade: number }>;

// Now and then a little heart floats up from (x, y) and fades: null between
// hearts. fade runs 0 (fresh) to 1 (gone).
export const heartAt = (nowMs: number, x: number, y: number): Heart | null => {
  const slot = Math.floor(nowMs / HEART_PERIOD_MS);
  const start = hash01(slot + 404) * (HEART_PERIOD_MS - HEART_FLIGHT_MS);
  const progress = (nowMs - slot * HEART_PERIOD_MS - start) / HEART_FLIGHT_MS;
  if (progress < 0 || progress >= 1) return null;
  return {
    x: x + Math.round(Math.sin(progress * Math.PI * 3) * 2),
    y: y - Math.round(progress * 18),
    fade: progress,
  };
};
