import type { Corners } from "../src/types/calibration";

// Source coordinates are continuous. Pixel (x, y) is sampled at (x+.5, y+.5).
// Vary the foreshortening, roll and position independently of detector settings.
export const scenarios = [
  "clear",
  "warm light",
  "bright strip",
  "sleeve",
  "shadow",
  "light wood",
  "artwork",
  "low contrast",
] as const;

export function deskScene(
  scenario: (typeof scenarios)[number],
  variant: number,
  width = 640,
  shift = ((variant % 4) - 1.5) * 0.026,
) {
  const height = Math.round((width * 9) / 16);
  const roll = ((variant % 5) - 2) * 0.014;
  const depth = Math.floor(variant / 4) * 0.027;
  const point = (x: number, y: number) => ({
    x: (x + shift) * width,
    y: (y + roll * (x - 0.5)) * height,
  });
  const corners: Corners = {
    topLeft: point(0.32 + depth, 0.14 + depth),
    topRight: point(0.67 - depth, 0.14 + depth),
    bottomRight: point(0.86, 0.74),
    bottomLeft: point(0.19, 0.74),
  };
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width - shift;
      const v = (y + 0.5) / height - roll * (u - 0.5);
      const t = (v - 0.14 - depth) / (0.6 - depth);
      const paper =
        t >= 0 &&
        t <= 1 &&
        u >= (0.32 + depth) * (1 - t) + 0.19 * t &&
        u <= (0.67 - depth) * (1 - t) + 0.86 * t;
      let r = 135,
        g = 90,
        b = 55;
      if (scenario === "light wood" && v < 0.49) {
        r = 215;
        g = 178;
        b = 137;
      }
      if (scenario === "bright strip" && u > 0.38 && u < 0.44 && t < 0) {
        r = 237;
        g = 226;
        b = 200;
      }
      if (paper) {
        r = 245;
        g = 231;
        b = 205;
        if (scenario === "warm light") {
          r = 240;
          g = 191;
          b = 116;
        }
        if (scenario === "shadow") {
          const light = 0.59 + 0.41 * Math.min(1, 4 * t);
          r *= light;
          g *= light;
          b *= light;
        }
        if (scenario === "artwork") {
          if (((u - 0.5) / 0.14) ** 2 + ((v - 0.38) / 0.16) ** 2 < 1) {
            r = 221;
            g = 80;
            b = 75;
          }
          if (u > 0.32 && u < 0.69 && ((v > 0.57 && v < 0.59) || (v > 0.21 && v < 0.24))) {
            r = 42;
            g = 38;
            b = 46;
          }
        }
      }
      if (scenario === "sleeve" && ((u - 0.91) / 0.17) ** 2 + ((v - 0.55) / 0.09) ** 2 < 1) {
        r = 215;
        g = 210;
        b = 200;
      }
      if (scenario === "low contrast") r = g = b = paper ? 244 : 220;
      const noise = ((x * 17 + y * 31 + variant) % 11) - 5;
      const i = 4 * (y * width + x);
      data[i] = r + noise;
      data[i + 1] = g + noise;
      data[i + 2] = b + noise;
      data[i + 3] = 255;
    }
  }
  return { image: { data, width, height }, corners };
}
