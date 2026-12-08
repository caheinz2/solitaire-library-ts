import { BAR_H } from "./layout";
import { PALETTE } from "./palette";
import {
  cometAt,
  driftX,
  emberAt,
  emberTraits,
  hash01,
  hexToRgb,
  hourOf,
  mixRgb,
  nextMinute,
  rgbToCss,
  skyAt,
  skyline,
  starfield,
} from "./scenes";
import type { Building, Rgb, SceneId } from "./scenes";
import {
  GORILLA_HEART,
  GORILLA_WINK,
  PRIMATES,
  clearing,
  glintAt,
  heartAt,
  pixelsOf,
  winking,
} from "./primates";
import type { PrimateId, Spot, Sprite } from "./primates";

// A background is a static layer, built once per screen size, plus an
// optional overlay drawn every frame for the few pixels that move. Keeping
// the overlay small keeps frames as cheap as plain felt.
export type Background = Readonly<{
  base: HTMLCanvasElement;
  overlay: ((ctx: CanvasRenderingContext2D, now: number) => void) | null;
  // Wall-clock ms after which the base is out of date (time of day), or null.
  expiresAt: number | null;
}>;

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Fills the canvas with ordered dither between adjacent tones. `level` maps a
// pixel to a position on the tone ramp (0 = first tone); fractions dither.
// Returns the pixels it wrote, for scenes that need to sample the sky.
const ditherField = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tones: ReadonlyArray<Rgb>,
  level: (x: number, y: number) => number,
): ImageData => {
  const image = ctx.createImageData(width, height);
  const top = tones.length - 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = Math.max(0, Math.min(top, level(x, y)));
      const threshold = ((BAYER_4[(y % 4) * 4 + (x % 4)] ?? 0) + 0.5) / 16;
      const index = Math.min(top, Math.floor(value) + (value % 1 > threshold ? 1 : 0));
      const [r, g, b] = tones[index] ?? [0, 0, 0];
      const offset = (y * width + x) * 4;
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return image;
};

// The CSS colour of one pixel of an ImageData.
const sampleCss = (image: ImageData, x: number, y: number): string => {
  const offset = (Math.round(y) * image.width + Math.round(x)) * 4;
  const { data } = image;
  return `rgb(${data[offset] ?? 0}, ${data[offset + 1] ?? 0}, ${data[offset + 2] ?? 0})`;
};

// Evenly spaced tones from `from` to `to`, for dithered gradients.
const ramp = (from: Rgb, to: Rgb, steps: number): Rgb[] =>
  Array.from({ length: steps }, (_, index) => mixRgb(from, to, index / (steps - 1)));

const pixel = (ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
};

const disc = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void => {
  ctx.fillStyle = color;
  for (let dy = -radius; dy <= radius; dy += 1) {
    const half = Math.floor(Math.sqrt(radius * radius - dy * dy) + 0.3);
    ctx.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1);
  }
};

// A radius-5 moon with an offset disc taken out of it. Only moon pixels are
// drawn, so the dithered sky and stars around it stay intact.
const crescent = (ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string): void => {
  ctx.fillStyle = color;
  for (let dy = -5; dy <= 5; dy += 1) {
    for (let dx = -5; dx <= 5; dx += 1) {
      const inMoon = dx * dx + dy * dy <= 27;
      const inBite = (dx - 2) ** 2 + (dy + 1) ** 2 <= 18;
      if (inMoon && !inBite) ctx.fillRect(Math.round(cx + dx), Math.round(cy + dy), 1, 1);
    }
  }
};

const newCanvas = (
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D | null] => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext("2d")];
};

// ---------------------------------------------------------------------------
// Felt: ordered-dither felt lit by a soft lamp from the upper left.

const buildFelt = (width: number, height: number): Background => {
  const [base, ctx] = newCanvas(width, height);
  if (ctx) {
    const tones = [PALETTE.void, PALETTE.feltDark, PALETTE.felt, PALETTE.feltLight].map(hexToRgb);
    const lampX = width * 0.18;
    const lampY = -height * 0.1;
    const reach = Math.hypot(width, height) * 0.95;
    ditherField(ctx, width, height, tones, (x, y) => {
      const distance = Math.hypot(x - lampX, (y - lampY) * 1.1) / reach;
      return Math.max(0, 1 - distance) * (tones.length - 1.05) + 0.6;
    });
  }
  return { base, overlay: null, expiresAt: null };
};

