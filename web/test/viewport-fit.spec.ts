import { MAX_SCREEN_H, SCREEN_W } from "../src/layout";
import {
  APP_BLUR_GAP,
  FALLBACK_STATUS_BAR,
  HOME_INDICATOR_INSET,
  HOME_INDICATOR_INSET_SIDEWAYS,
  IOS_MAX_BOTTOM_INSET,
  STATUS_STRIP_H,
  TAB_BLUR_GAP,
  computeStage,
  fitBoard,
} from "../src/viewport-fit";
import type { FitMode, Insets, ViewportReadings } from "../src/viewport-fit";

// Issue #39: each round fixed the installed iPhone app for one iOS behaviour
// and broke it for another. These tests model the phone itself (where iOS
// really puts the page, what it draws, where the status bar, its blur and the
// home indicator are) separately from what iOS *reports*, including the
// reports iOS has got wrong, and check where the bars end up on the glass.

type Phone = Readonly<{
  name: string;
  // Portrait screen in points, as screen.width/height report it.
  w: number;
  h: number;
  statusBar: number;
  // 0 on phones with a home button.
  homeIndicator: number;
}>;

const PHONES: ReadonlyArray<Phone> = [
  { name: "iPhone SE", w: 375, h: 667, statusBar: 20, homeIndicator: 0 },
  { name: "iPhone 13 mini", w: 375, h: 812, statusBar: 50, homeIndicator: 34 },
  { name: "iPhone 14", w: 390, h: 844, statusBar: 47, homeIndicator: 34 },
  { name: "iPhone 14 Plus", w: 428, h: 926, statusBar: 47, homeIndicator: 34 },
  { name: "iPhone 15", w: 393, h: 852, statusBar: 59, homeIndicator: 34 },
  { name: "iPhone 15 Pro Max", w: 430, h: 932, statusBar: 59, homeIndicator: 34 },
  { name: "iPhone 16 Pro, 17, 17 Pro", w: 402, h: 874, statusBar: 62, homeIndicator: 34 },
  { name: "iPhone Air", w: 420, h: 912, statusBar: 68, homeIndicator: 34 },
  { name: "iPhone 16 Pro Max, 17 Pro Max", w: 440, h: 956, statusBar: 62, homeIndicator: 34 },
];

// The deepest reported reach of iOS's blur below the status bar: about 40pt in
// WebKit 329103, 43pt in the ios-pwa-top-blur write-up. Safari tabs draw only
// a thin one.
const APP_BLUR_REACH = 43;
const TAB_BLUR_REACH = 20;
// Safari's bottom toolbar, which covers the home indicator in a tab.
const TAB_TOOLBAR = 80;

type Truth = Readonly<{
  // Where the page's top edge is on the glass, and how much of it iOS draws.
  pageTop: number;
  drawnH: number;
  // Nothing of the board may be above this on the glass (status bar + blur)...
  clearTop: number;
  // ...or below this (home indicator, toolbar, or where drawing stops).
  clearBottom: number;
}>;

type Scenario = Readonly<{
  name: string;
  mode: FitMode;
  truth: (phone: Phone) => Truth;
  readings: (phone: Phone) => ViewportReadings;
}>;

const reading = (
  phone: Phone,
  view: Readonly<{ w: number; h: number }>,
  insets: Insets,
  flags: Readonly<{ standalone: boolean; ios?: boolean }>,
): ViewportReadings => ({
  fixedW: view.w,
  fixedH: view.h,
  clientW: view.w,
  clientH: view.h,
  innerW: view.w,
  innerH: view.h,
  screenW: phone.w,
  screenH: phone.h,
  insets,
  standalone: flags.standalone,
  ios: flags.ios ?? true,
});

const insetsOf = (top: number, bottom: number): Insets => ({ top, right: 0, bottom, left: 0 });

