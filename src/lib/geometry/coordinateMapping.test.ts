import {
  clientPointToDisplayedVideoPoint,
  displayedVideoPointToNaturalVideoPoint,
  getDisplayedVideoRect,
  naturalVideoPointToDisplayedVideoPoint,
  naturalVideoPointToNormalizedPoint,
} from "./coordinateMapping";

describe("coordinateMapping", () => {
  it("computes an exact-fit displayed video rect", () => {
    expect(
      getDisplayedVideoRect(
        { width: 1600, height: 900 },
        { width: 1280, height: 720 },
      ),
    ).toEqual({
      left: 0,
      top: 0,
      width: 1600,
      height: 900,
    });
  });

  it("maps client coordinates through a letterboxed preview", () => {
    const displayedRect = getDisplayedVideoRect(
      { width: 1000, height: 1000 },
      { width: 2000, height: 1000 },
    );

    expect(displayedRect).toEqual({
      left: 0,
      top: 250,
      width: 1000,
      height: 500,
    });

    expect(
      clientPointToDisplayedVideoPoint(
        { x: 500, y: 500 },
        { left: 0, top: 0 } as DOMRect,
        displayedRect,
      ),
    ).toEqual({
      x: 500,
      y: 250,
    });
  });

  it("round-trips natural and displayed coordinates without mirroring", () => {
    const displayedRect = getDisplayedVideoRect(
      { width: 960, height: 540 },
      { width: 1920, height: 1080 },
    );
    const naturalPoint = { x: 480, y: 270 };

    const displayedPoint = naturalVideoPointToDisplayedVideoPoint(
      naturalPoint,
      displayedRect,
      { width: 1920, height: 1080 },
      false,
    );
    const roundTrip = displayedVideoPointToNaturalVideoPoint(
      { x: displayedPoint.x - displayedRect.left, y: displayedPoint.y - displayedRect.top },
      displayedRect,
      { width: 1920, height: 1080 },
      false,
    );

    expect(roundTrip.x).toBeCloseTo(naturalPoint.x, 6);
    expect(roundTrip.y).toBeCloseTo(naturalPoint.y, 6);
  });

  it("round-trips natural and displayed coordinates with mirroring", () => {
    const displayedRect = getDisplayedVideoRect(
      { width: 800, height: 600 },
      { width: 1600, height: 900 },
    );
    const naturalPoint = { x: 400, y: 450 };

    const displayedPoint = naturalVideoPointToDisplayedVideoPoint(
      naturalPoint,
      displayedRect,
      { width: 1600, height: 900 },
      true,
    );
    const roundTrip = displayedVideoPointToNaturalVideoPoint(
      { x: displayedPoint.x - displayedRect.left, y: displayedPoint.y - displayedRect.top },
      displayedRect,
      { width: 1600, height: 900 },
      true,
    );

    expect(roundTrip.x).toBeCloseTo(naturalPoint.x, 6);
    expect(roundTrip.y).toBeCloseTo(naturalPoint.y, 6);
  });

  it("normalizes natural video points", () => {
    expect(
      naturalVideoPointToNormalizedPoint(
        { x: 320, y: 180 },
        { width: 1280, height: 720 },
      ),
    ).toEqual({
      x: 0.25,
      y: 0.25,
    });
  });
});
