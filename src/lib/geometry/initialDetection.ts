import type { Corners, Frame, Point } from "../../types/calibration";
import type { Size } from "./coordinateMapping";
import { detectPaper } from "./detectPaper";
import { validCorners } from "./homography";
import { intersect, pageLines, type GrayImage, type Line } from "./pageLines";
import { CORNER_ORDER, outsideFrame } from "./points";

type Raster = Size & { data: Uint8ClampedArray };
type Candidate = { corners: Corners; score: number };
const samples = 48;

function gray({ data, width, height }: Raster): GrayImage {
  const pixels = new Float32Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    const j = i * 4;
    pixels[i] = (data[j] + 2 * data[j + 1] + data[j + 2]) * 0.25;
  }
  return { pixels, width, height };
}

// Sample perpendicular to a proposed edge in continuous image coordinates.
// Missing samples must never create an artificial edge at the frame boundary.
function sample({ pixels, width, height }: GrayImage, x: number, y: number) {
  x -= 0.5;
  y -= 0.5;
  if (x < 0 || y < 0 || x >= width - 1 || y >= height - 1) return NaN;
  const i = Math.floor(x) + Math.floor(y) * width;
  const u = x % 1,
    v = y % 1;
  return (
    (pixels[i] * (1 - u) + pixels[i + 1] * u) * (1 - v) +
    (pixels[i + width] * (1 - u) + pixels[i + width + 1] * u) * v
  );
}

function fromLines(top: Line, right: Line, bottom: Line, left: Line): Corners | null {
  const topLeft = intersect(left, top);
  const topRight = intersect(top, right);
  const bottomRight = intersect(right, bottom);
  const bottomLeft = intersect(bottom, left);
  if (!topLeft || !topRight || !bottomRight || !bottomLeft) return null;
  return { topLeft, topRight, bottomRight, bottomLeft };
}

// A page must be brighter on the inside along each side. Testing beyond
// the immediate edge prevents a thin printed rule from acting as a border.
function scorePage(image: GrayImage, corners: Corners) {
  if (!validCorners(corners, image)) return 0;
  const points = CORNER_ORDER.map((key) => corners[key]);
  const short = Math.min(image.width, image.height);
  const radius = Math.max(3, Math.max(image.width, image.height) * 0.006);
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const a = points[i],
      b = points[(i + 1) % 4];
    if (Math.hypot(a.x - b.x, a.y - b.y) < short * 0.12) return 0;
    area += a.x * b.y - a.y * b.x;
  }
  const fraction = area / (2 * image.width * image.height);
  if (fraction < 0.085) return 0;

  let total = 0,
    weakest = 1,
    contrast = 0;
  for (let i = 0; i < 4; i++) {
    const a = points[i],
      b = points[(i + 1) % 4];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const scale = radius / Math.hypot(dx, dy);
    const nx = -dy * scale,
      ny = dx * scale;
    let hits = 0,
      visible = 0;
    for (let j = 0; j < samples; j++) {
      const t = (j + 0.5) / samples;
      const x = a.x + t * dx,
        y = a.y + t * dy;
      const inside = sample(image, x + nx, y + ny);
      const outside = sample(image, x - nx, y - ny);
      if (!Number.isFinite(inside) || !Number.isFinite(outside)) continue;
      visible++;
      const beyond = sample(image, x - 3.5 * nx, y - 3.5 * ny);
      const difference = inside - Math.max(outside, Number.isFinite(beyond) ? beyond : outside);
      if (difference >= 14) {
        hits++;
        contrast += Math.min(1, difference / 65);
      }
    }
    // A clipped tip is recoverable only if each side has a substantial
    // visible segment with real camera pixels on both sides of the line.
    if (visible < samples * 0.4) return 0;
    const support = hits / visible;
    if (support < 0.57) return 0;
    weakest = Math.min(weakest, support);
    total += support;
  }
  if (total / 4 < 0.74) return 0;
  return (
    0.45 * (total / 4) +
    0.2 * weakest +
    (0.15 * contrast) / (4 * samples) +
    0.2 * Math.sqrt(fraction)
  );
}

