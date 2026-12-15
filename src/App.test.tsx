import { fireEvent, render, screen } from "@testing-library/react";
import App from "./App";

vi.mock("./hooks/useProjection", () => ({
  useProjection: () => ({ canvasRef: null, error: "", capture: vi.fn() }),
}));

describe("StudyCam", () => {
  it("opens the sample without requesting the camera, then locks and reopens the same page", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: "Start camera" })).toBeEnabled();
    fireEvent.load(screen.getByRole("img", { name: /Sample desk/ }));
    const corner = () => screen.getByRole("button", { name: "Top left corner" });
    const before = corner().style.left;
    fireEvent.keyDown(corner(), { key: "ArrowRight" });
    const edited = corner().style.left;
    expect(edited).not.toEqual(before);
    fireEvent.click(screen.getByRole("button", { name: "Lock corners" }));
    expect(screen.getByRole("heading", { name: /Writing view/ })).toBeVisible();
    expect(screen.queryByLabelText("Paper corners")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Adjust corners" }));
    expect(corner().style.left).toEqual(edited);
  });
});
