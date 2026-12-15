import type { Point } from "../../types/calibration";

export type Size = {
  width: number;
  height: number;
};

export type DisplayedVideoRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export function getDisplayedVideoRect(
  containerSize: Size,
  naturalVideoSize: Size,
): DisplayedVideoRect {
  if (
    containerSize.width <= 0 ||
    containerSize.height <= 0 ||
    naturalVideoSize.width <= 0 ||
    naturalVideoSize.height <= 0
  ) {
    return {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    };
  }

  const scale = Math.min(
    containerSize.width / naturalVideoSize.width,
    containerSize.height / naturalVideoSize.height,
  );
  const width = naturalVideoSize.width * scale;
  const height = naturalVideoSize.height * scale;

  return {
    left: (containerSize.width - width) / 2,
    top: (containerSize.height - height) / 2,
    width,
    height,
  };
}

export function clientPointToDisplayedVideoPoint(
  clientPoint: Point,
  containerRect: Pick<DOMRect, "left" | "top">,
  displayedVideoRect: DisplayedVideoRect,
): Point {
  // Pointer capture continues past the video. Clamp only after converting
  // to source coordinates and accounting for the handle's grab offset.
  return {
    x: clientPoint.x - containerRect.left - displayedVideoRect.left,
    y: clientPoint.y - containerRect.top - displayedVideoRect.top,
  };
}

export function displayedVideoPointToNaturalVideoPoint(
  displayedPoint: Point,
  displayedVideoSize: Size,
  naturalVideoSize: Size,
  mirrored: boolean,
): Point {
  const xRatio =
    displayedVideoSize.width === 0 ? 0 : displayedPoint.x / displayedVideoSize.width;
  const yRatio =
    displayedVideoSize.height === 0
      ? 0
      : displayedPoint.y / displayedVideoSize.height;

  return {
    x: mirrored
      ? naturalVideoSize.width - xRatio * naturalVideoSize.width
      : xRatio * naturalVideoSize.width,
    y: yRatio * naturalVideoSize.height,
  };
}

export function naturalVideoPointToDisplayedVideoPoint(
  naturalPoint: Point,
  displayedVideoRect: DisplayedVideoRect,
  naturalVideoSize: Size,
  mirrored: boolean,
): Point {
  const xRatio =
    naturalVideoSize.width === 0 ? 0 : naturalPoint.x / naturalVideoSize.width;
  const yRatio =
    naturalVideoSize.height === 0 ? 0 : naturalPoint.y / naturalVideoSize.height;

  const displayedX = mirrored
    ? displayedVideoRect.width - xRatio * displayedVideoRect.width
    : xRatio * displayedVideoRect.width;

  return {
    x: displayedVideoRect.left + displayedX,
    y: displayedVideoRect.top + yRatio * displayedVideoRect.height,
  };
}

export function naturalVideoPointToNormalizedPoint(
  naturalPoint: Point,
  naturalVideoSize: Size,
): Point {
  return {
    x: naturalVideoSize.width === 0 ? 0 : naturalPoint.x / naturalVideoSize.width,
    y: naturalVideoSize.height === 0 ? 0 : naturalPoint.y / naturalVideoSize.height,
  };
}