// ---------------------------------------------------------------------------
// City at night: a two-layer skyline under a hazy, light-polluted sky.

const CITY_SKY = ["#0e0c1c", "#16142a", "#201a36", "#2c2244", "#3a2a4e"].map(hexToRgb);
const WINDOW_WARM = "#e8b860";
const WINDOW_DIM = "#6a5640";
const NEAR_BODY = "#110e1a";

const drawBuildings = (
  ctx: CanvasRenderingContext2D,
  buildings: ReadonlyArray<Building>,
  groundY: number,
  body: string,
  lit: string,
): void => {
  for (const building of buildings) {
    const top = groundY - building.h;
    ctx.fillStyle = body;
    ctx.fillRect(building.x, top, building.w, building.h);
    if (building.antenna) {
      ctx.fillRect(building.x + Math.floor(building.w / 2), top - 5, 1, 5);
    }
    for (const window of building.windows) {
      if (window.lit) pixel(ctx, building.x + window.x, top + window.y, lit);
    }
  }
};

const buildCity = (width: number, height: number): Background => {
  const [base, ctx] = newCanvas(width, height);
  const far = skyline(width, Math.round(height * 0.2), Math.round(height * 0.4), 21, 0.1);
  const near = skyline(width, Math.round(height * 0.08), Math.round(height * 0.26), 42, 0.28);
  if (ctx) {
    ditherField(ctx, width, height, CITY_SKY, (_, y) => (y / height) ** 1.4 * 4.6);
    for (const star of starfield(width, height * 0.5, 28, 7)) {
      pixel(ctx, star.x, star.y, star.brightness > 0 ? "#6c6888" : "#3a3656");
    }
    const moonX = width * 0.8;
    // Low enough to clear the foundation row, so the cards don't hide it.
    const moonY = height * 0.45;
    disc(ctx, moonX, moonY, 7, "#e6d9bf");
    disc(ctx, moonX + 2, moonY - 2, 2, "#cfc2a6");
    disc(ctx, moonX - 3, moonY + 3, 1, "#cfc2a6");
    drawBuildings(ctx, far, height, "#231d36", WINDOW_DIM);
    drawBuildings(ctx, near, height, NEAR_BODY, WINDOW_WARM);
  }

  // A handful of near windows switch on and off now and then, and antenna
  // beacons blink, so the city feels lived in.
  const flickers = near.flatMap((building, b) =>
    building.windows
      .filter((_, w) => hash01(b * 97 + w) < 0.04)
      .map((window, slot) => ({
        x: building.x + window.x,
        y: height - building.h + window.y,
        seed: b * 31 + slot,
      })),
  );
  const beacons = [...near, ...far]
    .filter((building) => building.antenna)
    .map((building) => ({
      x: building.x + Math.floor(building.w / 2),
      y: height - building.h - 6,
    }));

  const overlay = (target: CanvasRenderingContext2D, now: number): void => {
    for (const flicker of flickers) {
      // Each window rerolls on its own 2.5s beat, offset so they don't all
      // change on the same frame.
      const beat = Math.floor(now / 2500 + flicker.seed * 0.37);
      const on = hash01(flicker.seed * 13 + beat) < 0.5;
      pixel(target, flicker.x, flicker.y, on ? WINDOW_WARM : NEAR_BODY);
    }
    if (Math.floor(now / 900) % 2 === 0) {
      for (const beacon of beacons) pixel(target, beacon.x, beacon.y, "#d0404a");
    }
  };
  return { base, overlay, expiresAt: null };
};

// ---------------------------------------------------------------------------
// Time of day: the sky, sun or moon and stars follow the local clock.

// Puffy cloud: two bumps on top, a fuller middle and a flat base, with a
// shaded underside.
const cloud = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  light: string,
  shade: string,
): void => {
  const left = Math.round(x);
  const span = (from: number, to: number, row: number, rows: number): void =>
    ctx.fillRect(left + Math.round(w * from), y + row, Math.round(w * (to - from)), rows);
  ctx.fillStyle = light;
  span(0.22, 0.42, 0, 1);
  span(0.5, 0.74, 1, 1);
  span(0.16, 0.48, 1, 1);
  span(0.1, 0.86, 2, 2);
  span(0, 1, 4, 3);
  ctx.fillStyle = shade;
  span(0.06, 0.94, 7, 1);
};

