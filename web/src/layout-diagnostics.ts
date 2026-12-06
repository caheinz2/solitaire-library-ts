// The layout diagnostics overlay (STATS, then INFO): the readings the board
// was placed from, as text to screenshot or copy, with outlines of the
// viewport, the safe area and the board's box. An installed app has no URL
// bar or dev tools, so this is how a phone reports what it sees (issue #39).

import { formatDiagnostics } from "./diagnostics-report";
import type { DiagnosticsSnapshot, LayoutState } from "./diagnostics-report";
import type { Rect } from "./layout";
import { isUpdateReady } from "./pwa";
import { navigatorStandalone } from "./viewport-readings";

// One opening of the overlay.
type Overlay = {
  /** Fits the board afresh and says how (main.ts). */
  readonly state: () => LayoutState;
  readonly frame: HTMLElement;
  readonly panel: HTMLElement;
  readonly text: HTMLElement;
  readonly copy: HTMLButtonElement;
  readonly outlines: Readonly<Record<"viewport" | "safe" | "box", HTMLElement>>;
  readonly units: Readonly<Record<"vh" | "svh" | "lvh" | "dvh", HTMLElement>>;
  readonly opened: Readonly<{ before: Rect; after: Rect }>;
  readonly timer: number;
  worker: string;
};

let overlay: Overlay | null = null;

// The bundle's file name carries a hash of its content, so it names the build.
const build = new URL(import.meta.url).pathname.split("/").pop() ?? "unknown";

// What WebKit would take the status bar's colour from: the element at the
// top centre, 4px down. elementsFromPoint skips pointer-events: none (the
// outlines); the panel is left out by hand.
const topHit = (width: number): string => {
  const hit = document
    .elementsFromPoint(width / 2, 4)
    .find((candidate) => !candidate.closest("#diagnostics"));
  if (!hit) return "nothing";
  return hit.id ? `#${hit.id}` : hit.tagName.toLowerCase();
};

const stripState = (): DiagnosticsSnapshot["strip"] => {
  const strip = document.querySelector<HTMLElement>("#status-strip");
  if (!strip) return { display: "missing", height: 0 };
  return { display: getComputedStyle(strip).display, height: strip.getBoundingClientRect().height };
};

const displayMode = (): string =>
  ["fullscreen", "standalone", "minimal-ui", "browser"].find(
    (mode) => matchMedia(`(display-mode: ${mode})`).matches,
  ) ?? "unknown";

// Which service worker build serves the app: sw.js names its cache
// CACHE_PREFIX ("solitaire-") plus its version.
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

const rectOf = (target: HTMLElement): Rect => {
  const { x, y, width, height } = target.getBoundingClientRect();
  return { x, y, w: width, h: height };
};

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
  box.append(element("span", { textContent: label, className: corner }));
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

const snapshot = (current: Overlay, layout: LayoutState): DiagnosticsSnapshot => {
  const visual = window.visualViewport;
  return {
    build,
    // A new deploy's worker can take over while the page keeps running the
    // build it loaded, until NEW reloads it (pwa.ts).
    worker: isUpdateReady() ? `${current.worker}, newer build ready: NEW loads it` : current.worker,
    displayMode: displayMode(),
    navigatorStandalone: navigatorStandalone(),
    userAgent: navigator.userAgent,
    layout,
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
    frameDrawn: rectOf(current.frame),
    strip: stripState(),
    topHit: topHit(layout.readings.fixedW),
    opened: current.opened,
  };
};

// Fits the board again and re-reads everything: on opening, then every
// second while open.
const refresh = (current: Overlay): void => {
  const layout = current.state();
  const { readings, stage } = layout;
  const { insets } = readings;
  current.text.textContent = formatDiagnostics(snapshot(current, layout));
  placeOutline(current.outlines.viewport, 0, 0, readings.fixedW, readings.fixedH);
  placeOutline(
    current.outlines.safe,
    insets.left,
    insets.top,
    readings.fixedW - insets.left - insets.right,
    readings.fixedH - insets.top - insets.bottom,
  );
  placeOutline(current.outlines.box, stage.box.x, stage.box.y, stage.box.w, stage.box.h);
};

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
  // Fit once before anything else: if that moves the board, a fit had been
  // missed, and the overlay says so (the screenshot shows the board after).
  const before = rectOf(frame);
  state();
  const after = rectOf(frame);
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
    state,
    frame,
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
    opened: { before, after },
    // Keeps the numbers live, e.g. while the phone is rotated.
    timer: window.setInterval(() => refresh(current), 1000),
    worker: "checking",
  };
  overlay = current;
  copy.addEventListener("click", () => void copyText(current));
  close.addEventListener("click", closeDiagnostics);
  refresh(current);
  void checkWorker().then((result) => {
    current.worker = result;
    if (overlay === current) refresh(current);
  });
}