// Fit the normal offset as a linear function of distance along the side.
// Discard outlying samples (fingers, drawings, shadows) between fits.
function fitSide(image: GrayImage, a: Point, b: Point, radius: number, local = false): Line | null {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const nx = -dy / length,
    ny = dx / length;
  let offsets: Point[] = [];
  let visible = 0;
  for (let i = 0; i < samples; i++) {
    const t = (i + 0.5) / samples;
    const x = a.x + dx * t,
      y = a.y + dy * t;
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
    visible++;
    let strongest = 0,
      peak = 0,
      sum = 0,
      weight = 0;
    for (let d = -radius; d <= radius; d++) {
      const edge =
        sample(image, x + nx * (d + 1), y + ny * (d + 1)) -
        sample(image, x + nx * (d - 1), y + ny * (d - 1));
      if (!(edge > 5)) continue;
      if (local) {
        // A printed rule has bright paper just outside it. Reject that peak,
        // then favor a bright interior to separate a lifted tip from its shadow.
        if (edge < 9) continue;
        const inside = sample(image, x + nx * (d + 3), y + ny * (d + 3));
        const outer = d - radius * 0.5;
        const beyond = sample(image, x + nx * outer, y + ny * outer);
        if (!(inside - beyond > 10)) continue;
        const strength = edge * inside * inside;
        if (strength > strongest) {
          strongest = strength;
          peak = d;
        }
        continue;
      }
      const w = edge * edge;
      strongest = Math.max(strongest, edge);
      weight += w;
      sum += d * w;
    }
    if (local ? strongest > 0 : strongest >= 9) {
      offsets.push({ x: t - 0.5, y: local ? peak : sum / weight });
    }
  }
  let slope = 0,
    shift = 0;
  for (let pass = 0; pass < 3; pass++) {
    if (offsets.length < Math.max(samples * 0.2, visible * 0.5)) return null;
    let sx = 0,
      sy = 0,
      sxx = 0,
      sxy = 0;
    for (const p of offsets) {
      sx += p.x;
      sy += p.y;
      sxx += p.x * p.x;
      sxy += p.x * p.y;
    }
    const n = offsets.length;
    slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    shift = (sy - slope * sx) / n;
    if (pass < 2) {
      // Allow gradual bowing on a long side at camera resolution. Short
      // segments near a tip have a wider search but should fit tightly.
      const tolerance =
        pass === 0
          ? Math.max(2, radius * (local ? 0.25 : 0.5))
          : Math.max(1.6, radius * (local ? 0.08 : 0.35));
      offsets = offsets.filter((p) => Math.abs(p.y - shift - slope * p.x) < tolerance);
    }
  }
  const x = -(dy + ny * slope) / Math.hypot(length, slope);
  const y = (dx + nx * slope) / Math.hypot(length, slope);
  return { x, y, rho: x * (a.x + dx / 2 + nx * shift) + y * (a.y + dy / 2 + ny * shift) };
}

function refine(image: GrayImage, corners: Corners, radius: number): Candidate | null {
  const points = CORNER_ORDER.map((key) => corners[key]);
  const [top, right, bottom, left] = points.map((p, i) =>
    fitSide(image, p, points[(i + 1) % 4], radius),
  );
  if (!top || !right || !bottom || !left) return null;
  const fit = fromLines(top, right, bottom, left);
  if (!fit) return null;
  const score = scorePage(image, fit);
  return score ? { corners: fit, score } : null;
}

// A full-side line can cut across a curled tip. Once all four sides are
// verified, intersect two short local fits per visible corner. Keep the
// full-side estimate wherever extrapolation or a large jump would be needed.
function refineTips(image: GrayImage, corners: Corners): Corners {
  const radius = Math.ceil(Math.max(image.width, image.height) * 0.017);
  const result = { ...corners };
  const points = CORNER_ORDER.map((key) => corners[key]);
  for (const [i, p] of points.entries()) {
    if (outsideFrame(p, image)) continue;
    const segment = (q: Point, incoming: boolean) => {
      const at = (t: number) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      // Skip the very tip where the two sides interfere with each other.
      const near = at(0.03);
      const far = at(0.18);
      return fitSide(image, incoming ? far : near, incoming ? near : far, radius, true);
    };
    const before = segment(points[(i + 3) % 4], true);
    const after = segment(points[(i + 1) % 4], false);
    const tip = before && after && intersect(before, after);
    if (tip && !outsideFrame(tip, image) && Math.hypot(tip.x - p.x, tip.y - p.y) < radius * 1.4) {
      result[CORNER_ORDER[i]] = tip;
    }
  }
  return validCorners(result, image) ? result : corners;
}