// An app installed without black-translucent starts below the status bar. iOS
// reports no top inset there, and 100lvh would be the whole screen (WebKit
// 316008); nothing here reads it.
const belowStatusBar = (phone: Phone): Truth => ({
  pageTop: phone.statusBar,
  drawnH: phone.h - phone.statusBar,
  // The status strip should remove the blur, but the board doesn't count on it.
  clearTop: phone.statusBar + APP_BLUR_REACH,
  clearBottom: phone.h - phone.homeIndicator,
});

const underStatusBar = (phone: Phone, drawnH = phone.h): Truth => ({
  pageTop: 0,
  drawnH,
  clearTop: phone.statusBar + APP_BLUR_REACH,
  clearBottom: Math.min(drawnH, phone.h - phone.homeIndicator),
});

const belowReadings = (phone: Phone): ViewportReadings =>
  reading(phone, { w: phone.w, h: phone.h - phone.statusBar }, insetsOf(0, phone.homeIndicator), {
    standalone: true,
  });

// Installed below the status bar, with some readings wrong.
const belowWith = (name: string, wrong: (phone: Phone) => Partial<ViewportReadings>): Scenario => ({
  name: `installed, below the status bar, ${name}`,
  mode: "ios-app-below-status-bar",
  truth: belowStatusBar,
  readings: (phone) => ({ ...belowReadings(phone), ...wrong(phone) }),
});

const SCENARIOS: ReadonlyArray<Scenario> = [
  {
    name: "Safari tab",
    mode: "browser",
    truth: (phone) => ({
      pageTop: 0,
      drawnH: phone.h - TAB_TOOLBAR,
      clearTop: phone.statusBar + TAB_BLUR_REACH,
      clearBottom: phone.h - TAB_TOOLBAR,
    }),
    readings: (phone) =>
      reading(phone, { w: phone.w, h: phone.h - TAB_TOOLBAR }, insetsOf(phone.statusBar, 0), {
        standalone: false,
      }),
  },
  {
    name: "installed, below the status bar",
    mode: "ios-app-below-status-bar",
    truth: belowStatusBar,
    readings: belowReadings,
  },
  // The viewport is read three ways and the smallest wins, since iOS has had
  // bugs inflating each in some mode (100lvh includes the status bar in this
  // one, WebKit 316008). One wrong reading at a time:
  belowWith("the fixed probe as tall as the screen", (phone) => ({ fixedH: phone.h })),
  belowWith("clientHeight as tall as the screen", (phone) => ({ clientH: phone.h })),
  belowWith("innerHeight as tall as the screen", (phone) => ({ innerH: phone.h })),
  belowWith("the fixed probe wider than the screen", (phone) => ({ fixedW: phone.w + 200 })),
  // WebKit 317153: an install that reports no bottom inset.
  belowWith("bottom inset reported 0", () => ({ insets: insetsOf(0, 0) })),
  {
    // Every reading too tall can't be told from the no-inset case below, so
    // the board has to fit either way.
    name: "installed, below the status bar, every height reading as tall as the screen",
    mode: "ios-app-under-status-bar-no-inset",
    truth: belowStatusBar,
    readings: (phone) => ({
      ...belowReadings(phone),
      fixedH: phone.h,
      clientH: phone.h,
      innerH: phone.h,
    }),
  },
  {
    // iOS can report an inflated bottom inset just after launch.
    name: "installed, below the status bar, inflated bottom inset",
    mode: "ios-app-below-status-bar",
    truth: belowStatusBar,
    readings: (phone) =>
      reading(
        phone,
        { w: phone.w, h: phone.h - phone.statusBar },
        insetsOf(0, phone.homeIndicator + 60),
        {
          standalone: true,
        },
      ),
  },
  {
    name: "installed, under the status bar",
    mode: "ios-app-under-status-bar",
    truth: (phone) => underStatusBar(phone),
    readings: (phone) =>
      reading(phone, { w: phone.w, h: phone.h }, insetsOf(phone.statusBar, phone.homeIndicator), {
        standalone: true,
      }),
  },
  {
    // frappe-ui#1289 (iOS 26.2 Simulator): laid out one status bar short, and
    // fixed content past that edge isn't drawn.
    name: "installed, under the status bar, viewport one status bar short",
    mode: "ios-app-under-status-bar",
    truth: (phone) => underStatusBar(phone, phone.h - phone.statusBar),
    readings: (phone) =>
      reading(
        phone,
        { w: phone.w, h: phone.h - phone.statusBar },
        insetsOf(phone.statusBar, phone.homeIndicator),
        {
          standalone: true,
        },
      ),
  },
  {
    // Not reported, but nothing rules it out: drawn under the status bar with
    // no top inset.
    name: "installed, under the status bar, no top inset reported",
    mode: "ios-app-under-status-bar-no-inset",
    truth: (phone) => underStatusBar(phone),
    readings: (phone) =>
      reading(phone, { w: phone.w, h: phone.h }, insetsOf(0, phone.homeIndicator), {
        standalone: true,
      }),
  },
];

