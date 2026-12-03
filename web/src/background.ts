import { SCREEN_W } from "./layout";
import { PALETTE } from "./palette";

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Ordered-dither felt lit by a soft lamp from the upper left.
export const buildBackground = (SCREEN_H: number): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.width = SCREEN_W;
  canvas.height = SCREEN_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return canvas;
  }

  const tones = [PALETTE.void, PALETTE.feltDark, PALETTE.felt, PALETTE.feltLight];
  const lampX = SCREEN_W * 0.18;
  const lampY = -SCREEN_H * 0.1;
  const reach = Math.hypot(SCREEN_W, SCREEN_H) * 0.95;

  for (let y = 0; y < SCREEN_H; y += 1) {
    for (let x = 0; x < SCREEN_W; x += 1) {
      const distance = Math.hypot(x - lampX, (y - lampY) * 1.1) / reach;
      const light = Math.max(0, 1 - distance) * (tones.length - 1.05) + 0.6;
      const threshold = ((BAYER_4[(y % 4) * 4 + (x % 4)] ?? 0) + 0.5) / 16;
      const tone = Math.min(
        tones.length - 1,
        Math.floor(light) + (light % 1 > threshold ? 1 : 0),
      );
      ctx.fillStyle = tones[tone] ?? PALETTE.felt;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  return canvas;
};