const CLOUDS = [
  { y: 0.3, w: 34, speed: 0.0016, offset: 0 },
  { y: 0.45, w: 24, speed: 0.0011, offset: 140 },
  { y: 0.62, w: 42, speed: 0.0021, offset: 70 },
] as const;

const buildClock = (width: number, height: number, nowMs: number): Background => {
  const [base, ctx] = newCanvas(width, height);
  const sky = skyAt(hourOf(new Date(nowMs)));
  const horizonY = Math.round(height * 0.82);
  // Each star has its own fade-in point, so dusk fills the sky gradually.
  const stars = starfield(width, horizonY * 0.9, 90, 11)
    .filter((star) => hash01(star.x * 1000 + star.y) < sky.stars)
    .map((star) => {
      const tint = star.brightness === 2 ? 0.85 : star.brightness === 1 ? 0.55 : 0.3;
      return { ...star, color: rgbToCss(mixRgb(sky.top, [230, 230, 245], tint * sky.stars)) };
    });
  // Where the sun or moon sits; null while it's below the horizon. The arc
  // tops out below the card rows, so midday doesn't hide the sun behind the
  // foundations.
  const body =
    sky.height > 0
      ? {
          x: width * (0.1 + sky.arc * 0.8),
          y: horizonY - sky.height * (horizonY - height * 0.32),
        }
      : null;
  // Twinkling dips a star to the exact dithered sky pixel behind it. Stars
  // covered by the sun or moon don't twinkle, or they'd punch holes in it.
  let twinklers: { x: number; y: number; twinkle: number; dip: string }[] = [];
  if (ctx) {
    const tones = ramp(sky.top, sky.horizon, 6);
    const skyPixels = ditherField(ctx, width, height, tones, (_, y) => (y / horizonY) * 5);
    twinklers = stars
      .filter((star) => star.brightness > 0)
      .filter((star) => !body || Math.hypot(star.x - body.x, star.y - body.y) > 11)
      .map((star) => ({
        x: star.x,
        y: star.y,
        twinkle: star.twinkle,
        dip: sampleCss(skyPixels, star.x, star.y),
      }));
    for (const star of stars) pixel(ctx, star.x, star.y, star.color);

    if (body) {
      const { x, y } = body;
      if (sky.body === "sun") {
        disc(ctx, x, y, 9, rgbToCss(mixRgb(sky.horizon, [240, 200, 112], 0.35)));
        disc(ctx, x, y, 6, "#f0c870");
      } else {
        crescent(ctx, x, y, "#e6d9bf");
      }
    }

    // Two ranges of rolling hills, shaded from the sky so they suit the hour.
    const hills: ReadonlyArray<readonly [number, number, number, number]> = [
      [horizonY - 6, 0.045, 5, 0.55],
      [horizonY + 4, 0.07, 4, 0.8],
    ];
    for (const [baseY, frequency, amplitude, darkness] of hills) {
      ctx.fillStyle = rgbToCss(mixRgb(sky.horizon, [10, 8, 16], darkness));
      for (let x = 0; x < width; x += 1) {
        const ridge = Math.round(
          baseY + Math.sin(x * frequency + baseY) * amplitude + Math.sin(x * frequency * 2.7) * 2,
        );
        ctx.fillRect(x, ridge, 1, height - ridge);
      }
    }
  }

  // The motion follows the hour: clouds drift across the day sky (tinted by
  // the horizon, so they glow at dusk), and the brighter stars twinkle at night.
  const daylight = 1 - sky.stars;
  const cloudLight = rgbToCss(mixRgb(sky.horizon, [240, 234, 226], 0.35 * daylight + 0.1));
  const cloudShade = rgbToCss(mixRgb(sky.horizon, sky.top, 0.35));
  const overlay = (target: CanvasRenderingContext2D, now: number): void => {
    // Twinkles first, so a cloud drifting over a star hides it at dusk.
    for (const star of twinklers) {
      if (Math.sin(now / 500 + star.twinkle) < -0.75) pixel(target, star.x, star.y, star.dip);
    }
    if (daylight > 0.3) {
      for (const drift of CLOUDS) {
        const x = driftX(now, drift.speed, drift.offset, width, drift.w);
        cloud(target, x, Math.round(horizonY * drift.y), drift.w, cloudLight, cloudShade);
      }
    }
  };
  return { base, overlay, expiresAt: nextMinute(nowMs) };
};

