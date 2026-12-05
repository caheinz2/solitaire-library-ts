// Measures what viewport-fit.ts needs from the page: the viewport fixed
// elements are laid out in, the safe-area insets, and what kind of launch
// this is.

import type { Insets, ViewportReadings } from "./viewport-fit";

/** Values a browser test can force to stand in for an iPhone (dev builds only). */
export type ViewportOverrides = Partial<
  Readonly<{ insets: Insets; standalone: boolean; ios: boolean }>
>;

const px = (value: string): number => Number.parseFloat(value) || 0;

export const isStandalone = (): boolean =>
  matchMedia("(display-mode: standalone)").matches ||
  matchMedia("(display-mode: fullscreen)").matches ||
  // iOS's own flag, for any version that misses the media query.
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

// iOS and iPadOS, where every browser is WebKit: nothing else supports this.
export const isIOS = (): boolean => CSS.supports("-webkit-touch-callout", "none");

/**
 * Reads the page. `probe` is #viewport-probe: fixed with inset 0, so its box
 * is the viewport fixed elements use, and padded by env(safe-area-inset-*),
 * so its padding is the insets in px.
 */
export const readViewport = (
  probe: HTMLElement,
  overrides: ViewportOverrides = {},
): ViewportReadings => {
  const box = probe.getBoundingClientRect();
  const style = getComputedStyle(probe);
  const root = document.documentElement;
  // Pinch zoom shrinks innerWidth/innerHeight to the zoomed-in part of the
  // page; the board shouldn't shrink with it. 0 marks them as unavailable.
  const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
  return {
    fixedW: box.width,
    fixedH: box.height,
    clientW: root.clientWidth,
    clientH: root.clientHeight,
    innerW: zoomed ? 0 : window.innerWidth,
    innerH: zoomed ? 0 : window.innerHeight,
    screenW: screen.width,
    screenH: screen.height,
    insets: overrides.insets ?? {
      top: px(style.paddingTop),
      right: px(style.paddingRight),
      bottom: px(style.paddingBottom),
      left: px(style.paddingLeft),
    },
    standalone: overrides.standalone ?? isStandalone(),
    ios: overrides.ios ?? isIOS(),
  };
};
