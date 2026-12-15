import { deskScene, scenarios } from "../../../tests/deskScenes";
import { findPage } from "./initialDetection";
import { CORNER_ORDER } from "./points";

// Box-filter a 1080p frame to the same search dimensions as the browser.
function halfSize(image: ReturnType<typeof deskScene>["image"]) {
  const width = image.width / 2,
    height = image.height / 2;
  const data = new Uint8ClampedArray(4 * width * height);
  const source = image.data;
  const stride = 4 * image.width;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * 2 * stride + x * 8;
      for (let c = 0; c < 3; c++) {
        const j = i + c;
        data[(y * width + x) * 4 + c] =
          (source[j] + source[j + 4] + source[j + stride] + source[j + stride + 4]) / 4;
      }
      data[(y * width + x) * 4 + 3] = 255;
    }
  }
  return { width, height, data };
}

function scene(mask: (x: number, y: number) => boolean, brightness = 240) {
  const width = 640,
    height = 360;
  const data = new Uint8ClampedArray(4 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data.fill(mask(x, y) ? brightness : 90, i, i + 3);
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

describe("initial paper detection", () => {
  it.each(scenarios)("finds the four real edges under %s", (scenario) => {
    let accepted = 0;
    for (let variant = 0; variant < 12; variant++) {
      const { image, corners } = deskScene(scenario, variant, 1920);
      const found = findPage(halfSize(image), () => image);
      if (!found) continue;
      for (const key of CORNER_ORDER) {
        const dx = found[key].x - corners[key].x;
        const dy = found[key].y - corners[key].y;
        expect(Math.hypot(dx, dy), `${scenario} ${variant}: ${key}`).toBeLessThan(10);
      }
      accepted++;
    }
    expect(accepted).toBeGreaterThanOrEqual(scenario === "clear" ? 12 : 11);
  });

  it.each([-0.25, 0.23])("extends visible sides to a clipped corner at shift %s", (shift) => {
    const { image, corners } = deskScene("artwork", 2, 1920, shift);
    const found = findPage(halfSize(image), () => image);
    expect(found).not.toBeNull();
    for (const key of CORNER_ORDER) {
      const dx = found![key].x - corners[key].x;
      const dy = found![key].y - corners[key].y;
      expect(Math.hypot(dx, dy), key).toBeLessThan(10);
    }
  });

  it("finds a far corner above the frame without treating the frame as an edge", () => {
    const found = findPage(scene((x, y) => x >= 130 && x < 510 && y >= (x - 230) * 0.3 && y < 310));
    expect(found?.topLeft.x).toBeCloseTo(130, 0);
    expect(Math.abs(found!.topLeft.y + 30)).toBeLessThan(2);
  });

  it("follows a lifted tip instead of extending the flat middle of the far edge", () => {
    const lifted = scene((x, y) => {
      const rise = Math.max(0, (x - 400) / 120) ** 2 * 9;
      return x >= 120 && x < 520 && y >= 75 - rise && y < 310;
    });
    const found = findPage(lifted);
    expect(found).not.toBeNull();
    expect(Math.abs(found!.topRight.y - 66)).toBeLessThan(3);
    expect(Math.abs(found!.topRight.x - 520)).toBeLessThan(2);
    expect(Math.abs(found!.topLeft.y - 75)).toBeLessThan(2);
  });

  it("keeps a dark printed rule near the corner inside the page", () => {
    const sheet = scene((x, y) => x >= 100 && x < 540 && y >= 60 && y < 300, 180);
    for (let y = 65; y < 68; y++) {
      for (let x = 110; x < 190; x++) {
        const i = 4 * (y * sheet.width + x);
        sheet.data.fill(15, i, i + 3);
      }
    }
    const found = findPage(sheet);
    expect(found).not.toBeNull();
    expect(Math.abs(found!.topLeft.y - 60)).toBeLessThan(2);
  });

  it("declines an entire missing side or a sliver too short to extrapolate", () => {
    expect(findPage(scene((x, y) => x > 200 && x < 450 && y > 50))).toBeNull();
    // The right edge exits after only a small part of its length.
    expect(
      findPage(scene((x, y) => x > 100 && y > 60 && y < 305 && x < 610 + (y - 60) / 2)),
    ).toBeNull();
  });

  it("rejects an estimate if source-resolution evidence disappears", () => {
    const coarse = scene((x, y) => x > 110 && y > 60 && y < 300 && x < 520 + (y - 60) * 0.75);
    expect(findPage(coarse)).not.toBeNull();
    expect(findPage(coarse, () => scene(() => false))).toBeNull();
  });

  it("declines low confidence and competing page outlines", () => {
    const ambiguous = scene(
      (x, y) => ((x > 35 && x < 260) || (x > 380 && x < 605)) && y > 40 && y < 330,
    );
    const original = vi.fn(() => ambiguous);
    expect(findPage(ambiguous, original)).toBeNull();
    expect(original).not.toHaveBeenCalled();
    expect(findPage(scene(() => false))).toBeNull();
    expect(
      findPage(
        scene(
          (x, y) => x > 180 && x < 490 && y > 95 && y < 290 && !(y < 200 && x < 350 && x > 200),
        ),
      ),
    ).toBeNull();
    expect(findPage(scene((x, y) => x > 200 && x < 450 && y > 50 && y < 300, 98))).toBeNull();
    expect(findPage(scene((x, y) => (x - 320) ** 2 + (y - 180) ** 2 < 130 ** 2))).toBeNull();
  });

  it("recognizes one rotated sheet even when edges belong to multiple direction groups", () => {
    const a = (38 * Math.PI) / 180;
    const result = findPage(
      scene((x, y) => {
        const u = x - 320,
          v = y - 180;
        return (
          Math.abs(u * Math.cos(a) + v * Math.sin(a)) < 110 &&
          Math.abs(v * Math.cos(a) - u * Math.sin(a)) < 135
        );
      }),
    );
    expect(result?.topLeft.y).toBeLessThan(10);
    expect(result?.topRight.x).toBeGreaterThan(480);
  });
});
