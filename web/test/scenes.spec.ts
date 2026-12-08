import {
  COMET_FLIGHT_MS,
  COMET_PERIOD_MS,
  DEFAULT_SCENE,
  SCENE_IDS,
  cometAt,
  driftX,
  emberAt,
  emberTraits,
  hourOf,
  nextMinute,
  nextScene,
  parseScene,
  sceneIsReadable,
  skyAt,
  skyline,
  starfield,
} from "../src/scenes";

describe("scene choice", () => {
  it("cycles through every scene and wraps back to the first", () => {
    const seen = [DEFAULT_SCENE];
    let current = DEFAULT_SCENE;
    for (let step = 1; step < SCENE_IDS.length; step += 1) {
      current = nextScene(current);
      seen.push(current);
    }
    expect(new Set(seen)).toEqual(new Set(SCENE_IDS));
    expect(nextScene(current)).toBe(DEFAULT_SCENE);
  });

  it("restores a stored scene and falls back on anything unknown", () => {
    expect(parseScene("campfire")).toBe("campfire");
    expect(parseScene("monkeys")).toBe("monkeys");
    expect(parseScene(null)).toBe(DEFAULT_SCENE);
    expect(parseScene("disco")).toBe(DEFAULT_SCENE);
    expect(parseScene("bigcards")).toBe("bigcards");
  });

  it("puts BIG CARDS last in the cycle, the only scene with the readable board", () => {
    expect(SCENE_IDS.at(-1)).toBe("bigcards");
    expect(SCENE_IDS.filter(sceneIsReadable)).toEqual(["bigcards"]);
    expect(nextScene("bigcards")).toBe(DEFAULT_SCENE);
  });
});

describe("skyAt", () => {
  it("shows the sun by day and the moon by night", () => {
    expect(skyAt(12).body).toBe("sun");
    expect(skyAt(23).body).toBe("moon");
    expect(skyAt(3).body).toBe("moon");
  });

  it("puts the sun highest around midday and on the horizon at sunrise", () => {
    expect(skyAt(6).height).toBeCloseTo(0);
    expect(skyAt(12.5).height).toBeCloseTo(1);
    expect(skyAt(9).arc).toBeLessThan(skyAt(15).arc);
  });

  it("hands over between sun and moon on the horizon", () => {
    expect(skyAt(5.99).height).toBeCloseTo(0, 1);
    expect(skyAt(18.99).height).toBeCloseTo(0, 1);
    expect(skyAt(19).body).toBe("moon");
    expect(skyAt(19).height).toBeCloseTo(0);
  });

  it("fills the sky with stars at night and clears them by day", () => {
    expect(skyAt(0).stars).toBe(1);
    expect(skyAt(12).stars).toBe(0);
    expect(skyAt(19.75).stars).toBeGreaterThan(0);
    expect(skyAt(19.75).stars).toBeLessThan(1);
  });

  it("blends continuously across midnight and wraps out-of-range hours", () => {
    const before = skyAt(23.99);
    const after = skyAt(0);
    before.top.forEach((channel, index) => {
      expect(Math.abs(channel - (after.top[index] ?? 0))).toBeLessThanOrEqual(1);
    });
    expect(skyAt(25)).toEqual(skyAt(1));
    expect(skyAt(-1)).toEqual(skyAt(23));
  });

  it("reads the hour from a local date", () => {
    expect(hourOf(new Date(2026, 0, 1, 18, 30))).toBe(18.5);
  });
});

describe("driftX", () => {
  it("drifts right and wraps only once fully off screen", () => {
    expect(driftX(0, 0.01, 0, 200, 20)).toBe(-20);
    expect(driftX(1000, 0.01, 0, 200, 20)).toBeCloseTo(-10);
    // One lap is width + span pixels; it comes round to the same place.
    expect(driftX(22000, 0.01, 0, 200, 20)).toBeCloseTo(-20);
    for (let ms = 0; ms < 30000; ms += 250) {
      const x = driftX(ms, 0.01, 37, 200, 20);
      expect(x).toBeGreaterThanOrEqual(-20);
      expect(x).toBeLessThan(200);
    }
  });
});

describe("nextMinute", () => {
  it("returns the start of the following minute", () => {
    expect(nextMinute(60000 * 5)).toBe(60000 * 6);
    expect(nextMinute(60000 * 5 + 59999)).toBe(60000 * 6);
  });
});

