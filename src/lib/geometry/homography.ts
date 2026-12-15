import type { Corners, Rotation } from "../../types/calibration";
import type { Size } from "./coordinateMapping";
import { naturalVideoPointToNormalizedPoint } from "./coordinateMapping";
import { CORNER_ORDER, cornerMargin } from "./points";

// Every turn must be clockwise in image coordinates. A small area floor
// prevents near-collinear points from producing unstable perspective divides.
export function validCorners(corners: Corners, size: Size) {
  const points = CORNER_ORDER.map((key) => corners[key]);
  if (
    !points.every(
      (p) =>
        p &&
        p.x >= -size.width * cornerMargin &&
        p.x <= size.width * (1 + cornerMargin) &&
        p.y >= -size.height * cornerMargin &&
        p.y <= size.height * (1 + cornerMargin) &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y),
    )
  )
    return false;

  // A convex page entirely beyond one edge cannot show any camera pixels.
  if (
    points.every((p) => p.x <= 0) ||
    points.every((p) => p.x >= size.width) ||
    points.every((p) => p.y <= 0) ||
    points.every((p) => p.y >= size.height)
  ) return false;

  return points.every((a, i) => {
    const b = points[(i + 1) % 4],
      c = points[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    return cross > 0.001 * size.width * size.height;
  });
}

// Map the unit output rectangle directly into normalized source coordinates.
// The result is column-major for WebGL. Solving in this direction avoids a
// matrix inversion, and rotating the correspondence keeps exports identical.
export function pageToSource(corners: Corners, size: Size, rotation: Rotation) {
  if (!validCorners(corners, size)) throw new Error("Select four distinct corners in order.");
  const start = 4 - rotation / 90;
  const [a, b, c, d] = CORNER_ORDER.map((_, i) =>
    naturalVideoPointToNormalizedPoint(corners[CORNER_ORDER[(start + i) % 4]], size),
  );

  const bx = b.x - c.x,
    by = b.y - c.y;
  const dx = d.x - c.x,
    dy = d.y - c.y;
  const sx = a.x - b.x + c.x - d.x,
    sy = a.y - b.y + c.y - d.y;
  const det = bx * dy - by * dx;
  const u = (sx * dy - sy * dx) / det;
  const v = (bx * sy - by * sx) / det;

  return new Float32Array([
    b.x - a.x + u * b.x,
    b.y - a.y + u * b.y,
    u,
    d.x - a.x + v * d.x,
    d.y - a.y + v * d.y,
    v,
    a.x,
    a.y,
    1,
  ]);
}
