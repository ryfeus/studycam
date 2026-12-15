import type { CornerKey, Corners, Point } from "../../types/calibration";
import type { Size } from "./coordinateMapping";

export const CORNER_ORDER: CornerKey[] = [
  "topLeft",
  "topRight",
  "bottomRight",
  "bottomLeft",
];

// Bound extrapolation without clipping the actual intersection to the video.
export const cornerMargin = 0.25;

export function outsideFrame({ x, y }: Point, { width, height }: Size) {
  return x < 0 || x > width || y < 0 || y > height;
}

export function clampCorner(point: Point, { width, height }: Size): Point {
  return {
    x: Math.min(Math.max(point.x, -width * cornerMargin), width * (1 + cornerMargin)),
    y: Math.min(Math.max(point.y, -height * cornerMargin), height * (1 + cornerMargin)),
  };
}

export function updateCorner(
  corners: Corners,
  cornerKey: CornerKey,
  point: Point,
): Corners {
  return {
    ...corners,
    [cornerKey]: point,
  };
}

export function createDefaultCorners(
  videoWidth: number,
  videoHeight: number,
): Corners {
  const topY = videoHeight * 0.18;
  const bottomY = videoHeight * 0.84;
  const topInset = videoWidth * 0.32;
  const bottomInset = videoWidth * 0.18;

  return {
    topLeft: { x: topInset, y: topY },
    topRight: { x: videoWidth - topInset, y: topY },
    bottomRight: { x: videoWidth - bottomInset, y: bottomY },
    bottomLeft: { x: bottomInset, y: bottomY },
  };
}