// ---------------------------------------------------------------------------
// Campfire: warm light rising from a fire at the bottom, with drifting embers.

const CAMPFIRE_TONES = ["#0c0910", "#170e15", "#26121a", "#3a1b1e", "#552820", "#743a22"].map(
  hexToRgb,
);
const EMBER_COUNT = 46;
const PINE = "#08060b";

type Campfire = Background & Readonly<{ ctx: CanvasRenderingContext2D | null }>;

// The campfire clearing, shared by the campfire and monkey business scenes.
// Returns the drawing context too, so a scene can add to the base.
const campfireLayers = (width: number, height: number, fireX: number, fireY: number): Campfire => {
  const [base, ctx] = newCanvas(width, height);
  const embers = emberTraits(EMBER_COUNT, width, fireY);
  if (ctx) {
    const reach = height * 0.95;
    ditherField(ctx, width, height, CAMPFIRE_TONES, (x, y) => {
      const distance = Math.hypot((x - fireX) * 0.8, y - fireY) / reach;
      return Math.max(0, 1 - distance) ** 1.6 * (CAMPFIRE_TONES.length - 0.6);
    });

    // Pines framing the clearing: [centre x, height].
    ctx.fillStyle = PINE;
    const pines: ReadonlyArray<readonly [number, number]> = [
      [6, 60],
      [22, 40],
      [width - 8, 66],
      [width - 26, 44],
    ];
    for (const [cx, size] of pines) {
      const tip = height - size - 10;
      for (let y = tip; y < height; y += 1) {
        // Widen as it goes down, with a notch every 9px for layered boughs.
        const half = Math.min(size / 4, Math.floor((y - tip) / 3) + ((y - tip) % 9 < 3 ? 0 : 1));
        ctx.fillRect(cx - half, y, half * 2 + 1, 1);
      }
    }

    // Crossed logs under the flames.
    ctx.fillStyle = "#3a2418";
    ctx.fillRect(fireX - 9, fireY, 18, 2);
    ctx.fillStyle = "#24160f";
    ctx.fillRect(fireX - 7, fireY + 1, 14, 1);
  }

  const overlay = (target: CanvasRenderingContext2D, now: number): void => {
    // Flame: each column's height wobbles on two out-of-step waves.
    for (let dx = -6; dx <= 6; dx += 1) {
      const falloff = 1 - Math.abs(dx) / 7;
      const wobble = Math.sin(now / 90 + dx * 1.7) * 3 + Math.sin(now / 37 + dx) * 1.5;
      const tall = Math.max(1, Math.round(falloff * (9 + wobble)));
      for (let dy = 0; dy < tall; dy += 1) {
        const t = dy / tall;
        const color = t < 0.35 && Math.abs(dx) < 3 ? "#f8e090" : t < 0.7 ? "#e88830" : "#b83a24";
        pixel(target, fireX + dx, fireY - 1 - dy, color);
      }
    }
    for (const traits of embers) {
      const ember = emberAt(traits, now);
      if (ember.heat < 0.08) continue;
      const color = ember.heat > 0.66 ? "#f8d878" : ember.heat > 0.33 ? "#e88830" : "#8a3020";
      pixel(target, ember.x, ember.y, color);
    }
  };
  return { base, ctx, overlay, expiresAt: null };
};

const buildCampfire = (width: number, height: number): Background => {
  // Just above the bottom bar, so the bar doesn't hide the flames.
  const { base, overlay, expiresAt } = campfireLayers(
    width,
    height,
    Math.round(width / 2),
    height - BAR_H - 2,
  );
  return { base, overlay, expiresAt };
};

// ---------------------------------------------------------------------------
// Monkey business: the campfire clearing, with primates striking glamour
// poses around the fire. They're part of the background, so the cards and
// the bar always draw over them.