describe("seeded geometry", () => {
  it("builds the same starfield for the same seed, inside the given area", () => {
    const stars = starfield(200, 100, 50, 3);
    expect(starfield(200, 100, 50, 3)).toEqual(stars);
    for (const star of stars) {
      expect(star.x).toBeGreaterThanOrEqual(0);
      expect(star.x).toBeLessThan(200);
      expect(star.y).toBeGreaterThanOrEqual(0);
      expect(star.y).toBeLessThan(100);
    }
  });

  it("builds a skyline that spans the full width within the height range", () => {
    const buildings = skyline(219, 20, 60, 5, 0.3);
    expect(buildings[0]?.x).toBeLessThanOrEqual(0);
    const last = buildings.at(-1);
    expect((last?.x ?? 0) + (last?.w ?? 0)).toBeGreaterThanOrEqual(219);
    buildings.slice(1).forEach((building, index) => {
      const previous = buildings[index];
      // Gaps of at most one pixel between neighbours.
      expect(building.x - ((previous?.x ?? 0) + (previous?.w ?? 0))).toBeLessThanOrEqual(1);
    });
    for (const building of buildings) {
      expect(building.h).toBeGreaterThanOrEqual(20);
      expect(building.h).toBeLessThan(60);
      for (const window of building.windows) {
        expect(window.x).toBeLessThan(building.w);
        expect(window.y).toBeLessThan(building.h);
      }
    }
  });
});

describe("emberAt", () => {
  it("rises and cools over its life, staying above the fire", () => {
    const [traits] = emberTraits(5, 219, 300).slice(4);
    expect(traits).toBeDefined();
    if (!traits) return;
    const samples = Array.from({ length: 200 }, (_, step) => emberAt(traits, step * 50));
    for (const ember of samples) {
      expect(ember.y).toBeLessThanOrEqual(300);
      expect(ember.heat).toBeGreaterThan(0);
      expect(ember.heat).toBeLessThanOrEqual(1);
    }
    // Heat and height move together: hotter embers are lower down.
    const sorted = [...samples].sort((a, b) => b.heat - a.heat);
    expect(sorted[0]?.y ?? 0).toBeGreaterThan(sorted.at(-1)?.y ?? 0);
  });
});

describe("cometAt", () => {
  it("shows exactly one short streak per period", () => {
    const stepMs = 10;
    for (let period = 0; period < 20; period += 1) {
      const visible = Array.from(
        { length: COMET_PERIOD_MS / stepMs },
        (_, step) => cometAt(period * COMET_PERIOD_MS + step * stepMs, 219, 400) !== null,
      );
      const first = visible.indexOf(true);
      const last = visible.lastIndexOf(true);
      expect(first).toBeGreaterThanOrEqual(0);
      // One contiguous run, no longer than a single flight.
      expect(visible.slice(first, last + 1).every(Boolean)).toBe(true);
      expect(last - first + 1).toBeLessThanOrEqual(COMET_FLIGHT_MS / stepMs);
    }
  });

  it("starts in the open middle band of the screen", () => {
    for (let period = 0; period < 20; period += 1) {
      const firstMs = Array.from(
        { length: COMET_PERIOD_MS },
        (_, ms) => period * COMET_PERIOD_MS + ms,
      ).find((ms) => cometAt(ms, 219, 400) !== null);
      const comet = cometAt(firstMs ?? 0, 219, 400);
      expect(comet).not.toBeNull();
      expect(comet?.y ?? 0).toBeGreaterThanOrEqual(400 * 0.3);
      expect(comet?.y ?? 0).toBeLessThanOrEqual(400 * 0.6 + 1);
    }
  });

  it("moves along its direction of travel", () => {
    const firstMs = Array.from({ length: COMET_PERIOD_MS }, (_, ms) => ms).find(
      (ms) => cometAt(ms, 219, 400) !== null,
    );
    expect(firstMs).toBeDefined();
    const start = cometAt(firstMs ?? 0, 219, 400);
    const later = cometAt((firstMs ?? 0) + 200, 219, 400);
    expect(start && later).toBeTruthy();
    if (!start || !later) return;
    expect(Math.hypot(start.dx, start.dy)).toBeCloseTo(1);
    const stepX = later.x - start.x;
    const stepY = later.y - start.y;
    // Displacement is parallel to (dx, dy) and points the same way.
    expect(stepX * start.dy - stepY * start.dx).toBeCloseTo(0);
    expect(stepX * start.dx + stepY * start.dy).toBeGreaterThan(0);
  });
});
