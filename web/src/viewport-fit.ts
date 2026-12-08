// Where the board goes on screen: the box it may use, clear of the status
// bar, the blur iOS draws under it and the home indicator, and how big it is
// drawn inside that box. Pure, so every phone and install mode can be checked
// in unit tests; viewport-readings.ts measures the inputs on the page.
//
// Why it works this way (issue #39, four rounds): an installed iPhone app
// either starts below the status bar or draws under it, depending on how the
// icon was added and on the iOS version (from iOS 26.1 some apps that asked to
// draw under it start below it, WebKit 301994), and the page can't ask which.
// iOS has also mis-sized the viewport in each mode: 100vh and 100lvh include
// the status bar in apps that start below it (WebKit 316008), apps that draw
// under it have been laid out one status bar short (frappe-ui#1289, in the
// iOS 26.2 Simulator), and some installs report no bottom inset (WebKit
// 317153). So nothing here uses vh units: the box comes from the viewport
// that fixed elements are laid out in, plus the safe-area insets, with floors
// and caps where iOS has misreported them, and the frame is fixed in that
// same viewport, so the measurement and the placement can't disagree. In both
// modes the board keeps the same gap below the status bar, so it lands at the
// same spot on the screen whichever mode iOS picks.

import {
  LANDSCAPE_MAX_H,
  LANDSCAPE_MIN_H,
  MAX_SCREEN_H,
  SCREEN_H,
  SCREEN_W,
  landscapeMaxW,
  landscapeMinW,
} from "./layout";
import type { BoardShape, Rect } from "./layout";

export type Insets = Readonly<{ top: number; right: number; bottom: number; left: number }>;

