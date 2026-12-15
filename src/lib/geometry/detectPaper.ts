import type { Corners, Frame, Point } from "../../types/calibration";
import type { Size } from "./coordinateMapping";
import { validCorners } from "./homography";

// Split bright, neutral paper from darker or more saturated desk pixels.
// Otsu's criterion selects a cut based on this frame's lighting.
function threshold(values: Uint8Array) {
  const counts = new Uint32Array(256);
  let sum = 0;
  for (const value of values) {
    counts[value]++;
    sum += value;
  }
  let best = 0,
    cut = 255,
    lower = 0,
    total = 0;
  for (let i = 0; i < counts.length; ++i) {
    lower += counts[i];
    total += counts[i] * i;
    if (!lower || lower === values.length) continue;
    const upper = values.length - lower;
    const contrast = (sum - total) / upper - total / lower;
    const score = lower * upper * contrast ** 2;
    if (score > best && contrast > 16) {
      best = score;
      cut = i;
    }
  }
  return cut;
}

function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
}

// The leftmost and rightmost pixels of each row suffice for a convex hull.
function hull(points: Point[]) {
  const half = (rows: Point[]) => {
    const chain: Point[] = [];
    for (const p of rows) {
      while (chain.length > 1 && cross(chain[chain.length - 2], chain[chain.length - 1], p) <= 0) {
        chain.pop();
      }
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  return [...half(points), ...half(points.reverse())];
}

function area(points: Point[]) {
  return (
    points.reduce((sum, p, i) => {
      const next = points[(i + 1) % points.length];
      return sum + p.x * next.y - p.y * next.x;
    }, 0) / 2
  );
}

function approximate(points: Point[]) {
  const polygon = hull(points);
  const original = area(polygon);
  // Remove the least significant bend each time. A circle or ragged region
  // loses too much area in this step to qualify as a sheet.
  while (polygon.length > 4) {
    const n = polygon.length;
    const loss = polygon.map((p, i) => cross(polygon[(i + n - 1) % n], p, polygon[(i + 1) % n]));
    polygon.splice(loss.indexOf(Math.min(...loss)), 1);
  }
  if (polygon.length !== 4 || area(polygon) < original * 0.91) return null;
  const first = polygon.reduce((a, b) => (a.x + a.y < b.x + b.y ? a : b));
  const index = polygon.indexOf(first);
  const [topLeft, topRight, bottomRight, bottomLeft] = [
    ...polygon.slice(index),
    ...polygon.slice(0, index),
  ];
  return { topLeft, topRight, bottomRight, bottomLeft };
}

export function detectPaper(data: Uint8ClampedArray, width: number, height: number, size: Size) {
  const count = width * height;
  const tones = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    tones[i] = Math.min(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
  }
  const cut = threshold(tones);
  const queue = new Int32Array(count);
  let best: Corners | null = null;
  let bestCount = count * 0.055;
  for (let start = 0; start < count; start++) {
    if (tones[start] <= cut) continue;
    let length = 0;
    function visit(i: number) {
      if (tones[i] <= cut) return;
      tones[i] = 0;
      queue[length++] = i;
    }
    visit(start);
    let border = false;
    for (let index = 0; index < length; index++) {
      const i = queue[index],
        x = i % width;
      if (x === 0 || x === width - 1 || i < width || i >= count - width) border = true;
      if (x > 0) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (i >= width) visit(i - width);
      if (i < count - width) visit(i + width);
    }
    if (border || length <= bestCount) continue;
    const left = new Int32Array(height).fill(width),
      right = new Int32Array(height).fill(-1);
    for (let j = 0; j < length; j++) {
      const x = queue[j] % width,
        y = Math.floor(queue[j] / width);
      left[y] = Math.min(left[y], x);
      right[y] = Math.max(right[y], x);
    }
    const rows: Point[] = [];
    for (let y = 0; y < height; y++) {
      if (left[y] > right[y]) continue;
      for (const x of [left[y], right[y]]) {
        rows.push({ x: ((x + 0.5) * size.width) / width, y: ((y + 0.5) * size.height) / height });
      }
    }
    const corners = approximate(rows);
    if (!corners || !validCorners(corners, size)) continue;
    const fraction = area(Object.values(corners)) / (size.width * size.height);
    if (fraction < 0.085 || length < 0.45 * fraction * count) continue;
    bestCount = length;
    best = corners;
  }
  return best;
}

export function createDetector(size: Size) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 360 / Math.max(size.width, size.height));
  const width = (canvas.width = Math.round(size.width * scale));
  const height = (canvas.height = Math.round(size.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return (source: Frame) => {
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, width, height);
    return detectPaper(ctx.getImageData(0, 0, width, height).data, width, height, size);
  };
}