const FIRELIGHT: Rgb = [240, 150, 70];
const GLINT = "#fbf6ea";
const HEART = ["#e87898", "#b8507a", "#6a2a44"] as const;

// Draws a sprite with a warm rim on the edges that face the fire.
const drawSprite = (
  ctx: CanvasRenderingContext2D,
  sprite: Sprite,
  left: number,
  top: number,
  fireX: number,
): void => {
  const toward = left + sprite.width / 2 < fireX ? 1 : -1;
  sprite.rows.forEach((row, y) => {
    [...row].forEach((char, x) => {
      const color = sprite.palette[char];
      if (char === "." || !color) return;
      const neighbour = row[x + toward] ?? ".";
      const rim = char !== "o" && (neighbour === "o" || neighbour === ".");
      pixel(
        ctx,
        left + x,
        top + y,
        rim ? rgbToCss(mixRgb(hexToRgb(color), FIRELIGHT, 0.4)) : color,
      );
    });
  });
};

const heartShape = (ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(x - 2, y, 2, 1);
  ctx.fillRect(x + 1, y, 2, 1);
  ctx.fillRect(x - 2, y + 1, 5, 1);
  ctx.fillRect(x - 1, y + 2, 3, 1);
  ctx.fillRect(x, y + 3, 1, 1);
};

const buildMonkeys = (width: number, height: number): Background => {
  const scene = clearing(width, height);
  const { fireX, fireY } = scene;
  const fire = campfireLayers(width, height, fireX, fireY);
  const { ctx } = fire;
  const at = (id: PrimateId): Spot => {
    const spot = scene.spots.find((candidate) => candidate.id === id);
    if (!spot) throw new Error(`clearing() has no spot for the ${id}`);
    return spot;
  };
  if (ctx) {
    // The bough the monkey hangs from, reaching out from the tall left pine.
    ctx.fillStyle = PINE;
    ctx.fillRect(0, scene.branchY, scene.branchEnd, 2);
    ctx.fillRect(scene.branchEnd - 6, scene.branchY - 1, 4, 1);
    ctx.fillRect(scene.branchEnd, scene.branchY + 1, 2, 1);
    for (const spot of scene.spots) drawSprite(ctx, PRIMATES[spot.id], spot.x, spot.y, fireX);
  }

  // Lenses for the glints, in screen space, with their diagonal range.
  const shades = (["chimp", "orangutan"] as const).map((id, index) => {
    const spot = at(id);
    const lenses = pixelsOf(PRIMATES[id], "g").map(([x, y]) => [spot.x + x, spot.y + y] as const);
    const diagonals = lenses.map(([x, y]) => x - y);
    return {
      lenses,
      from: Math.min(...diagonals),
      to: Math.max(...diagonals),
      offsetMs: index * 1700,
    };
  });
  // The gorilla's sultry left eye closes into a lash line.
  const gorilla = at("gorilla");
  const gorillaSkin = PRIMATES.gorilla.palette.s ?? PINE;
  const gorillaLash = PRIMATES.gorilla.palette.o ?? PINE;
  const heartFrom = { x: gorilla.x + GORILLA_HEART.x, y: gorilla.y + GORILLA_HEART.y };

  const overlay = (target: CanvasRenderingContext2D, now: number): void => {
    fire.overlay?.(target, now);
    if (winking(now)) {
      for (let dx = 0; dx < GORILLA_WINK.w; dx += 1) {
        const x = gorilla.x + GORILLA_WINK.x + dx;
        pixel(target, x, gorilla.y + GORILLA_WINK.y, gorillaSkin);
        pixel(target, x, gorilla.y + GORILLA_WINK.y + 1, gorillaLash);
      }
    }
    for (const pair of shades) {
      const diagonal = glintAt(now, pair.offsetMs, pair.from, pair.to);
      if (diagonal === null) continue;
      for (const [x, y] of pair.lenses) {
        if (x - y === diagonal) pixel(target, x, y, GLINT);
      }
    }
    const heart = heartAt(now, heartFrom.x, heartFrom.y);
    if (heart) {
      heartShape(
        target,
        heart.x,
        heart.y,
        HEART[Math.min(2, Math.floor(heart.fade * 3))] ?? HEART[2],
      );
    }
  };
  return { base: fire.base, overlay, expiresAt: null };
};

