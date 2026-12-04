import { BAR_H, SCREEN_H, MAX_SCREEN_H, SCREEN_W } from "../src/layout";
import {
  GLINT_MS,
  GORILLA_HEART,
  GORILLA_WINK,
  GLINT_PERIOD_MS,
  HEART_FLIGHT_MS,
  HEART_PERIOD_MS,
  PRIMATES,
  PRIMATE_IDS,
  WINK_MS,
  WINK_PERIOD_MS,
  clearing,
  glintAt,
  heartAt,
  parseSprite,
  pixelsOf,
  spotRect,
  winking,
} from "../src/primates";
import type { Rect } from "../src/layout";

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("primate sprites", () => {
  it("pads ragged rows into a rectangle of transparency", () => {
    const sprite = parseSprite(["o", "ooo", ".o"], { o: "#000000" });
    expect(sprite.width).toBe(3);
    expect(sprite.height).toBe(3);
    expect(sprite.rows).toEqual(["o..", "ooo", ".o."]);
  });

  it("uses only colours from each primate's palette", () => {
    for (const id of PRIMATE_IDS) {
      const sprite = PRIMATES[id];
      for (const row of sprite.rows) {
        expect(row).toHaveLength(sprite.width);
        for (const char of row) {
          if (char !== ".") expect(sprite.palette[char]).toMatch(/^#[0-9a-f]{6}$/);
        }
      }
    }
  });

  it("gives the glinting primates sunglasses and the gorilla its eye", () => {
    expect(pixelsOf(PRIMATES.chimp, "g").length).toBeGreaterThan(0);
    expect(pixelsOf(PRIMATES.orangutan, "g").length).toBeGreaterThan(0);
    // The wink redraws the gorilla's open left eye, and closes it onto skin.
    const { x, y, w } = GORILLA_WINK;
    expect(PRIMATES.gorilla.rows[y]?.slice(x, x + w)).toBe("owe");
    expect(PRIMATES.gorilla.rows[y + 1]?.slice(x, x + w)).toMatch(/^[sz]+$/);
    // Hearts start just beside the flower.
    expect(PRIMATES.gorilla.rows[GORILLA_HEART.y + 3]?.[GORILLA_HEART.x]).toBe("p");
  });
});

describe("clearing", () => {
  const heights = [SCREEN_H, 320, 400, MAX_SCREEN_H];

  it("keeps every primate on screen and above the bottom bar", () => {
    for (const height of heights) {
      for (const spot of clearing(SCREEN_W, height).spots) {
        const rect = spotRect(spot);
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.w).toBeLessThanOrEqual(SCREEN_W);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.y + rect.h).toBeLessThanOrEqual(height - BAR_H);
      }
    }
  });

  it("stands the ground-dwellers on the bar and hangs the monkey from the bough", () => {
    const scene = clearing(SCREEN_W, SCREEN_H);
    for (const spot of scene.spots) {
      const rect = spotRect(spot);
      if (spot.id === "monkey") {
        // Its raised hand (row 1) is on the bough, and its tip inside it.
        expect(rect.y + 1).toBe(scene.branchY);
        expect(rect.x + 2).toBeLessThan(scene.branchEnd);
      } else {
        expect(rect.y + rect.h).toBe(scene.groundY);
      }
    }
  });

  it("keeps the primates clear of the fire and of each other", () => {
    for (const height of heights) {
      const scene = clearing(SCREEN_W, height);
      // The flames are at most 13 wide and about 13 tall; the logs are 18 wide.
      const fire: Rect = { x: scene.fireX - 10, y: scene.fireY - 14, w: 21, h: 17 };
      const rects = scene.spots.map(spotRect);
      rects.forEach((rect, index) => {
        expect(overlaps(rect, fire)).toBe(false);
        for (const other of rects.slice(index + 1)) expect(overlaps(rect, other)).toBe(false);
      });
    }
  });

  it("anchors to the bottom bar, so taller screens just shift it down", () => {
    const short = clearing(SCREEN_W, SCREEN_H);
    const tall = clearing(SCREEN_W, MAX_SCREEN_H);
    const shift = MAX_SCREEN_H - SCREEN_H;
    expect(tall.fireY - short.fireY).toBe(shift);
    tall.spots.forEach((spot, index) => {
      expect(spot.x).toBe(short.spots[index]?.x);
      expect(spot.y - (short.spots[index]?.y ?? 0)).toBe(shift);
    });
  });
});

// Fraction of the time `active` is true over ten periods, sampled every 10ms.
const dutyCycle = (periodMs: number, active: (ms: number) => boolean): number => {
  let on = 0;
  let samples = 0;
  for (let ms = 0; ms < periodMs * 10; ms += 10, samples += 1) if (active(ms)) on += 1;
  return on / samples;
};

describe("primate motion", () => {
  it("winks briefly once a period", () => {
    expect(dutyCycle(WINK_PERIOD_MS, winking)).toBeCloseTo(WINK_MS / WINK_PERIOD_MS, 2);
  });

  it("sweeps a glint across the lenses from one side to the other", () => {
    expect(glintAt(0, 0, 2, 9)).toBe(2);
    expect(glintAt(GLINT_MS - 1, 0, 2, 9)).toBe(9);
    expect(glintAt(GLINT_MS, 0, 2, 9)).toBeNull();
    expect(glintAt(GLINT_PERIOD_MS + 10, 0, 2, 9)).toBe(glintAt(10, 0, 2, 9));
    // An offset shifts the flash to a different moment.
    expect(glintAt(0, 1700, 2, 9)).toBeNull();
  });

  it("floats one heart up and away each period", () => {
    for (let slot = 0; slot < 10; slot += 1) {
      const samples = Array.from({ length: HEART_PERIOD_MS / 10 }, (_, step) =>
        heartAt(slot * HEART_PERIOD_MS + step * 10, 50, 100),
      );
      const shown = samples.filter((heart) => heart !== null);
      expect(shown.length).toBeLessThanOrEqual(HEART_FLIGHT_MS / 10);
      expect(shown.length).toBeGreaterThan(0);
      for (const heart of shown) {
        expect(heart?.y).toBeLessThanOrEqual(100);
        expect(heart?.fade).toBeGreaterThanOrEqual(0);
        expect(heart?.fade).toBeLessThan(1);
      }
      expect(shown.at(-1)?.y ?? 0).toBeLessThan(shown[0]?.y ?? 0);
    }
  });
});
