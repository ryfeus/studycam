import type { Point } from "../../types/calibration";
import type { Size } from "./coordinateMapping";

export type GrayImage = Size & { pixels: Float32Array };

// Unit normal points into the sheet. A point p lies on the line when n·p = rho.
export type Line = Point & { rho: number };

export function intersect(a: Line, b: Line): Point | null {
  const det = a.x * b.y - a.y * b.x;
  // Require a clockwise turn and avoid unstable intersections at grazing angles.
  if (det < 0.26) return null;
  return { x: (b.y * a.rho - a.y * b.rho) / det, y: (a.x * b.rho - b.x * a.rho) / det };
}

const angles = Array.from({ length: 360 }, (_, degree) => {
  const radians = (degree * Math.PI) / 180;
  return { x: Math.cos(radians), y: Math.sin(radians) };
});

// A separable 3x3 Gaussian followed by a Sobel derivative. Thin each edge
// along its dominant gradient axis so wide blurred borders do not vote twice.
function gradients({ pixels, width, height }: GrayImage) {
  const row = new Float32Array(pixels.length);
  const smooth = new Float32Array(pixels.length);
  for (let i = 1; i < pixels.length - 1; i++) {
    row[i] = (pixels[i - 1] + 2 * pixels[i] + pixels[i + 1]) / 4;
  }
  for (let i = width; i < pixels.length - width; i++) {
    smooth[i] = (row[i - width] + 2 * row[i] + row[i + width]) / 4;
  }
  const gx = new Float32Array(pixels.length);
  const gy = new Float32Array(pixels.length);
  const strength = new Float32Array(pixels.length);
  for (let y = 2; y < height - 2; y++) {
    for (let i = y * width + 2; i < (y + 1) * width - 2; i++) {
      const a = smooth[i + width + 1] - smooth[i - width - 1];
      const b = smooth[i - width + 1] - smooth[i + width - 1];
      gx[i] = a + b + 2 * (smooth[i + 1] - smooth[i - 1]);
      gy[i] = a - b + 2 * (smooth[i + width] - smooth[i - width]);
      strength[i] = Math.abs(gx[i]) + Math.abs(gy[i]);
    }
  }
  return { gx, gy, strength };
}

// A directed Hough transform. Each edge votes only near its measured
// normal. Centering the coordinates reduces the size of the accumulator.
export function pageLines(image: GrayImage) {
  const { width, height } = image;
  const { gx, gy, strength } = gradients(image);
  const bin = Math.max(1, Math.max(width, height) / 500);
  const offset = Math.ceil(Math.hypot(width, height) / (2 * bin)) + 1;
  const stride = 2 * offset + 1;
  const votes = new Float32Array(stride * angles.length);
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      const step = Math.abs(gx[i]) > Math.abs(gy[i]) ? 1 : width;
      if (strength[i] < 32 || strength[i] < strength[i - step] || strength[i] <= strength[i + step])
        continue;
      const angle = Math.round((Math.atan2(gy[i], gx[i]) * 180) / Math.PI);
      const u = (x + 0.5 - width / 2) / bin,
        v = (y + 0.5 - height / 2) / bin;
      // Cap the influence of high contrast printed strokes.
      const weight = Math.min(1, strength[i] / 80);
      for (let j = angle - 12; j <= angle + 12; j++) {
        const k = (j + 360) % 360;
        const n = angles[k];
        const rho = Math.round(u * n.x + v * n.y);
        votes[k * stride + offset + rho] += weight;
      }
    }
  }

  const peaks: (Line & { votes: number })[] = [];
  const minVotes = Math.max(10, Math.min(width, height) * 0.05);
  for (let i = 0; i < votes.length; i++) {
    if (votes[i] < minVotes || votes[i] < votes[i - 1] || votes[i] <= votes[i + 1]) continue;
    const n = angles[Math.floor(i / stride)];
    const rho = ((i % stride) - offset) * bin + (n.x * width + n.y * height) / 2;
    peaks.push({ ...n, rho, votes: votes[i] });
  }
  peaks.sort((a, b) => b.votes - a.votes);

  // Allow overlap between directions for strong perspective and camera roll.
  // Bound the search even on textured backgrounds with hundreds of peaks.
  return [90, 180, 270, 0].map((degree) => {
    const axis = angles[degree];
    const lines: Line[] = [];
    for (const p of peaks) {
      if (axis.x * p.x + axis.y * p.y < 0.5) continue;
      if (
        lines.some(
          (l) =>
            l.x * p.x + l.y * p.y > 0.998 &&
            Math.abs(l.rho - p.rho - ((l.x - p.x) * width + (l.y - p.y) * height) / 2) < 5 * bin,
        )
      )
        continue;
      lines.push(p);
      if (lines.length === 8) break;
    }
    return lines;
  });
}
