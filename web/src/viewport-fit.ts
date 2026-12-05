// Where the board goes on screen: the box it may use, clear of the status
// bar, the blur iOS draws under it and the home indicator, and how big it is
// drawn inside that box. Pure, so every phone and install mode can be checked
// in unit tests; viewport-readings.ts measures the inputs on the page.
//
// Why it works this way (issue #39, four rounds): an installed iPhone app
// either starts below the status bar or draws under it, depending on how the
// icon was added and on the iOS version, and the page can't ask which. iOS
// has also mis-sized the viewport in each mode: 100vh and 100lvh include the
// status bar in apps that start below it (WebKit 316008), and apps that draw
// under it have been laid out one status bar short (WebKit 301108) or told
// the top inset is 0 (WebKit 301994). So nothing here uses vh units: the box
// comes from the viewport that fixed elements are laid out in, plus the
// safe-area insets, and the frame is fixed in that same viewport, so the
// measurement and the placement can't disagree. In both modes the board keeps
// the same gap below the status bar, so it lands at the same spot on the
// screen whichever mode iOS picks.

import { MAX_SCREEN_H, SCREEN_H, SCREEN_W } from "./layout";
import type { Rect } from "./layout";

export type Insets = Readonly<{ top: number; right: number; bottom: number; left: number }>;

/** What the page can measure about where it may draw, all in CSS px. */
export type ViewportReadings = Readonly<{
  /** A `position: fixed; inset: 0` probe: the viewport fixed elements are laid out in. */
  fixedW: number;
  fixedH: number;
  /** document.documentElement.clientWidth/Height: the initial containing block. */
  clientW: number;
  clientH: number;
  /** window.innerWidth/innerHeight. */
  innerW: number;
  innerH: number;
  /** screen.width/height. iOS reports the portrait size in either orientation. */
  screenW: number;
  screenH: number;
  /** env(safe-area-inset-*), as resolved on the probe. */
  insets: Insets;
  /** Launched from the home screen. */
  standalone: boolean;
  /** WebKit on iOS or iPadOS, whose installed apps blur the top of the page. */
  ios: boolean;
}>;

export type FitMode =
  /** A browser tab or window. */
  | "browser"
  /** An installed app outside iOS. */
  | "app"
  /** An installed iOS app that starts below the status bar. The status strip
      (index.html) turns the status bar solid, which should remove the blur. */
  | "ios-app-below-status-bar"
  /** An installed iOS app drawing under the status bar (an icon added while
      the page asked for black-translucent). The blur can't be removed. */
  | "ios-app-under-status-bar"
  /** As above, but iOS reports no top inset (iOS 26.1), so it is assumed. */
  | "ios-app-under-status-bar-no-inset"
  /** An installed iOS app with no status bar: an iPhone on its side. */
  | "ios-app-no-status-bar";

export type Stage = Readonly<{
  mode: FitMode;
  /** The box the board is fitted into, in the fixed viewport's coordinates. */
  box: Rect;
  /** How tall the status strip is drawn; 0 hides it. */
  stripH: number;
}>;

export type BoardFit = Readonly<{
  /** The board's logical height: taller screens get a taller board. */
  screenH: number;
  /** CSS px per board pixel. */
  scale: number;
  /** The frame, centred in the stage's box, in the same coordinates. */
  frame: Rect;
}>;

/** Height of the status strip (#status-strip in index.html, which must match):
    more than 10px, so WebKit takes its colour from the CSS. */
export const STATUS_STRIP_H = 12;
/** iOS can report an inflated bottom inset at launch; the home indicator never
    needs more than this. Android's navigation bar can, so it isn't capped. */
export const IOS_MAX_BOTTOM_INSET = 34;
/** Gap under the status bar in a Safari tab, clear of the thin blur there. */
export const TAB_BLUR_GAP = 20;
/** Gap under the status bar in an installed iOS app, in either mode. iOS blurs
    the top of the page 20 to 43pt below the status bar (WebKit 301994, 329103;
    about 28pt on the owner's phone in December 2026). The status strip should
    remove the blur in an app that starts below the status bar, but the board
    doesn't count on it. */
