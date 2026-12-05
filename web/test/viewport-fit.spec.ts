import { BAR_H, HUD_H, SCREEN_H, SCREEN_W } from "../src/layout";
import {
  APP_BLUR_GAP,
  FALLBACK_STATUS_BAR,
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
  { name: "iPhone 16 Pro", w: 402, h: 874, statusBar: 62, homeIndicator: 34 },
  { name: "iPhone 16 Pro Max", w: 440, h: 956, statusBar: 62, homeIndicator: 34 },
];

// The deepest reported reach of iOS's blur below the status bar (WebKit 329103,
// ios-pwa-top-blur). Safari tabs draw only a thin one.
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
    readings: (phone) =>
      reading(
        phone,
        { w: phone.w, h: phone.h - phone.statusBar },
        insetsOf(0, phone.homeIndicator),
        {
          standalone: true,
        },
      ),
  },
  {
    // A reading that includes the status bar, like 100lvh does in this mode.
    name: "installed, below the status bar, innerHeight as tall as the screen",
    mode: "ios-app-below-status-bar",
    truth: belowStatusBar,
    readings: (phone) => ({
      ...reading(
        phone,
        { w: phone.w, h: phone.h - phone.statusBar },
        insetsOf(0, phone.homeIndicator),
        {
          standalone: true,
        },
      ),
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
    // WebKit 301108: laid out one status bar short, and fixed content past
    // that edge isn't drawn.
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
    // WebKit 301994 (iOS 26.1): drawn under the status bar, top inset 0.
    name: "installed, under the status bar, no top inset reported",
    mode: "ios-app-under-status-bar-no-inset",
    truth: (phone) => underStatusBar(phone),
    readings: (phone) =>
      reading(phone, { w: phone.w, h: phone.h }, insetsOf(0, phone.homeIndicator), {
        standalone: true,
      }),
  },
];

// Where the board's parts land on the glass for a scenario.
const place = (phone: Phone, scenario: Scenario) => {
  const truth = scenario.truth(phone);
  const stage = computeStage(scenario.readings(phone));
  const fit = fitBoard(stage.box);
  const top = truth.pageTop + fit.frame.y;
  return {
    truth,
    stage,
    fit,
    frameTop: top,
    frameBottom: top + fit.frame.h,
    hudBottom: top + HUD_H * fit.scale,
    barTop: top + (fit.screenH - BAR_H) * fit.scale,
  };
};

describe("fitting the board on iPhones", () => {
  describe.each(PHONES)("$name", (phone) => {
    it.each(SCENARIOS)("$name: picks the right mode", (scenario) => {
      expect(computeStage(scenario.readings(phone)).mode).toBe(scenario.mode);
    });

    it.each(SCENARIOS)("$name: the top bar is clear of the status bar and its blur", (scenario) => {
      const placed = place(phone, scenario);
      expect(placed.frameTop).toBeGreaterThanOrEqual(placed.truth.clearTop);
      expect(placed.hudBottom).toBeLessThan(placed.barTop);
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
    const phone = PHONES.find((candidate) => candidate.name === "iPhone 14")!;
    const placed = place(phone, SCENARIOS[1]!);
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
      const below = place(
        phone,
        SCENARIOS.find((scenario) => scenario.name === "installed, below the status bar")!,
      );
      const under = place(
        phone,
        SCENARIOS.find((scenario) => scenario.name === "installed, under the status bar")!,
      );
      expect(below.frameTop).toBe(under.frameTop);
      expect(below.fit.frame.w).toBe(under.fit.frame.w);
      expect(below.fit.frame.h).toBe(under.fit.frame.h);
    },
  );
});

describe("fitting the board elsewhere", () => {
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

  it("desktop browser: the whole window, whole-number scale, centred", () => {
    const readings = reading(
      { name: "desktop", w: 1920, h: 1080, statusBar: 0, homeIndicator: 0 },
      { w: 1280, h: 800 },
      insetsOf(0, 0),
      { standalone: false, ios: false },
    );
    const stage = computeStage(readings);
    const fit = fitBoard(stage.box);
    expect(stage).toEqual({ mode: "browser", box: { x: 0, y: 0, w: 1280, h: 800 }, stripH: 0 });
    expect(fit.screenH).toBe(SCREEN_H);
    expect(fit.scale).toBe(3);
    expect(fit.frame).toEqual({ x: 350, y: 22, w: 579, h: 756 });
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