const scenarioNamed = (name: string): Scenario => {
  const found = SCENARIOS.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no scenario named ${name}`);
  return found;
};

const phoneNamed = (name: string): Phone => {
  const found = PHONES.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no phone named ${name}`);
  return found;
};

// Where the board lands on the glass for a scenario: the frame's top is the
// top bar's top edge, and its bottom the button bar's bottom edge.
const place = (phone: Phone, scenario: Scenario) => {
  const truth = scenario.truth(phone);
  const stage = computeStage(scenario.readings(phone));
  const fit = fitBoard(stage.box);
  const top = truth.pageTop + fit.frame.y;
  return { truth, stage, fit, frameTop: top, frameBottom: top + fit.frame.h };
};

describe("fitting the board on iPhones", () => {
  describe.each(PHONES)("$name", (phone) => {
    it.each(SCENARIOS)("$name: picks the right mode", (scenario) => {
      expect(computeStage(scenario.readings(phone)).mode).toBe(scenario.mode);
    });

    it.each(SCENARIOS)("$name: the top bar is clear of the status bar and its blur", (scenario) => {
      const placed = place(phone, scenario);
      expect(placed.frameTop).toBeGreaterThanOrEqual(placed.truth.clearTop);
    });

    it.each(SCENARIOS)(
      "$name: the button bar is above the home indicator and drawn",
      (scenario) => {
        const placed = place(phone, scenario);
        expect(placed.frameBottom).toBeLessThanOrEqual(placed.truth.clearBottom);
        // Inside the part of the page iOS actually draws, too.
        expect(placed.fit.frame.y + placed.fit.frame.h).toBeLessThanOrEqual(placed.truth.drawnH);
      },
    );

    it.each(SCENARIOS)("$name: the board stays on the screen at full size", (scenario) => {
      const placed = place(phone, scenario);
      const { frame } = placed.fit;
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.w).toBeLessThanOrEqual(phone.w);
      expect(placed.frameTop).toBeGreaterThanOrEqual(0);
      expect(placed.frameBottom).toBeLessThanOrEqual(phone.h);
      // A portrait phone is width-bound: 2x where it fits, else the full width
      // (less a pixel or so, where rounding the board's height lets it bind).
      expect(placed.fit.scale).toBeGreaterThanOrEqual(Math.min(2, phone.w / SCREEN_W) * 0.995);
    });

    it("keeps the status strip above the board in an installed app", () => {
      for (const scenario of SCENARIOS.filter((candidate) => candidate.mode !== "browser")) {
        const placed = place(phone, scenario);
        expect(placed.fit.frame.y).toBeGreaterThanOrEqual(placed.stage.stripH);
      }
    });
  });

  it("fits the owner's phone (issue #39) clear of the status bar's blur and the home indicator", () => {
    const placed = place(phoneNamed("iPhone 14"), scenarioNamed("installed, below the status bar"));
    // Status bar 0-47pt (strip 47-59pt), board from 94pt to 806pt, home indicator 810-844pt.
    expect(placed.stage.box).toEqual({
      x: 0,
      y: APP_BLUR_GAP,
      w: 390,
      h: 844 - 47 - APP_BLUR_GAP - 34,
    });
    expect(placed.fit.scale).toBe(2);
    expect(placed.frameTop).toBe(94);
    expect(placed.frameBottom).toBe(806);
  });

  it.each(PHONES)(
    "$name: puts the board in the same spot whether the app starts below the status bar or under it",
    (phone) => {
      const below = place(phone, scenarioNamed("installed, below the status bar"));
      const under = place(phone, scenarioNamed("installed, under the status bar"));
      expect(below.frameTop).toBe(under.frameTop);
      expect(below.fit.frame.w).toBe(under.fit.frame.w);
      expect(below.fit.frame.h).toBe(under.fit.frame.h);
    },
  );
});

