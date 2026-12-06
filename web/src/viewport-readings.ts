// Measures what viewport-fit.ts needs from the page: the viewport fixed
// elements are laid out in, the safe-area insets, and what kind of launch
// this is.

import type { ViewportReadings } from "./viewport-fit";

const px = (value: string): number => Number.parseFloat(value) || 0;

/** iOS's own "launched from the home screen" flag; undefined elsewhere. */
export const navigatorStandalone = (): boolean | undefined =>
  (navigator as Navigator & { standalone?: boolean }).standalone;

const isStandalone = (): boolean =>
  matchMedia("(display-mode: standalone)").matches ||
  matchMedia("(display-mode: fullscreen)").matches ||
  // For any iOS version that misses the media query.
  navigatorStandalone() === true;

// iOS and iPadOS, where every browser is WebKit: nothing else supports this.
const isIOS = (): boolean => CSS.supports("-webkit-touch-callout", "none");

/**
 * Reads the page. `probe` is #viewport-probe: fixed with inset 0, so its box
 * is the viewport fixed elements use, and padded by env(safe-area-inset-*),
 * so its padding is the insets in px.
 */
export const readViewport = (probe: HTMLElement): ViewportReadings => {
  const box = probe.getBoundingClientRect();
  const style = getComputedStyle(probe);
  const root = document.documentElement;
  // innerWidth/innerHeight follow what's visible under pinch zoom, and a
  // browser could shrink them for the on-screen keyboard while the deal number
  // is typed (Chrome doesn't by default; one that resizes the whole page
  // shrinks the other readings too, so this can't help there). The board
  // shouldn't shrink for either, so 0 marks them as unavailable then.
  const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
  const typing = document.activeElement instanceof HTMLInputElement;
  const visibleOnly = zoomed || typing;
  return {
    fixedW: box.width,
    fixedH: box.height,
    clientW: root.clientWidth,
    clientH: root.clientHeight,
    innerW: visibleOnly ? 0 : window.innerWidth,
    innerH: visibleOnly ? 0 : window.innerHeight,
    screenW: screen.width,
    screenH: screen.height,
    insets: {
      top: px(style.paddingTop),
      right: px(style.paddingRight),
      bottom: px(style.paddingBottom),
      left: px(style.paddingLeft),
    },
    standalone: isStandalone(),
    ios: isIOS(),
  };
};
