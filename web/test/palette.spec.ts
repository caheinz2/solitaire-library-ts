import { PALETTE } from "../src/palette";

// WCAG relative luminance and contrast of two #rrggbb colours.
const luminance = (hex: string): number => {
  const channel = (at: number): number => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};
const contrast = (a: string, b: string): number => {
  const [dark = 0, light = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

describe("button colours", () => {
  // Issue #72: a fainter label read as a smaller font.
  it("makes a disabled label stand out about as much as an enabled one", () => {
    const enabled = contrast(PALETTE.text, PALETTE.back);
    const disabled = contrast(PALETTE.textDisabled, PALETTE.slotDim);
    expect(disabled / enabled).toBeGreaterThan(0.9);
    expect(disabled / enabled).toBeLessThanOrEqual(1);
  });

  it("still dims a disabled button's face", () => {
    expect(luminance(PALETTE.slotDim)).toBeLessThan(luminance(PALETTE.back));
  });
});