/** What the page can measure about where it may draw, all in CSS px. */
export type ViewportReadings = Readonly<{
  /** Width of a `position: fixed; inset: 0` probe: the viewport fixed elements use. */
  fixedW: number;
  /** Height of the same probe. */
  fixedH: number;
  /** document.documentElement.clientWidth: the initial containing block. */
  clientW: number;
  /** document.documentElement.clientHeight. */
  clientH: number;
  /** window.innerWidth, or 0 while it can't be trusted (pinch zoom, typing). */
  innerW: number;
  /** window.innerHeight, or 0 likewise. */
  innerH: number;
  /** screen.width. iOS reports the portrait size in either orientation. */
  screenW: number;
  /** screen.height. */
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
  /** An installed iOS app that starts below the status bar. On an iPhone the
      status strip (index.html) should make iOS paint the status bar solid and
      drop the blur; an iPad keeps a hard edge there whatever the page does. */
  | "ios-app-below-status-bar"
  /** An installed iOS app drawing under the status bar (an icon added while
      the page asked for black-translucent). The blur can't be removed. */
  | "ios-app-under-status-bar"
  /** As tall as the screen with no top inset: drawing under the status bar
      with the inset missing, or below it with every height reading too tall.
      No report shows either, and they can't be told apart, so the box keeps
      clear of a status bar at the top for the first and at the bottom for the
      second. */
  | "ios-app-under-status-bar-no-inset"
  /** An installed app on an iPhone on its side, where iOS shows no status bar
      (iOS 26 reports a 20pt top inset there all the same). */
  | "ios-app-no-status-bar";

export type Stage = Readonly<{
  mode: FitMode;
  /** The box the board is fitted into, in the fixed viewport's coordinates. */
  box: Rect;
  /** How tall the status strip is drawn; 0 hides it. */
  stripH: number;
}>;

export type BoardFit = Readonly<{
  /** The board's logical size and arrangement: taller screens get a taller
      board, and screens on their side a landscape one. */
  shape: BoardShape;
  /** CSS px per board pixel. */
  scale: number;
  /** The frame, centred in the stage's box, in the same coordinates. */
  frame: Rect;
}>;

/** How far the status strip (#status-strip in index.html, which must match)
    reaches below the top inset: more than 10px, so WebKit takes the status
    bar's colour from it. */
export const STATUS_STRIP_H = 12;
/** The home indicator's inset on every iPhone that has one, upright... */
export const HOME_INDICATOR_INSET = 34;
/** ...and the least any reports on its side (20 on the iPhone 17 family, 21
    before). An installed app takes at least these on such an iPhone: iOS has
    reported a bottom inset of 0 there (WebKit 317153), which would put the
    button bar behind the home indicator. */
export const HOME_INDICATOR_INSET_SIDEWAYS = 20;
/** iOS can report an inflated bottom inset at launch; the home indicator never
    needs more than it has upright. Android's navigation bar can, so it isn't
    capped. */
export const IOS_MAX_BOTTOM_INSET = HOME_INDICATOR_INSET;
/** iPhones with a home indicator are more than twice as tall as wide (2.16 or
    more, under Display Zoom too); those with a home button (1.78) and iPads
    (1.52 at most) aren't. */
export const HOME_INDICATOR_ASPECT = 2;
/** iPhones are at least 1.78 times as tall as wide, iPads at most 1.52 (the
    iPad mini). */
export const PHONE_ASPECT = 1.6;
/** Gap under the status bar in a Safari tab, up to this much (no more than
    the inset), clear of the thin blur there. */
export const TAB_BLUR_GAP = 20;
/** Gap under the status bar in an installed iOS app, in either mode. iOS blurs
    the top of the page below the status bar: about 40pt deep in WebKit 329103,
    43pt in one write-up, about 28pt on the owner's phone in December 2026. The
    status strip should remove the blur on an iPhone in an app that starts
    below the status bar, but the board doesn't count on it. */
export const APP_BLUR_GAP = 44;
/** The status bar assumed when the page can't tell where it is: the Dynamic
    Island iPhones' (the iPhone Air's is 68; its extra 6pt comes out of the
    gap). */
export const FALLBACK_STATUS_BAR = 62;

// The viewport is measured three ways. iOS has had bugs that inflate each of
// them in some mode, and a viewport taken too tall pushes the button bar off
// the screen, while one taken too short only costs a little space. Zero means
// a reading isn't available.
const smallest = (...values: ReadonlyArray<number>): number => {
  const usable = values.filter((value) => Number.isFinite(value) && value > 0);
  return usable.length > 0 ? Math.min(...usable) : 1;
};

// The screen's long side over its short side; 0 if it isn't known.
const screenAspect = (readings: ViewportReadings): number => {
  const short = Math.min(readings.screenW, readings.screenH);
  return short > 0 ? Math.max(readings.screenW, readings.screenH) / short : 0;
};

const topEdge = (
  readings: ViewportReadings,
  viewH: number,
  portrait: boolean,
): { mode: FitMode; top: number } => {
  const inset = readings.insets.top;
  if (!readings.standalone) {
    return { mode: "browser", top: inset + (readings.ios ? Math.min(inset, TAB_BLUR_GAP) : 0) };
  }
  if (!readings.ios) return { mode: "app", top: inset };
  // An app that starts below the status bar is shorter than the screen by the
  // status bar (every iPhone shows one upright, and iPads always do).
  const screenTall = Math.max(readings.screenW, readings.screenH);
  const screenShort = Math.min(readings.screenW, readings.screenH);
  const fullHeight = viewH >= (portrait ? screenTall : screenShort) - 1;
  // iPhones hide the status bar on their side, so a page as tall as the screen
  // there only needs to clear the inset and the strip below it. One shorter
  // than that has something above it, so it keeps the gap.
  if (!portrait && fullHeight && screenAspect(readings) >= PHONE_ASPECT) {
    return { mode: "ios-app-no-status-bar", top: inset + STATUS_STRIP_H };
  }
  if (inset > 0) return { mode: "ios-app-under-status-bar", top: inset + APP_BLUR_GAP };
  if (fullHeight) {
    return { mode: "ios-app-under-status-bar-no-inset", top: FALLBACK_STATUS_BAR + APP_BLUR_GAP };
  }
  // The page starts at the status bar's bottom edge; the strip is within the gap.
  return { mode: "ios-app-below-status-bar", top: APP_BLUR_GAP };
};

const bottomEdge = (readings: ViewportReadings, mode: FitMode, portrait: boolean): number => {
  const inset = readings.insets.bottom;
  if (!readings.ios) return inset;
  const capped = Math.min(inset, IOS_MAX_BOTTOM_INSET);
  if (!readings.standalone) return capped;
  const floored =
    screenAspect(readings) >= HOME_INDICATOR_ASPECT
      ? Math.max(capped, portrait ? HOME_INDICATOR_INSET : HOME_INDICATOR_INSET_SIDEWAYS)
      : capped;
  // The page may really start a status bar down (see the mode), so the box
  // stops a status bar short of where the viewport claims to end.
  return mode === "ios-app-under-status-bar-no-inset" ? floored + FALLBACK_STATUS_BAR : floored;
};

export const computeStage = (readings: ViewportReadings): Stage => {
  const viewW = smallest(readings.fixedW, readings.clientW, readings.innerW);
  const viewH = smallest(readings.fixedH, readings.clientH, readings.innerH);
  const portrait = viewH > viewW;
  const { insets } = readings;
  const { mode, top } = topEdge(readings, viewH, portrait);
  const bottom = bottomEdge(readings, mode, portrait);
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

// Whole-number scaling keeps pixels square when there's room for it.
const crispScale = (fit: number): number => (fit >= 2 ? Math.floor(fit) : fit);

const placeFrame = (box: Rect, shape: BoardShape, scale: number): BoardFit => {
  const w = Math.floor(shape.w * scale);
  const h = Math.floor(shape.h * scale);
  return {
    shape,
    scale,
    frame: {
      x: box.x + Math.floor((box.w - w) / 2),
      y: box.y + Math.floor((box.h - h) / 2),
      w,
      h,
    },
  };
};

// Portrait screens get a taller logical board instead of letterboxing.
const fitPortrait = (box: Rect, readable: boolean): BoardFit => {
  const aspectHeight = Math.round((SCREEN_W * box.h) / box.w);
  const h = Math.min(MAX_SCREEN_H, Math.max(SCREEN_H, aspectHeight));
  const scale = crispScale(Math.min(box.w / SCREEN_W, box.h / h));
  return placeFrame(box, { w: SCREEN_W, h, landscape: false, readable }, scale);
};

// The landscape board takes the biggest scale its shortest, narrowest form
// allows, then grows to fill the box at that scale (issue #57).
const fitLandscape = (box: Rect, readable: boolean): BoardFit => {
  const minW = landscapeMinW(readable);
  const scale = crispScale(Math.min(box.w / minW, box.h / LANDSCAPE_MIN_H));
  const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, Math.floor(value)));
  const shape: BoardShape = {
    w: clamp(box.w / scale, minW, landscapeMaxW(readable)),
    h: clamp(box.h / scale, LANDSCAPE_MIN_H, LANDSCAPE_MAX_H),
    landscape: true,
    readable,
  };
  return placeFrame(box, shape, scale);
};

/** Fits the board in the box: upright, or arranged for a screen on its side
    when that shows the cards bigger (issue #57). Every card is the same size
    in board pixels, so the bigger scale means bigger cards; the portrait
    board keeps a tie. */
export const fitBoard = (box: Rect, readable = false): BoardFit => {
  const portrait = fitPortrait(box, readable);
  if (box.w <= box.h) return portrait;
  const landscape = fitLandscape(box, readable);
  return landscape.scale > portrait.scale ? landscape : portrait;
};
