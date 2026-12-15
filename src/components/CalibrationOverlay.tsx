import { useRef, useState } from "react";
import type { CornerKey, Corners, Point } from "../types/calibration";
import type { Size } from "../lib/geometry/coordinateMapping";
import {
  clientPointToDisplayedVideoPoint,
  displayedVideoPointToNaturalVideoPoint,
  naturalVideoPointToNormalizedPoint,
} from "../lib/geometry/coordinateMapping";
import { CORNER_ORDER, clampCorner, outsideFrame, updateCorner } from "../lib/geometry/points";
import { validCorners } from "../lib/geometry/homography";

type Props = {
  corners: Corners;
  mirrored: boolean;
  size: Size;
  onChange: (corners: Corners) => void;
};

const arrows: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const labels = ["Top left", "Top right", "Bottom right", "Bottom left"];

export function CalibrationOverlay({ corners, mirrored, size, onChange }: Props) {
  const overlay = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: number; offset: Point; rect: DOMRect } | null>(null);
  const displayed = CORNER_ORDER.map((key) => {
    const { x, y } = naturalVideoPointToNormalizedPoint(corners[key], size);
    return { x: (mirrored ? 1 - x : x) * 100, y: y * 100, outside: outsideFrame(corners[key], size) };
  });
  const outline = displayed.map((p) => `${p.x},${p.y}`).join(" ");

  function read(event: React.PointerEvent, rect: DOMRect) {
    const point = clientPointToDisplayedVideoPoint({ x: event.clientX, y: event.clientY }, rect, {
      width: rect.width,
      height: rect.height,
      left: 0,
      top: 0,
    });
    return displayedVideoPointToNaturalVideoPoint(point, rect, size, mirrored);
  }

  function move(key: CornerKey, point: Point) {
    const next = updateCorner(corners, key, clampCorner(point, size));
    if (validCorners(next, size)) onChange(next);
  }

  return (
    <div className="overlay" ref={overlay} aria-label="Paper corners">
      {displayed.some((p) => p.outside) && (
        <svg className="extensions" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon points={outline} />
        </svg>
      )}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={`M0 0H100V100H0Z M${outline}Z`} fillRule="evenodd" />
        <polygon points={outline} className="outline-border" />
        <polygon points={outline} />
      </svg>
      {CORNER_ORDER.map((key, i) => (
        <button
          type="button"
          key={key}
          className="handle"
          aria-label={labels[mirrored ? i ^ 1 : i] + " corner"}
          aria-description={displayed[i].outside ? "Outside the camera frame" : undefined}
          title="Drag past the frame or use arrow keys to move. Hold Shift for larger steps."
          style={{ left: displayed[i].x + "%", top: displayed[i].y + "%" }}
          onPointerDown={(event) => {
            if (drag || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            // Keep the drag scale stable as the desk zooms out to show a hidden tip.
            const rect = overlay.current!.getBoundingClientRect();
            const p = read(event, rect);
            setDrag({
              id: event.pointerId,
              rect,
              offset: { x: p.x - corners[key].x, y: p.y - corners[key].y },
            });
          }}
          onPointerMove={(event) => {
            if (drag?.id !== event.pointerId || !event.currentTarget.hasPointerCapture(event.pointerId))
              return;
            const p = read(event, drag.rect);
            move(key, { x: p.x - drag.offset.x, y: p.y - drag.offset.y });
          }}
          onLostPointerCapture={() => setDrag(null)}
          onKeyDown={(event) => {
            const direction = arrows[event.key];
            if (!direction) return;
            event.preventDefault();
            const step = event.shiftKey ? 10 : 1;
            move(key, {
              x: corners[key].x + direction.x * step * (mirrored ? -1 : 1),
              y: corners[key].y + direction.y * step,
            });
          }}
        />
      ))}
    </div>
  );
}
