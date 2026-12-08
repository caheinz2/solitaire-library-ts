// Pure maths behind the alternative backgrounds: which scenes exist, how the
// choice cycles and persists, and the seeded or time-driven geometry each
// scene draws. Canvas code lives in background.ts.

import { mulberry32 } from "./rng";

export const SCENE_IDS = [
  "felt",
  "city",
  "clock",
  "campfire",
  "monkeys",
  "stars",
  "bigcards",
] as const;
export type SceneId = (typeof SCENE_IDS)[number];

export const SCENE_LABELS: Readonly<Record<SceneId, string>> = {
  felt: "FELT",
  city: "CITY NIGHT",
  clock: "TIME OF DAY",
  campfire: "CAMPFIRE",
  monkeys: "MONKEY BUSINESS",
  stars: "STARRY SKY",
  bigcards: "BIG CARDS",
};

// A scene can ask for the easy-to-read board (issue #57): big, high-contrast
// corner indexes, double-size text and the layout they need. Only BIG CARDS
// does; picking any other scene goes back to the normal board.
// Every scene states it, so a new one has to choose.
const SCENE_READABLE: Readonly<Record<SceneId, boolean>> = {
  felt: false,
  city: false,
  clock: false,
  campfire: false,
  monkeys: false,
  stars: false,
  bigcards: true,
};
export const sceneIsReadable = (scene: SceneId): boolean => SCENE_READABLE[scene];

export const DEFAULT_SCENE: SceneId = "felt";

export const nextScene = (current: SceneId): SceneId =>
  SCENE_IDS[(SCENE_IDS.indexOf(current) + 1) % SCENE_IDS.length] ?? DEFAULT_SCENE;

// Stored values come from localStorage, so anything unknown falls back.
export const parseScene = (raw: string | null): SceneId =>
  SCENE_IDS.find((id) => id === raw) ?? DEFAULT_SCENE;

// ---------------------------------------------------------------------------
// Colour helpers

export type Rgb = readonly [number, number, number];

export const hexToRgb = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

export const rgbToCss = ([r, g, b]: Rgb): string => `rgb(${r}, ${g}, ${b})`;

// ---------------------------------------------------------------------------
// Time of day

type SkyKey = { hour: number; top: string; horizon: string; stars: number };

// Kept muted, even at noon, so the cream cards stay the brightest thing on
// screen. Hours wrap, so the 24h key repeats midnight.
const SKY_KEYS: ReadonlyArray<SkyKey> = [
  { hour: 0, top: "#0b0b1a", horizon: "#1c1f3a", stars: 1 },
  { hour: 5, top: "#121230", horizon: "#3a2c4a", stars: 0.7 },
  { hour: 6.5, top: "#2c3a5e", horizon: "#b8705a", stars: 0.1 },
  { hour: 9, top: "#35577a", horizon: "#7a98a8", stars: 0 },
  { hour: 13, top: "#3a6488", horizon: "#86a6b0", stars: 0 },
  { hour: 17, top: "#33507a", horizon: "#a08870", stars: 0 },
  { hour: 19, top: "#2a2a52", horizon: "#b05a4a", stars: 0.2 },
  { hour: 20.5, top: "#14142e", horizon: "#3a2a48", stars: 0.8 },
  { hour: 24, top: "#0b0b1a", horizon: "#1c1f3a", stars: 1 },
];

export type Sky = Readonly<{
  top: Rgb;
  horizon: Rgb;
  // 0 (none) to 1 (full night sky).
  stars: number;
  // The sun by day, the moon by night: where it sits on its arc, 0..1 from
  // east to west, and how high it is, 0 (horizon) to 1 (zenith). Below the
  // horizon it isn't drawn.
  body: "sun" | "moon";
  arc: number;
  height: number;
}>;

export const hourOf = (date: Date): number => date.getHours() + date.getMinutes() / 60;

export const skyAt = (hour: number): Sky => {
  const h = ((hour % 24) + 24) % 24;
  const nextIndex = SKY_KEYS.findIndex((key) => key.hour > h);
  const prev = SKY_KEYS[nextIndex - 1];
  const next = SKY_KEYS[nextIndex];
  if (!prev || !next) {
    throw new Error("SKY_KEYS must start at hour 0 and end at hour 24");
  }
  const t = (h - prev.hour) / (next.hour - prev.hour);

  // Sun up 6:00-19:00, moon the rest of the time.
  const day = h >= 6 && h < 19;
  const arc = day ? (h - 6) / 13 : ((h - 19 + 24) % 24) / 11;
  return {
    top: mixRgb(hexToRgb(prev.top), hexToRgb(next.top), t),
    horizon: mixRgb(hexToRgb(prev.horizon), hexToRgb(next.horizon), t),
    stars: prev.stars + (next.stars - prev.stars) * t,
    body: day ? "sun" : "moon",
    arc,
    height: Math.sin(arc * Math.PI),
  };
};

// Horizontal position of something drifting right at `speed` px/ms, `span`
// px wide. It slides fully off the right edge before re-entering on the left.
export const driftX = (
  nowMs: number,
  speed: number,
  offset: number,
  width: number,
  span: number,
): number => {
  const lap = width + span;
  return ((((nowMs * speed + offset) % lap) + lap) % lap) - span;
};

// When a time-of-day background goes stale: the start of the next minute.
export const nextMinute = (nowMs: number): number => (Math.floor(nowMs / 60000) + 1) * 60000;

