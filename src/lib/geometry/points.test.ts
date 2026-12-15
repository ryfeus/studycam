import { createDefaultCorners } from "./points";

describe("createDefaultCorners", () => {
  it("returns a centered trapezoid inside the video bounds", () => {
    const corners = createDefaultCorners(1280, 720);

    expect(corners.topLeft.x).toBeGreaterThan(0);
    expect(corners.topLeft.y).toBeGreaterThan(0);
    expect(corners.topRight.x).toBeLessThan(1280);
    expect(corners.bottomRight.y).toBeLessThan(720);

    expect(corners.topLeft.x).toBeGreaterThan(corners.bottomLeft.x);
    expect(corners.topRight.x).toBeLessThan(corners.bottomRight.x);
    expect(corners.topLeft.y).toBeLessThan(corners.bottomLeft.y);

    const topCenter = (corners.topLeft.x + corners.topRight.x) / 2;
    const bottomCenter = (corners.bottomLeft.x + corners.bottomRight.x) / 2;

    expect(topCenter).toBeCloseTo(640, 6);
    expect(bottomCenter).toBeCloseTo(640, 6);
  });
});
