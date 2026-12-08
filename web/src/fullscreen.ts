// Full screen on a phone on its side (issue #57). Pure decisions, so they can
// be unit tested; main.ts makes the calls.
//
// What browsers allow: Android's Chrome and Firefox offer the Fullscreen API
// to any page, but only from a tap or click. iPhone Safari doesn't offer it to
// pages at all (only to videos). An app added to the home screen already runs
// without browser bars on both, so in a Safari tab the board suggests that
// instead, once.

export type FullscreenState = Readonly<{
  /** document.fullscreenEnabled: the browser lets this page go full screen. */
  enabled: boolean;
  /** Something is full screen right now. */
  active: boolean;
  /** Launched from the home screen: no browser bars to hide. */
  standalone: boolean;
  /** The board is laid out for a screen on its side. */
  landscape: boolean;
  /** A touch screen (pointer: coarse): a phone or tablet, not a desktop,
      where going full screen on a click would only get in the way. */
  touch: boolean;
  /** The player left full screen while still on its side, so a tap doesn't
      put them straight back. Cleared when the board turns upright. */
  declined: boolean;
}>;

/** On a tap: whether to ask for full screen. */
export const shouldEnterFullscreen = (state: FullscreenState): boolean =>
  state.enabled &&
  !state.active &&
  !state.standalone &&
  state.landscape &&
  state.touch &&
  !state.declined;

/** After a fit: whether to leave a full screen the board asked for, because
    the phone was turned upright, where the browser's bars cost little. */
export const shouldExitFullscreen = (
  state: Pick<FullscreenState, "active" | "landscape">,
  enteredByBoard: boolean,
): boolean => state.active && enteredByBoard && !state.landscape;

export type InstallTipState = Readonly<{
  /** document.fullscreenEnabled: iPadOS Safari offers full screen itself. */
  fullscreenEnabled: boolean;
  ios: boolean;
  standalone: boolean;
  landscape: boolean;
  touch: boolean;
  /** Shown before, in this browser. */
  shown: boolean;
}>;

/** Whether to suggest adding the game to the home screen: in a Safari tab on
    an iPhone or iPad on its side, where the browser's bars take the most
    room and there's no other way to full screen (an iPad's Safari has one),
    and only once. */
export const shouldShowInstallTip = (state: InstallTipState): boolean =>
  !state.fullscreenEnabled &&
  state.ios &&
  !state.standalone &&
  state.landscape &&
  state.touch &&
  !state.shown;

export const INSTALL_TIP = "ADD TO HOME SCREEN FOR FULL SCREEN";
