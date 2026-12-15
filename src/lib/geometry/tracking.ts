import type { Corners } from "../../types/calibration";
import type { Size } from "./coordinateMapping";
import { validCorners } from "./homography";
import { CORNER_ORDER } from "./points";

// Reject jumps rather than following a different bright object. Ignore
// sub-pixel detector noise and keep the last good alignment on occlusion.
export function trackCorners(last: Corners, next: Corners | null, size: Size): Corners | null {
  if (!next) return null;
  let distance = 0;
  const smoothed = { ...last };
  for (const key of CORNER_ORDER) {
    const dx = next[key].x - last[key].x,
      dy = next[key].y - last[key].y;
    distance = Math.max(distance, Math.hypot(dx / size.width, dy / size.height));
    smoothed[key] = { x: last[key].x + dx * 0.35, y: last[key].y + dy * 0.35 };
  }
  if (distance > 0.12 || !validCorners(smoothed, size)) return null;
  return distance < 0.005 ? last : smoothed;
}
