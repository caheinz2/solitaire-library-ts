// The layout diagnostics overlay (STATS, then INFO): the readings the board
// was placed from, as text to screenshot or copy, with outlines of the
// viewport, the safe area and the board's box. An installed app has no URL
// bar or dev tools, so this is how a phone reports what it sees (issue #39).

import { formatDiagnostics } from "./diagnostics-report";
import { isUpdateReady } from "./pwa";
import type { DiagnosticsSnapshot, FitLogEntry } from "./diagnostics-report";
import type { BoardFit, Stage, ViewportReadings } from "./viewport-fit";

export type LayoutState = Readonly<{
  readings: ViewportReadings;
  stage: Stage;
  fit: BoardFit;
  fitLog: ReadonlyArray<FitLogEntry>;
}>;

type Overlay = {
  panel: HTMLElement;
  text: HTMLElement;
  copy: HTMLButtonElement;
  outlines: Readonly<Record<"viewport" | "safe" | "box", HTMLElement>>;
  units: Readonly<Record<"vh" | "svh" | "lvh" | "dvh", HTMLElement>>;
  timer: number;
};

let overlay: Overlay | null = null;
let worker = "checking";

// The bundle's file name carries its content hash, so it names the build.
const bundle = new URL(import.meta.url).pathname.split("/").pop() ?? "unknown";
const build = `${bundle}, built ${__BUILD_TIME__}`;

const displayMode = (): string =>
  ["fullscreen", "standalone", "minimal-ui", "browser"].find(
    (mode) => matchMedia(`(display-mode: ${mode})`).matches,
  ) ?? "unknown";

// Which service worker build serves the app: its cache is named after it.
const checkWorker = async (): Promise<string> => {
  if (!("serviceWorker" in navigator)) return "not available";
  const control = navigator.serviceWorker.controller
    ? "controls this page"
    : "not controlling this page";
  try {
    const names = (await caches.keys()).filter((name) => name.startsWith("solitaire-"));
    return `${control}, ${names.length > 0 ? names.join(" ") : "no cache"}`;
  } catch {
    return `${control}, cache unreadable`;
  }
};

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Pick<HTMLElement, "id" | "className" | "textContent">> = {},
): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), props);

// Each label goes in its own corner, so they don't cover each other where the
// boxes share an edge.
const outline = (
  label: string,
  color: string,
  corner: "top-left" | "top-right" | "bottom-left",
): HTMLElement => {
  const box = element("div", { className: "diagnostics-outline" });
  box.style.borderColor = color;
  box.style.color = color;
  const tag = element("span", { textContent: label, className: corner });
  box.append(tag);
  document.body.append(box);
  return box;
};

// A fixed box sized in a viewport unit, to read what the unit resolves to.
const unitProbe = (height: string): HTMLElement => {
  const probe = element("div");
  Object.assign(probe.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "1px",
    height,
    visibility: "hidden",
    pointerEvents: "none",
  });
  document.body.append(probe);
  return probe;
};

const placeOutline = (box: HTMLElement, x: number, y: number, w: number, h: number): void => {
  Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
};

const snapshot = (
  current: Overlay,
  state: LayoutState,
  frame: HTMLElement,
): DiagnosticsSnapshot => {
  const visual = window.visualViewport;
  const drawn = frame.getBoundingClientRect();
  return {
    build,
    // A new deploy's worker can take over while the page keeps running the
    // build it loaded, until NEW reloads it (pwa.ts).
    worker: isUpdateReady() ? `${worker}, newer build ready: NEW loads it` : worker,
    displayMode: displayMode(),
    userAgent: navigator.userAgent,
    readings: state.readings,
    visualViewport: visual
      ? {
          width: visual.width,
          height: visual.height,
          offsetLeft: visual.offsetLeft,
          offsetTop: visual.offsetTop,
          scale: visual.scale,
        }
      : null,
    screenAvail: { w: screen.availWidth, h: screen.availHeight },
    screenPosition: { x: window.screenX, y: window.screenY },
    orientation:
      screen.orientation?.type ??
      (matchMedia("(orientation: portrait)").matches ? "portrait" : "landscape"),
    dpr: window.devicePixelRatio || 1,
    units: {
      vh: current.units.vh.getBoundingClientRect().height,
      svh: current.units.svh.getBoundingClientRect().height,
      lvh: current.units.lvh.getBoundingClientRect().height,
      dvh: current.units.dvh.getBoundingClientRect().height,
    },
    stage: state.stage,
    fit: state.fit,
    frameDrawn: { x: drawn.x, y: drawn.y, w: drawn.width, h: drawn.height },
    fitLog: state.fitLog,
  };
};