function samePage(a: Corners, b: Corners, tolerance: number, size: Size) {
  // On a tilted page, two overlapping direction groups can recover the
  // same four edges with a different starting corner.
  return CORNER_ORDER.some((_, shift) =>
    CORNER_ORDER.every((key, i) => {
      const p = b[CORNER_ORDER[(i + shift) % 4]];
      // Extrapolation magnifies small angle differences at a hidden tip.
      const margin =
        outsideFrame(a[key], size) && outsideFrame(p, size) ? 2 * tolerance : tolerance;
      return Math.abs(a[key].x - p.x) < margin && Math.abs(a[key].y - p.y) < margin;
    }),
  );
}

// Pick the clockwise starting corner that best aligns the four sides with
// right, down, left and up. Give the short, distant edge an equal vote.
function orderCorners(corners: Corners): Corners {
  const points = CORNER_ORDER.map((key) => corners[key]);
  const edges = points.map((a, i) => {
    const b = points[(i + 1) % 4];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  });
  const scores = edges.map(
    (edge, i) => edge.x + edges[(i + 1) % 4].y - edges[(i + 2) % 4].x - edges[(i + 3) % 4].y,
  );
  const start = scores.indexOf(Math.max(...scores));
  const [topLeft, topRight, bottomRight, bottomLeft] = points.map(
    (_, i) => points[(start + i) % 4],
  );
  return { topLeft, topRight, bottomRight, bottomLeft };
}

export function findPage(input: Raster, original?: () => Raster): Corners | null {
  const image = gray(input);
  const candidates: Candidate[] = [];
  function consider(corners: Corners | null) {
    if (!corners) return;
    const score = scorePage(image, corners);
    if (score) candidates.push({ corners, score });
  }
  consider(detectPaper(input.data, input.width, input.height, image));
  const [tops, rights, bottoms, lefts] = pageLines(image);
  for (const top of tops)
    for (const right of rights)
      for (const bottom of bottoms)
        for (const left of lefts) {
          consider(fromLines(top, right, bottom, left));
        }

  candidates.sort((a, b) => b.score - a.score);
  const radius = Math.max(4, Math.ceil(Math.max(input.width, input.height) * 0.007));
  const refined: Candidate[] = [];
  for (const candidate of candidates) {
    if (refined.some((other) => samePage(other.corners, candidate.corners, radius, image)))
      continue;
    const fit = refine(image, candidate.corners, radius);
    if (fit) refined.push(fit);
    if (refined.length >= 12) break;
  }
  refined.sort((a, b) => b.score - a.score);
  const best = refined[0];
  if (!best) return null;
  if (
    refined.some(
      (other) =>
        best.score - other.score < 0.04 &&
        !samePage(best.corners, other.corners, 2.5 * radius, image),
    )
  )
    return null;
  const ordered = orderCorners(best.corners);
  if (!original) return refineTips(image, ordered);

  // Only the winning page needs a second pass at camera resolution.
  const full = gray(original());
  const mapped = { ...ordered };
  for (const key of CORNER_ORDER) {
    const point = ordered[key];
    mapped[key] = {
      x: (point.x * full.width) / image.width,
      y: (point.y * full.height) / image.height,
    };
  }
  const result = refine(full, mapped, Math.ceil((3 * full.width) / image.width));
  // If the narrower fit fails, require fresh evidence for all four mapped
  // sides at camera resolution before retaining the working-size estimate.
  const verified = result?.corners ?? (scorePage(full, mapped) ? mapped : null);
  return verified ? refineTips(full, verified) : null;
}

export function detectInitialPage(source: Frame, size: Size) {
  const snapshot = document.createElement("canvas");
  snapshot.width = size.width;
  snapshot.height = size.height;
  const full = snapshot.getContext("2d", { willReadFrequently: true });
  if (!full) return null;
  // Capture once so motion between the coarse and fine passes cannot mix frames.
  full.drawImage(source, 0, 0, size.width, size.height);
  const original = () => full.getImageData(0, 0, size.width, size.height);
  const scale = 960 / Math.max(size.width, size.height);
  if (scale >= 1) return findPage(original());
  const small = document.createElement("canvas");
  small.width = Math.round(size.width * scale);
  small.height = Math.round(size.height * scale);
  const ctx = small.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(snapshot, 0, 0, small.width, small.height);
  return findPage(ctx.getImageData(0, 0, small.width, small.height), original);
}
