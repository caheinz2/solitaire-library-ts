// The text of the layout diagnostics overlay (layout-diagnostics.ts): what
// the page measured and where it put the board, for comparing with a
// screenshot from a phone we can't run here (issue #39). Pure, so a test can
// pin that every reading is shown.

import type { BoardShape, Rect } from "./layout";
import type { BoardFit, Stage, ViewportReadings } from "./viewport-fit";

export type FitLogEntry = Readonly<{
  /** ms since the page started. */
  at: number;
  /** What asked for the fit (an event, a timer). */
  trigger: string;
  box: Rect;
  scale: number;
}>;

/** What a fit measured and chose (fitToWindow in main.ts). */
export type LayoutState = Readonly<{
  readings: ViewportReadings;
  stage: Stage;
  fit: BoardFit;
  /** The most recent fits that changed anything, oldest first. */
  fitLog: ReadonlyArray<FitLogEntry>;
}>;

export type DiagnosticsSnapshot = Readonly<{
  /** The bundle's file name, which carries a hash of its content. */
  build: string;
  worker: string;
  /** The display-mode media query that matches. */
  displayMode: string;
  /** navigator.standalone, iOS's own flag (undefined elsewhere). */
  navigatorStandalone: boolean | undefined;
  userAgent: string;
  layout: LayoutState;
  visualViewport: Readonly<{
    width: number;
    height: number;
    offsetLeft: number;
    offsetTop: number;
    scale: number;
  }> | null;
  screenAvail: Readonly<{ w: number; h: number }>;
  /** window.screenX/screenY. */
  screenPosition: Readonly<{ x: number; y: number }>;
  orientation: string;
  dpr: number;
  /** Heights of fixed boxes sized 100vh, 100svh, 100lvh and 100dvh. */
  units: Readonly<{ vh: number; svh: number; lvh: number; dvh: number }>;
  /** Where the frame actually is (its bounding box), to check the placement. */
  frameDrawn: Rect;
  /** The status strip as drawn: its computed display and its height. */
  strip: Readonly<{ display: string; height: number }>;
  /** The element at the top centre, 4px down, where WebKit looks for the
      colour to paint the status bar (the overlay's own boxes left out). */
  topHit: string;
  /** Where the frame was when the overlay opened, and after the fit it does
      then: if they differ, a fit had been missed. */
  opened: Readonly<{ before: Rect; after: Rect }>;
}>;

const num = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(2));
const size = (w: number, h: number): string => `${num(w)} x ${num(h)}`;
const box = (rect: Rect): string => `${size(rect.w, rect.h)} at ${num(rect.x)},${num(rect.y)}`;
const shapeText = (shape: BoardShape): string =>
  `${shape.w}x${shape.h} ${shape.landscape ? "landscape" : "portrait"}${shape.readable ? " readable" : ""}`;
const sameRect = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.w - b.w) < 0.5 &&
  Math.abs(a.h - b.h) < 0.5;

export const formatDiagnostics = (snapshot: DiagnosticsSnapshot): string => {
  const { visualViewport: visual, units, opened, strip } = snapshot;
  const { readings, stage, fit, fitLog } = snapshot.layout;
  const { insets } = readings;
  const lines = [
    `build    ${snapshot.build}`,
    `worker   ${snapshot.worker}`,
    `display  ${snapshot.displayMode}, navigator.standalone ${String(snapshot.navigatorStandalone)}, ${readings.standalone ? "installed" : "not installed"}, ${readings.ios ? "iOS" : "not iOS"}`,
    `agent    ${snapshot.userAgent}`,
    `inner    ${size(readings.innerW, readings.innerH)}`,
    `client   ${size(readings.clientW, readings.clientH)}`,
    `fixed    ${size(readings.fixedW, readings.fixedH)}`,
    `visual   ${visual ? `${size(visual.width, visual.height)} at ${num(visual.offsetLeft)},${num(visual.offsetTop)}, scale ${num(visual.scale)}` : "none"}`,
    `screen   ${size(readings.screenW, readings.screenH)}, avail ${size(snapshot.screenAvail.w, snapshot.screenAvail.h)}, at ${num(snapshot.screenPosition.x)},${num(snapshot.screenPosition.y)}, ${snapshot.orientation}`,
    `dpr      ${num(snapshot.dpr)}`,
    `insets   top ${num(insets.top)}, right ${num(insets.right)}, bottom ${num(insets.bottom)}, left ${num(insets.left)}`,
    `units    100vh ${num(units.vh)}, svh ${num(units.svh)}, lvh ${num(units.lvh)}, dvh ${num(units.dvh)}`,
    `mode     ${stage.mode}`,
    `box      ${box(stage.box)}${stage.stripH > 0 ? `, strip ${num(stage.stripH)}` : ""}`,
    `board    ${box(fit.frame)}, scale ${num(fit.scale)}, ${shapeText(fit.shape)}`,
    `drawn    ${box(snapshot.frameDrawn)}`,
    `strip    ${strip.display}, ${num(strip.height)} tall; top centre hits ${snapshot.topHit}`,
    `opened   ${sameRect(opened.before, opened.after) ? "board was already in place" : `board was at ${box(opened.before)}: a fit had been missed`}`,
    ...fitLog.map(
      (entry) =>
        `fit      ${num(Math.round(entry.at))}ms ${entry.trigger}: ${box(entry.box)}, scale ${num(entry.scale)}`,
    ),
  ];
  return lines.join("\n");
};
