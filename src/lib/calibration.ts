import type { Calibration, Adjustments, Paper } from "../types/calibration";
import type { Size } from "./geometry/coordinateMapping";
import { createDefaultCorners } from "./geometry/points";
import { validCorners } from "./geometry/homography";

export const sampleSize = { width: 1672, height: 941 };
// Stay just inside the paper so the slightly bowed right edge doesn't expose the desk.
export const sampleCorners = {
  topLeft: { x: 535, y: 112 },
  topRight: { x: 1128, y: 111 },
  bottomRight: { x: 1418, y: 701 },
  bottomLeft: { x: 300, y: 701 },
};
export const ratios: Record<Paper, number> = { Letter: 8.5 / 11, A4: 210 / 297, Square: 1 };
export const neutral: Adjustments = {
  brightness: 0,
  contrast: 0,
  sharpen: 0,
  filter: "color",
  threshold: 60,
};

export function outputSize({ paper, rotation }: Calibration, longSide: number): Size {
  const shortSide = Math.round(ratios[paper] * longSide);
  return rotation % 180 === 0
    ? { width: shortSide, height: longSide }
    : { width: longSide, height: shortSide };
}

export function defaultCorners(size: Size, camera: boolean) {
  return camera ? createDefaultCorners(size.width, size.height) : sampleCorners;
}

// Only restore settings for a matching camera and resolution. Sample use is
// ephemeral so it never overwrites or inherits webcam calibration.
export function loadCalibration(size: Size, key: string | null): Calibration {
  if (key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      if (
        saved?.corners &&
        validCorners(saved.corners, size) &&
        Object.hasOwn(ratios, saved.paper) &&
        typeof saved.paper === "string" &&
        [0, 90, 180, 270].includes(saved.rotation) &&
        typeof saved.mirrored === "boolean"
      ) {
        return saved;
      }
    } catch {
      /* Invalid data or disabled storage. */
    }
  }
  return { corners: defaultCorners(size, Boolean(key)), paper: "Letter", rotation: 180, mirrored: false };
}

export function saveCalibration(key: string | null, calibration: Calibration) {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(calibration));
  } catch {
    /* Calibration remains usable in private browsing. */
  }
}
