import {
  shouldEnterFullscreen,
  shouldExitFullscreen,
  shouldShowInstallTip,
} from "../src/fullscreen";
import type { FullscreenState, InstallTipState } from "../src/fullscreen";

// An Android phone on its side in Chrome.
const androidTab: FullscreenState = {
  enabled: true,
  active: false,
  standalone: false,
  landscape: true,
  touch: true,
  declined: false,
};

describe("shouldEnterFullscreen", () => {
  it("asks on a tap in an Android browser tab on its side", () => {
    expect(shouldEnterFullscreen(androidTab)).toBe(true);
  });

  it("doesn't ask upright, on a desktop, when installed, already full screen or unsupported", () => {
    expect(shouldEnterFullscreen({ ...androidTab, landscape: false })).toBe(false);
    expect(shouldEnterFullscreen({ ...androidTab, touch: false })).toBe(false);
    expect(shouldEnterFullscreen({ ...androidTab, standalone: true })).toBe(false);
    expect(shouldEnterFullscreen({ ...androidTab, active: true })).toBe(false);
    // iPhone Safari: no Fullscreen API for pages.
    expect(shouldEnterFullscreen({ ...androidTab, enabled: false })).toBe(false);
  });

  it("doesn't push a player who left full screen straight back in", () => {
    expect(shouldEnterFullscreen({ ...androidTab, declined: true })).toBe(false);
  });
});

describe("shouldExitFullscreen", () => {
  it("leaves the board's full screen when the phone turns upright", () => {
    expect(shouldExitFullscreen({ active: true, landscape: false }, true)).toBe(true);
    expect(shouldExitFullscreen({ active: true, landscape: true }, true)).toBe(false);
  });

  it("leaves alone a full screen the board didn't ask for", () => {
    expect(shouldExitFullscreen({ active: true, landscape: false }, false)).toBe(false);
  });
});

describe("shouldShowInstallTip", () => {
  const safariTab: InstallTipState = {
    fullscreenEnabled: false,
    ios: true,
    standalone: false,
    landscape: true,
    touch: true,
    shown: false,
  };

  it("suggests the home screen once, in an iPhone Safari tab on its side", () => {
    expect(shouldShowInstallTip(safariTab)).toBe(true);
    expect(shouldShowInstallTip({ ...safariTab, shown: true })).toBe(false);
  });

  it("stays quiet upright, when installed, off iOS and on a Mac", () => {
    expect(shouldShowInstallTip({ ...safariTab, landscape: false })).toBe(false);
    expect(shouldShowInstallTip({ ...safariTab, standalone: true })).toBe(false);
    expect(shouldShowInstallTip({ ...safariTab, ios: false })).toBe(false);
    expect(shouldShowInstallTip({ ...safariTab, touch: false })).toBe(false);
    // iPad Safari can go full screen itself: a tap there does instead.
    expect(shouldShowInstallTip({ ...safariTab, fullscreenEnabled: true })).toBe(false);
  });
});