describe("fitBoard", () => {
  it("caps a tall, narrow box at the tallest board and centres it", () => {
    const fit = fitBoard({ x: 0, y: 0, w: SCREEN_W, h: 1200 });
    expect(fit.shape).toEqual({ w: SCREEN_W, h: MAX_SCREEN_H, landscape: false, readable: false });
    expect(fit.scale).toBe(1);
    expect(fit.frame).toEqual({ x: 0, y: (1200 - MAX_SCREEN_H) / 2, w: SCREEN_W, h: MAX_SCREEN_H });
  });

  it("keeps the frame finite and inside a 1px box", () => {
    const box = { x: 5, y: 7, w: 1, h: 1 };
    const { scale, frame } = fitBoard(box);
    expect(scale).toBeGreaterThan(0);
    for (const value of [scale, frame.x, frame.y, frame.w, frame.h]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(frame.x).toBeGreaterThanOrEqual(box.x);
    expect(frame.y).toBeGreaterThanOrEqual(box.y);
    expect(frame.x + frame.w).toBeLessThanOrEqual(box.x + box.w);
    expect(frame.y + frame.h).toBeLessThanOrEqual(box.y + box.h);
  });
});

describe("fitting the board elsewhere", () => {
  it("browser tab outside iOS: just the inset, no blur gap", () => {
    const readings = reading(
      { name: "Pixel", w: 412, h: 915, statusBar: 24, homeIndicator: 0 },
      { w: 412, h: 800 },
      insetsOf(24, 0),
      { standalone: false, ios: false },
    );
    expect(computeStage(readings)).toMatchObject({ mode: "browser", box: { y: 24 } });
  });

  it("rotated iPhone app: inside the notch and home-indicator insets", () => {
    const readings = reading(
      { name: "iPhone 14", w: 390, h: 844, statusBar: 47, homeIndicator: 34 },
      { w: 844, h: 390 },
      { top: 0, right: 47, bottom: 21, left: 47 },
      { standalone: true },
    );
    const stage = computeStage(readings);
    const { frame } = fitBoard(stage.box);
    // iPhones hide the status bar on their side: the board only clears the strip.
    expect(stage.mode).toBe("ios-app-no-status-bar");
    expect(stage.box.y).toBe(STATUS_STRIP_H);
    expect(frame.x).toBeGreaterThanOrEqual(47);
    expect(frame.x + frame.w).toBeLessThanOrEqual(844 - 47);
    expect(frame.y).toBeGreaterThanOrEqual(STATUS_STRIP_H);
    expect(frame.y + frame.h).toBeLessThanOrEqual(390 - 21);
  });

  it("iPhone on its side on iOS 26: below the 20pt top inset, though no status bar shows", () => {
    const readings = reading(
      { name: "iPhone 17 Pro", w: 402, h: 874, statusBar: 62, homeIndicator: 34 },
      { w: 874, h: 402 },
      { top: 20, right: 62, bottom: 20, left: 62 },
      { standalone: true },
    );
    const stage = computeStage(readings);
    const { frame } = fitBoard(stage.box);
    expect(stage.mode).toBe("ios-app-no-status-bar");
    expect(stage.box.y).toBe(20 + STATUS_STRIP_H);
    expect(frame.y).toBeGreaterThanOrEqual(stage.stripH);
    expect(frame.y + frame.h).toBeLessThanOrEqual(402 - 20);
  });

  it("iPhone on its side, shorter than the screen: something is above it, so it keeps the gap", () => {
    const readings = reading(
      { name: "iPhone 14", w: 390, h: 844, statusBar: 47, homeIndicator: 34 },
      { w: 844, h: 370 },
      { top: 0, right: 47, bottom: 21, left: 47 },
      { standalone: true },
    );
    expect(computeStage(readings)).toMatchObject({
      mode: "ios-app-below-status-bar",
      box: { y: APP_BLUR_GAP },
    });
  });

  it("iPhone on its side reporting no bottom inset: still clear of the home indicator", () => {
    const readings = reading(
      { name: "iPhone 14", w: 390, h: 844, statusBar: 47, homeIndicator: 34 },
      { w: 844, h: 390 },
      { top: 0, right: 47, bottom: 0, left: 47 },
      { standalone: true },
    );
    const { box } = computeStage(readings);
    expect(390 - box.y - box.h).toBe(HOME_INDICATOR_INSET_SIDEWAYS);
  });

  it("iPad on its side, installed: it keeps its status bar, so the board keeps the gap", () => {
    const readings = reading(
      { name: "iPad Air", w: 820, h: 1180, statusBar: 24, homeIndicator: 20 },
      { w: 1180, h: 820 - 24 },
      insetsOf(0, 20),
      { standalone: true },
    );
    expect(computeStage(readings)).toMatchObject({
      mode: "ios-app-below-status-bar",
      box: { y: APP_BLUR_GAP },
    });
  });

  it("iPad on its side as tall as the screen with no inset: not taken for an iPhone", () => {
    const readings = reading(
      { name: "iPad Air", w: 820, h: 1180, statusBar: 24, homeIndicator: 20 },
      { w: 1180, h: 820 },
      insetsOf(0, 20),
      { standalone: true },
    );
    expect(computeStage(readings)).toMatchObject({
      mode: "ios-app-under-status-bar-no-inset",
      box: { y: FALLBACK_STATUS_BAR + APP_BLUR_GAP },
    });
  });

  it("desktop browser: the whole window, landscape at a whole-number scale (issue #57)", () => {
    const readings = reading(
      { name: "desktop", w: 1920, h: 1080, statusBar: 0, homeIndicator: 0 },
      { w: 1280, h: 800 },
      insetsOf(0, 0),
      { standalone: false, ios: false },
    );
    const stage = computeStage(readings);
    const fit = fitBoard(stage.box);
    expect(stage).toEqual({ mode: "browser", box: { x: 0, y: 0, w: 1280, h: 800 }, stripH: 0 });
    // Upright it would be 3x; on its side, 4x.
    expect(fitBoard(stage.box).shape.landscape).toBe(true);
    expect(fit.scale).toBe(4);
    expect(fit.shape).toEqual({ w: 320, h: 200, landscape: true, readable: false });
    expect(fit.frame).toEqual({ x: 0, y: 0, w: 1280, h: 800 });
  });

  it("installed Android app: no strip, no blur gap, the real bottom inset", () => {
    const readings = reading(
      { name: "Pixel", w: 412, h: 915, statusBar: 24, homeIndicator: 0 },
      { w: 412, h: 843 },
      insetsOf(0, 48),
      { standalone: true, ios: false },
    );
    const stage = computeStage(readings);
    expect(stage).toEqual({ mode: "app", box: { x: 0, y: 0, w: 412, h: 795 }, stripH: 0 });
  });

  it("caps an inflated bottom inset on iOS only", () => {
    const phone: Phone = { name: "iPhone 14", w: 390, h: 844, statusBar: 47, homeIndicator: 34 };
    const ios = computeStage(
      reading(phone, { w: 390, h: 797 }, insetsOf(0, 90), { standalone: true }),
    );
    const other = computeStage(
      reading(phone, { w: 390, h: 797 }, insetsOf(0, 90), { standalone: true, ios: false }),
    );
    expect(797 - ios.box.y - ios.box.h).toBe(IOS_MAX_BOTTOM_INSET);
    expect(797 - other.box.y - other.box.h).toBe(90);
  });

  it("uses the gaps the modes promise", () => {
    const phone: Phone = { name: "iPhone 14", w: 390, h: 844, statusBar: 47, homeIndicator: 34 };
    const tab = computeStage(
      reading(phone, { w: 390, h: 764 }, insetsOf(47, 0), { standalone: false }),
    );
    const under = computeStage(
      reading(phone, { w: 390, h: 844 }, insetsOf(47, 34), { standalone: true }),
    );
    const unreported = computeStage(
      reading(phone, { w: 390, h: 844 }, insetsOf(0, 34), { standalone: true }),
    );
    expect(tab.box.y).toBe(47 + TAB_BLUR_GAP);
    expect(under.box.y).toBe(47 + APP_BLUR_GAP);
    expect(under.stripH).toBe(47 + STATUS_STRIP_H);
    expect(unreported.box.y).toBe(FALLBACK_STATUS_BAR + APP_BLUR_GAP);
    // A Safari tab's toolbar covers the home indicator, so no floor there.
    expect(764 - tab.box.y - tab.box.h).toBe(0);
    expect(844 - unreported.box.y - unreported.box.h).toBe(
      HOME_INDICATOR_INSET + FALLBACK_STATUS_BAR,
    );
  });

  it("floors the bottom inset on iPhones with a home indicator, not on others", () => {
    const zero = (phone: Phone) =>
      computeStage(
        reading(phone, { w: phone.w, h: phone.h - phone.statusBar }, insetsOf(0, 0), {
          standalone: true,
        }),
      );
    const faceId = zero(phoneNamed("iPhone 14"));
    const homeButton = zero(phoneNamed("iPhone SE"));
    expect(844 - 47 - faceId.box.y - faceId.box.h).toBe(HOME_INDICATOR_INSET);
    expect(667 - 20 - homeButton.box.y - homeButton.box.h).toBe(0);
  });

  it("ignores readings that are missing", () => {
    const phone: Phone = { name: "iPhone 14", w: 390, h: 844, statusBar: 47, homeIndicator: 34 };
    const readings = {
      ...reading(phone, { w: 390, h: 797 }, insetsOf(0, 34), { standalone: true }),
      clientW: 0,
      clientH: 0,
      innerH: Number.NaN,
    };
    expect(computeStage(readings).box).toEqual({
      x: 0,
      y: APP_BLUR_GAP,
      w: 390,
      h: 797 - APP_BLUR_GAP - 34,
    });
  });
});

// Issue #57: on its side the board used to be laid out for a tall screen and
// shrunk to the short height. Now it switches to the landscape arrangement
// whenever that shows the cards bigger.
describe("fitting the board on a phone on its side", () => {
  type Sideways = Readonly<{ name: string; readings: (phone: Phone) => ViewportReadings }>;
  // Safari on its side keeps a compact tab bar at the top (about 50pt). The
  // notch or Dynamic Island takes an inset on both sides, as tall as the
  // status bar upright, and the home indicator 21pt at the bottom.
  const notch = (phone: Phone): number => (phone.homeIndicator > 0 ? phone.statusBar : 0);
  const sidewaysInsets = (phone: Phone, top: number): Insets => ({
    top,
    right: notch(phone),
    bottom: phone.homeIndicator > 0 ? 21 : 0,
    left: notch(phone),
  });
  const SIDEWAYS: ReadonlyArray<Sideways> = [
    {
      name: "Safari tab",
      readings: (phone) =>
        reading(phone, { w: phone.h, h: phone.w - 50 }, sidewaysInsets(phone, 0), {
          standalone: false,
        }),
    },
    {
      // iOS 26 reports a 20pt top inset with no status bar showing.
      name: "installed",
      readings: (phone) =>
        reading(phone, { w: phone.h, h: phone.w }, sidewaysInsets(phone, 20), {
          standalone: true,
        }),
    },
  ];
  // How big the cards are upright: 2x where the width allows, else the width.
  const uprightScale = (phone: Phone): number => Math.min(2, phone.w / SCREEN_W);

  describe.each(PHONES)("$name", (phone) => {
    it.each(SIDEWAYS)("$name: lands inside the box, landscape", ({ readings }) => {
      for (const readable of [false, true]) {
        const stage = computeStage(readings(phone));
        const fit = fitBoard(stage.box, readable);
        const { box } = stage;
        expect(fit.shape.landscape).toBe(true);
        expect(fit.shape.readable).toBe(readable);
        expect(fit.frame.x).toBeGreaterThanOrEqual(box.x);
        expect(fit.frame.y).toBeGreaterThanOrEqual(box.y);
        expect(fit.frame.x + fit.frame.w).toBeLessThanOrEqual(box.x + box.w);
        expect(fit.frame.y + fit.frame.h).toBeLessThanOrEqual(box.y + box.h);
      }
    });

    it.each(SIDEWAYS)("$name: cards at least as big as upright", ({ readings }) => {
      const fit = fitBoard(computeStage(readings(phone)).box);
      expect(fit.scale).toBeGreaterThanOrEqual(uprightScale(phone));
      // Whole-number scaling wherever the board can be 2x or more.
      if (fit.scale >= 2) expect(Number.isInteger(fit.scale)).toBe(true);
    });

    it.each(SIDEWAYS)(
      "$name: the readable board's cards are about as big as upright, at the least",
      ({ readings }) => {
        const fit = fitBoard(computeStage(readings(phone)).box, true);
        // Its side columns are wider, for its bigger text; only the iPhone
        // SE's narrow screen keeps it a little under 2x.
        expect(fit.scale).toBeGreaterThanOrEqual(uprightScale(phone) * 0.94);
      },
    );
  });

  it.each([
    { name: "Pixel 7", w: 412, h: 915, chrome: 80, nav: 48 },
    { name: "Galaxy S24", w: 360, h: 780, chrome: 80, nav: 48 },
  ])("$name in Chrome: landscape, at least as big as upright", ({ name, w, h, chrome, nav }) => {
    const phone: Phone = { name, w, h, statusBar: 24, homeIndicator: 0 };
    // Chrome's address bar and the status bar at the top; the navigation bar
    // on one side.
    const readings = reading(phone, { w: h - nav, h: w - chrome }, insetsOf(0, 0), {
      standalone: false,
      ios: false,
    });
    for (const readable of [false, true]) {
      const fit = fitBoard(computeStage(readings).box, readable);
      expect(fit.shape.landscape).toBe(true);
      expect(fit.scale).toBeGreaterThanOrEqual(Math.min(2, w / SCREEN_W));
    }
  });

  it("keeps the portrait board for a box that's only a little wider than tall", () => {
    // A square-ish window: upright is as big as on its side, and wins the tie.
    const fit = fitBoard({ x: 0, y: 0, w: 420, h: 400 });
    expect(fit.shape.landscape).toBe(false);
  });

  it("never picks landscape for a box taller than wide", () => {
    for (const readable of [false, true]) {
      expect(fitBoard({ x: 0, y: 0, w: 390, h: 700 }, readable).shape.landscape).toBe(false);
    }
  });
});
