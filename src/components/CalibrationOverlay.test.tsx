import { fireEvent, render, screen } from "@testing-library/react";
import { CalibrationOverlay } from "./CalibrationOverlay";
import { createDefaultCorners } from "../lib/geometry/points";

describe("calibration", () => {
  it("positions handles immediately when the camera becomes ready, without a resize", () => {
    const { rerender } = render(<div />);
    rerender(
      <CalibrationOverlay
        corners={createDefaultCorners(1000, 500)}
        size={{ width: 1000, height: 500 }}
        mirrored={false}
        onChange={vi.fn()}
      />,
    );
    const handles = screen.getAllByRole("button");
    expect(new Set(handles.map((h) => h.style.cssText)).size).toBe(4);
    expect(handles[0]).toHaveStyle({ left: "32%", top: "18%" });
  });

  it.each([false, true])("moves one source pixel on keypress, mirrored=%s", (mirrored) => {
    const onChange = vi.fn();
    render(
      <CalibrationOverlay
        corners={createDefaultCorners(1000, 500)}
        size={{ width: 1000, height: 500 }}
        mirrored={mirrored}
        onChange={onChange}
      />,
    );
    const handle = screen.getByRole("button", { name: "Top left corner" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    const key = mirrored ? "topRight" : "topLeft";
    expect(onChange.mock.calls[0][0][key].x).toBe(mirrored ? 679 : 321);
  });
});
