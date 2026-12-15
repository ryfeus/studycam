import { hasCameraSupport, hasSecureCameraContext, normalizeCameraError } from "./useCamera";

describe("normalizeCameraError", () => {
  it("maps permission errors", () => {
    const error = new DOMException("Permission denied.", "NotAllowedError");

    expect(normalizeCameraError(error)).toMatchObject({
      code: "permission-denied",
    });
  });

  it("maps missing camera errors", () => {
    const error = new DOMException("Missing camera.", "NotFoundError");

    expect(normalizeCameraError(error)).toMatchObject({
      code: "no-camera",
    });
  });

  it("maps busy camera errors", () => {
    const error = new DOMException("Busy camera.", "NotReadableError");

    expect(normalizeCameraError(error)).toMatchObject({
      code: "camera-in-use",
    });
  });

  it("falls back to unknown errors", () => {
    expect(normalizeCameraError(new Error("boom"))).toMatchObject({
      code: "unknown",
    });
  });
});

describe("camera capability helpers", () => {
  it("reports support when getUserMedia exists", () => {
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        mediaDevices: {
          getUserMedia: vi.fn(),
        },
      },
    });

    expect(hasCameraSupport()).toBe(true);

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: originalNavigator,
    });
  });

  it("reports the current secure-context flag", () => {
    const originalSecureContext = window.isSecureContext;

    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: false,
    });
    expect(hasSecureCameraContext()).toBe(false);

    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: originalSecureContext,
    });
  });
});
