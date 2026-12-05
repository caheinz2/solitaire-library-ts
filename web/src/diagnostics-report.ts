// The text of the layout diagnostics overlay (layout-diagnostics.ts): what
// the page measured and where it put the board, for comparing with a
// screenshot from a phone we can't run here (issue #39). Pure, so a test can
// pin that every reading is shown.

import type { Rect } from "./layout";
import type { BoardFit, Stage, ViewportReadings } from "./viewport-fit";

export type FitLogEntry = Readonly<{
  /** ms since the page started. */
  at: number;
  /** What asked for the fit (an event, a timer). */
  trigger: string;
  box: Rect;
  scale: number;
}>;

export type DiagnosticsSnapshot = Readonly<{
  build: string;
  worker: string;
  /** The display-mode media query that matches. */
  displayMode: string;
  userAgent: string;
  readings: ViewportReadings;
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
  stage: Stage;
  fit: BoardFit;
  /** Where the frame actually is (its bounding box), to check the placement. */
  frameDrawn: Rect;
  /** The most recent fits that changed anything, oldest first. */
  fitLog: ReadonlyArray<FitLogEntry>;
}>;

const num = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(2));
const size = (w: number, h: number): string => `${num(w)} x ${num(h)}`;
const box = (rect: Rect): string => `${size(rect.w, rect.h)} at ${num(rect.x)},${num(rect.y)}`;

export const formatDiagnostics = (snapshot: DiagnosticsSnapshot): string => {
  const { readings, stage, fit, visualViewport: visual, units } = snapshot;
  const { insets } = readings;
  const lines = [
    `build    ${snapshot.build}`,
    `worker   ${snapshot.worker}`,
    `display  ${snapshot.displayMode}, ${readings.standalone ? "installed" : "not installed"}, ${readings.ios ? "iOS" : "not iOS"}`,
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
    `board    ${box(fit.frame)}, scale ${num(fit.scale)}, ${fit.screenH} rows`,
    `drawn    ${box(snapshot.frameDrawn)}`,
    ...snapshot.fitLog.map(
      (entry) =>
        `fit      ${num(Math.round(entry.at))}ms ${entry.trigger}: ${box(entry.box)}, scale ${num(entry.scale)}`,
    ),
  ];
  return lines.join("\n");
};