// ---------------------------------------------------------------------------
// Starry sky: a deep field with a faint Milky Way band, twinkles and comets.

const NIGHT_TONES = ["#05050d", "#090a18", "#0e1124", "#141932", "#1c2240"].map(hexToRgb);
const STAR_COLORS = ["#2e3452", "#6a7098", "#d8dcf0"] as const;
const COMET_TAIL = 26;
// Icy white to deep blue, so comets read as cold streaks, never as embers.
const COMET_COLORS = ["#ffffff", "#d6ecff", "#9cc4ec", "#5f86c0", "#34508a"] as const;

const buildStars = (width: number, height: number): Background => {
  const [base, ctx] = newCanvas(width, height);
  const stars = starfield(width, height, 170, 99);
  const bright = stars.filter((star) => star.brightness === 2);
  if (ctx) {
    // The band runs corner to corner; distance from that line lifts the tone.
    const slope = height / width;
    const norm = Math.hypot(1, slope);
    ditherField(ctx, width, height, NIGHT_TONES, (x, y) => {
      const band = Math.abs(y - (height - x * slope)) / norm / (width * 0.3);
      return 0.4 + Math.max(0, 1 - band) * 2.6 + (y / height) * 0.6;
    });
    for (const star of stars) {
      if (star.brightness < 2) pixel(ctx, star.x, star.y, STAR_COLORS[star.brightness]);
    }
  }

  const overlay = (target: CanvasRenderingContext2D, now: number): void => {
    for (const star of bright) {
      const glow = Math.sin(now / 700 + star.twinkle);
      pixel(target, star.x, star.y, glow > -0.6 ? STAR_COLORS[2] : STAR_COLORS[1]);
      if (glow > 0.85) {
        // Brief four-point sparkle at the peak of the twinkle.
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          pixel(target, star.x + dx, star.y + dy, STAR_COLORS[1]);
        }
      }
    }
    const comet = cometAt(now, width, height);
    if (comet) {
      // Fade in and out at the ends of the streak.
      const strength = Math.min(1, comet.progress * 6, (1 - comet.progress) * 4);
      const tail = Math.round(COMET_TAIL * strength);
      // Dim the head too while the comet fades in and out.
      const brightest = Math.round((1 - strength) * 2);
      for (let step = tail; step >= 0; step -= 1) {
        const shade = Math.min(
          COMET_COLORS.length - 1,
          Math.max(brightest, Math.floor((step / Math.max(1, tail)) * COMET_COLORS.length)),
        );
        const x = comet.x - comet.dx * step;
        const y = comet.y - comet.dy * step;
        pixel(target, x, y, COMET_COLORS[shade] ?? STAR_COLORS[1]);
        // A wider coma near the head: one pixel either side, across the path.
        if (step > 0 && step < 5) {
          pixel(target, x - comet.dy, y + comet.dx, COMET_COLORS[2]);
          pixel(target, x + comet.dy, y - comet.dx, COMET_COLORS[2]);
        }
      }
    }
  };
  return { base, overlay, expiresAt: null };
};

// ---------------------------------------------------------------------------
// Big cards (issue #57): one flat, dark colour, so nothing competes with the
// cards. The cards' faces are the brightest thing on screen by far.

const buildPlain = (width: number, height: number): Background => {
  const [base, ctx] = newCanvas(width, height);
  if (ctx) {
    ctx.fillStyle = PALETTE.feltDark;
    ctx.fillRect(0, 0, width, height);
  }
  return { base, overlay: null, expiresAt: null };
};

export const buildBackground = (
  scene: SceneId,
  width: number,
  height: number,
  nowMs: number = Date.now(),
): Background => {
  switch (scene) {
    case "felt":
      return buildFelt(width, height);
    case "city":
      return buildCity(width, height);
    case "clock":
      return buildClock(width, height, nowMs);
    case "campfire":
      return buildCampfire(width, height);
    case "monkeys":
      return buildMonkeys(width, height);
    case "stars":
      return buildStars(width, height);
    case "bigcards":
      return buildPlain(width, height);
  }
};