// ---------------------------------------------------------------------------
// Seeded geometry

export type Star = Readonly<{ x: number; y: number; brightness: 0 | 1 | 2; twinkle: number }>;

// Stars bunch less near the bottom, where the skyline or horizon sits.
export const starfield = (width: number, height: number, count: number, seed: number): Star[] => {
  const rng = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const roll = rng();
    return {
      x: Math.floor(rng() * width),
      y: Math.floor(rng() * rng() * height),
      brightness: roll > 0.92 ? 2 : roll > 0.6 ? 1 : 0,
      // Phase offset so stars do not twinkle in step.
      twinkle: rng() * Math.PI * 2,
    };
  });
};

export type Building = Readonly<{
  x: number;
  w: number;
  h: number;
  windows: ReadonlyArray<Readonly<{ x: number; y: number; lit: boolean }>>;
  antenna: boolean;
}>;

// A row of buildings covering [0, width) edge to edge. Window coordinates are
// relative to the building's top-left corner.
export const skyline = (
  width: number,
  minH: number,
  maxH: number,
  seed: number,
  litChance: number,
): Building[] => {
  const rng = mulberry32(seed);
  const buildings: Building[] = [];
  let x = -Math.floor(rng() * 6);
  while (x < width) {
    const w = 10 + Math.floor(rng() * 14);
    const h = minH + Math.floor(rng() * (maxH - minH));
    const windows: { x: number; y: number; lit: boolean }[] = [];
    for (let wy = 3; wy < h - 2; wy += 4) {
      for (let wx = 2; wx < w - 2; wx += 3) {
        windows.push({ x: wx, y: wy, lit: rng() < litChance });
      }
    }
    buildings.push({ x, w, h, windows, antenna: h > maxH * 0.8 && rng() < 0.5 });
    x += w + Math.floor(rng() * 2);
  }
  return buildings;
};

// ---------------------------------------------------------------------------
// Time-driven motion (stateless: position is a function of the clock)

// Integer hash to [0, 1): mulberry32's mixing step inlined, so overlays can
// call it every frame without allocating a generator.
export const hash01 = (n: number): number => {
  let t = (Math.imul(n | 0, 0x9e3779b1) + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Fixed per-ember traits, rolled once when the scene is built.
export type EmberTraits = Readonly<{
  index: number;
  originX: number;
  // Pixels risen over one life, and how long that life lasts.
  rise: number;
  periodMs: number;
  // Offset into the life, so embers don't all start together.
  phaseMs: number;
  // Total sideways drift over one life.
  drift: number;
  // y the embers rise from.
  baseY: number;
}>;

export const emberTraits = (count: number, width: number, baseY: number): EmberTraits[] =>
  Array.from({ length: count }, (_, index) => {
    const speed = 0.012 + hash01(index) * 0.02; // px per ms
    const rise = baseY * (0.35 + hash01(index + 500) * 0.45);
    const periodMs = rise / speed;
    return {
      index,
      // Born near the fire in the middle, more spread out further up.
      originX: width / 2 + (hash01(index + 1500) - 0.5) * width * 0.7,
      rise,
      periodMs,
      phaseMs: hash01(index + 1000) * periodMs,
      drift: (hash01(index + 2000) - 0.5) * 30,
      baseY,
    };
  });

export type Ember = Readonly<{ x: number; y: number; heat: number }>;

// Embers rise from the fire, drifting and cooling as they go; each loops on
// its own period. heat runs 1 (fresh) to 0 (burnt out).
export const emberAt = (traits: EmberTraits, nowMs: number): Ember => {
  const progress = ((nowMs + traits.phaseMs) % traits.periodMs) / traits.periodMs;
  const sway = Math.sin(nowMs / 600 + traits.index) * 3 * progress;
  return {
    x: traits.originX + sway + traits.drift * progress,
    y: traits.baseY - progress * traits.rise,
    heat: 1 - progress,
  };
};

export type Comet = Readonly<{
  x: number;
  y: number;
  // Unit direction of travel; the tail trails the opposite way.
  dx: number;
  dy: number;
  // 0..1 through the streak.
  progress: number;
}>;

export const COMET_PERIOD_MS = 7000;
export const COMET_FLIGHT_MS = 1400;

// At most one comet each period, crossing in a shallow diagonal; null
// between comets. They start in the middle band of the screen, the open sky
// below the card rows on a phone, where the tableau doesn't hide them.
export const cometAt = (nowMs: number, width: number, height: number): Comet | null => {
  const slot = Math.floor(nowMs / COMET_PERIOD_MS);
  const start = slot * COMET_PERIOD_MS + hash01(slot) * (COMET_PERIOD_MS - COMET_FLIGHT_MS);
  const progress = (nowMs - start) / COMET_FLIGHT_MS;
  if (progress < 0 || progress >= 1) return null;

  const leftToRight = hash01(slot + 300) < 0.5;
  const angle = 0.25 + hash01(slot + 600) * 0.35; // radians below horizontal
  const dx = Math.cos(angle) * (leftToRight ? 1 : -1);
  const dy = Math.sin(angle);
  const startX = width * (hash01(slot + 900) * 0.5 + (leftToRight ? 0 : 0.5));
  const startY = height * (0.3 + hash01(slot + 1200) * 0.3);
  const distance = width * 0.7;
  return {
    x: startX + dx * distance * progress,
    y: startY + dy * distance * progress,
    dx,
    dy,
    progress,
  };
};
