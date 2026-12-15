import { detectPaper } from "./detectPaper";
import { trackCorners } from "./tracking";
import { createDefaultCorners } from "./points";

const size = { width: 1000, height: 800 };

function scene(mask: (x: number, y: number) => boolean, brightness = 240) {
  const pixels = new Uint8ClampedArray(100 * 80 * 4);
  for (let y = 0; y < 80; y++) {
    for (let x = 0; x < 100; x++) {
      const offset = (y * 100 + x) * 4;
      pixels.fill(mask(x, y) ? brightness : 90, offset, offset + 3);
      pixels[offset + 3] = 255;
    }
  }
  return detectPaper(pixels, 100, 80, size);
}

describe("assisted calibration", () => {
  it("maps the edges of a skewed page with dark writing back to source pixels", () => {
    const corners = scene(
      (x, y) =>
        y >= 10 &&
        y <= 70 &&
        Math.abs(x - 50) <= 17 + (y - 10) / 4 &&
        !(y > 20 && y < 40 && x > 32 && x < 68),
    );
    expect(corners).toEqual({
      topLeft: { x: 335, y: 105 },
      topRight: { x: 675, y: 105 },
      bottomLeft: { x: 185, y: 705 },
      bottomRight: { x: 825, y: 705 },
    });
  });

  it("rejects blank frames, clipped pages, small objects, low contrast and circles", () => {
    expect(scene(() => false)).toBeNull();
    expect(scene((x, y) => x >= 20 && y > 10 && y < 70)).toBeNull();
    expect(scene((x, y) => x > 40 && x < 60 && y > 30 && y < 50)).toBeNull();
    expect(scene((x, y) => x > 20 && x < 80 && y > 10 && y < 70, 98)).toBeNull();
    expect(scene((x, y) => (x - 50) ** 2 + (y - 40) ** 2 < 30 ** 2)).toBeNull();
  });

  it("smooths motion, ignores jitter and declines lost pages or large jumps", () => {
    const last = createDefaultCorners(size.width, size.height);
    const offset = (dx: number) => ({ ...last, topLeft: { ...last.topLeft, x: last.topLeft.x + dx } });
    expect(trackCorners(last, offset(2), size)).toBe(last);
    expect(trackCorners(last, offset(50), size)?.topLeft.x).toBeCloseTo(last.topLeft.x + 17.5);
    expect(trackCorners(last, offset(200), size)).toBeNull();
    expect(trackCorners(last, null, size)).toBeNull();
  });
});
