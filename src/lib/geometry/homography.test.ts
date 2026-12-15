import { pageToSource, validCorners } from "./homography";
import { CORNER_ORDER, createDefaultCorners } from "./points";
import {
  loadCalibration,
  outputSize,
  sampleCorners,
  sampleSize,
  saveCalibration,
} from "../calibration";

function project(m: Float32Array, x: number, y: number) {
  const w = x * m[2] + y * m[5] + m[8];
  return { x: (x * m[0] + y * m[3] + m[6]) / w, y: (x * m[1] + y * m[4] + m[7]) / w };
}

const unit = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

describe("page projection", () => {
  it.each([0, 90, 180, 270] as const)("maps all page corners after rotating %i°", (rotation) => {
    const matrix = pageToSource(sampleCorners, sampleSize, rotation);
    unit.forEach(([x, y], i) => {
      const point = project(matrix, x, y);
      const expected = sampleCorners[CORNER_ORDER[(i + 4 - rotation / 90) % 4]];
      expect(point.x * sampleSize.width).toBeCloseTo(expected.x, 3);
      expect(point.y * sampleSize.height).toBeCloseTo(expected.y, 3);
    });
  });
  it("finds the intersection of diagonals, including perspective division", () => {
    const corners = createDefaultCorners(100, 100);
    const m = pageToSource(corners, { width: 100, height: 100 }, 0);
    const center = project(m, 0.5, 0.5);
    expect(center.x).toBeCloseTo(0.5);
    expect(center.y).toBeCloseTo((18 + (66 * 36) / (36 + 64)) / 100, 6);
  });
  it("projects and restores a corner beyond the frame without clipping its coordinates", () => {
    const corners = { ...sampleCorners, bottomRight: { x: sampleSize.width * 1.15, y: 700 } };
    const m = pageToSource(corners, sampleSize, 180);
    expect(project(m, 0, 0).x).toBeCloseTo(1.15);
    const key = "partial-page";
    const saved = { ...loadCalibration(sampleSize, null), corners };
    saveCalibration(key, saved);
    expect(loadCalibration(sampleSize, key)).toEqual(saved);
    localStorage.removeItem(key);
  });
  it("rejects collapsed, crossed, excessively distant and non-finite coordinates", () => {
    for (const point of [
      sampleCorners.topRight,
      { x: 1120, y: 900 },
      { x: -sampleSize.width / 4 - 1, y: 0 },
      { x: NaN, y: 0 },
    ]) {
      const next = { ...sampleCorners, topLeft: point };
      expect(validCorners(next, sampleSize)).toBe(false);
      expect(() => pageToSource(next, sampleSize, 0)).toThrow();
    }
  });
  it("starts the sample and uncalibrated cameras with a half turn", () => {
    expect(loadCalibration(sampleSize, null).rotation).toBe(180);
    expect(loadCalibration(sampleSize, "new-camera").rotation).toBe(180);
  });
  it("persists only valid calibrations and swaps dimensions for landscape", () => {
    const key = "test-settings";
    const saved = { ...loadCalibration(sampleSize, null), rotation: 90 as const };
    saveCalibration(key, saved);
    expect(loadCalibration(sampleSize, key)).toEqual(saved);
    expect(outputSize(saved, 1100)).toEqual({ width: 1100, height: 850 });
    for (const malformed of ["{", "null", "{}", JSON.stringify({ ...saved, rotation: 45 })]) {
      localStorage.setItem(key, malformed);
      expect(loadCalibration(sampleSize, key).rotation).toBe(180);
    }
    localStorage.removeItem(key);
  });
});