export const APP_BLUR_GAP = 44;
/** Top inset assumed when an installed app draws under the status bar but iOS
    reports none: as tall as the Dynamic Island iPhones' status bar. */
export const FALLBACK_STATUS_BAR = 62;

// The viewport is measured three ways. iOS has had bugs that inflate each of
// them in some mode, and a viewport taken too tall pushes the button bar off
// the screen, while one taken too short only costs a little space. Zero means
// a reading isn't available.
const smallest = (...values: ReadonlyArray<number>): number => {
  const usable = values.filter((value) => Number.isFinite(value) && value > 0);
  return usable.length > 0 ? Math.min(...usable) : 1;
};

const topEdge = (
  readings: ViewportReadings,
  viewW: number,
  viewH: number,
): { mode: FitMode; top: number } => {
  const inset = readings.insets.top;
  if (!readings.standalone) {
    return { mode: "browser", top: inset + (readings.ios ? Math.min(inset, TAB_BLUR_GAP) : 0) };
  }
  if (!readings.ios) return { mode: "app", top: inset };
  if (inset > 0) return { mode: "ios-app-under-status-bar", top: inset + APP_BLUR_GAP };
  // An app that starts below the status bar is shorter than the screen by the
  // status bar. One as tall as the screen in portrait must be drawing under
  // the status bar (every iPhone shows one in portrait), whatever the inset;
  // one as tall as the screen on its side has none (iPhones hide it there,
  // iPads don't).
  const screenTall = Math.max(readings.screenW, readings.screenH);
  const screenShort = Math.min(readings.screenW, readings.screenH);
  const portrait = viewH > viewW;
  if (portrait && viewH >= screenTall - 1) {
    return { mode: "ios-app-under-status-bar-no-inset", top: FALLBACK_STATUS_BAR + APP_BLUR_GAP };
  }
  if (!portrait && viewH >= screenShort - 1)
    return { mode: "ios-app-no-status-bar", top: STATUS_STRIP_H };
  // The page starts at the status bar's bottom edge; the strip is within the gap.
  return { mode: "ios-app-below-status-bar", top: APP_BLUR_GAP };
};

export const computeStage = (readings: ViewportReadings): Stage => {
  const viewW = smallest(readings.fixedW, readings.clientW, readings.innerW);
  const viewH = smallest(readings.fixedH, readings.clientH, readings.innerH);
  const { insets } = readings;
  const bottom = readings.ios ? Math.min(insets.bottom, IOS_MAX_BOTTOM_INSET) : insets.bottom;
  const { mode, top } = topEdge(readings, viewW, viewH);
  // The strip shows in every installed iOS app (index.html shows it from the
  // first paint): under the status bar it only fills in behind it.
  const stripH = readings.standalone && readings.ios ? insets.top + STATUS_STRIP_H : 0;
  return {
    mode,
    box: {
      x: insets.left,
      y: top,
      w: Math.max(1, viewW - insets.left - insets.right),
      h: Math.max(1, viewH - top - bottom),
    },
    stripH,
  };
};

// Portrait screens get a taller logical board instead of letterboxing.
export const fitBoard = (box: Rect): BoardFit => {
  const aspectHeight = Math.round((SCREEN_W * box.h) / box.w);
  const screenH = Math.min(MAX_SCREEN_H, Math.max(SCREEN_H, aspectHeight));
  const fit = Math.min(box.w / SCREEN_W, box.h / screenH);
  // Whole-number scaling keeps pixels square when there's room for it.
  const scale = fit >= 2 ? Math.floor(fit) : fit;
  const w = Math.floor(SCREEN_W * scale);
  const h = Math.floor(screenH * scale);
  return {
    screenH,
    scale,
    frame: {
      x: box.x + Math.floor((box.w - w) / 2),
      y: box.y + Math.floor((box.h - h) / 2),
      w,
      h,
    },
  };
};