let readState: (() => LayoutState) | null = null;
let frameElement: HTMLElement | null = null;

// Re-reads everything: on opening, then every second while open.
function refreshDiagnostics(): void {
  if (!overlay || !readState || !frameElement) return;
  const state = readState();
  const { readings, stage } = state;
  const { insets } = readings;
  overlay.text.textContent = formatDiagnostics(snapshot(overlay, state, frameElement));
  placeOutline(overlay.outlines.viewport, 0, 0, readings.fixedW, readings.fixedH);
  placeOutline(
    overlay.outlines.safe,
    insets.left,
    insets.top,
    readings.fixedW - insets.left - insets.right,
    readings.fixedH - insets.top - insets.bottom,
  );
  placeOutline(overlay.outlines.box, stage.box.x, stage.box.y, stage.box.w, stage.box.h);
}

export function isDiagnosticsOpen(): boolean {
  return overlay !== null;
}

export function closeDiagnostics(): void {
  if (!overlay) return;
  window.clearInterval(overlay.timer);
  overlay.panel.remove();
  for (const box of Object.values(overlay.outlines)) box.remove();
  for (const probe of Object.values(overlay.units)) probe.remove();
  overlay = null;
}

const copyText = async (current: Overlay): Promise<void> => {
  const text = current.text.textContent ?? "";
  try {
    await navigator.clipboard.writeText(text);
    current.copy.textContent = "COPIED";
  } catch {
    // No clipboard access: select the text, so it can be copied by hand.
    const range = document.createRange();
    range.selectNodeContents(current.text);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    current.copy.textContent = "SELECTED";
  }
};

/** Opens the overlay over the board. `state` fits the board and says how. */
export function openDiagnostics(state: () => LayoutState, frame: HTMLElement): void {
  closeDiagnostics();
  readState = state;
  frameElement = frame;
  const panel = element("div", { id: "diagnostics" });
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Layout diagnostics");
  const text = element("pre");
  const buttons = element("div", { className: "diagnostics-buttons" });
  const copy = element("button", { textContent: "COPY" });
  const close = element("button", { textContent: "CLOSE" });
  copy.type = "button";
  close.type = "button";
  buttons.append(copy, close);
  panel.append(text, buttons);
  document.body.append(panel);
  const current: Overlay = {
    panel,
    text,
    copy,
    outlines: {
      viewport: outline("VIEWPORT", "#d070d0", "top-right"),
      safe: outline("SAFE AREA", "#8cc8ec", "bottom-left"),
      box: outline("BOARD BOX", "#e8b860", "top-left"),
    },
    units: {
      vh: unitProbe("100vh"),
      svh: unitProbe("100svh"),
      lvh: unitProbe("100lvh"),
      dvh: unitProbe("100dvh"),
    },
    // Keeps the numbers live, e.g. while the phone is rotated.
    timer: window.setInterval(refreshDiagnostics, 1000),
  };
  overlay = current;
  copy.addEventListener("click", () => void copyText(current));
  close.addEventListener("click", closeDiagnostics);
  refreshDiagnostics();
  void checkWorker().then((result) => {
    worker = result;
    refreshDiagnostics();
  });
}
