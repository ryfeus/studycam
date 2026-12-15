import { useEffect, useRef, useState } from "react";
import type { Corners, Frame } from "../types/calibration";
import type { Size } from "../lib/geometry/coordinateMapping";
import { defaultDetectionMethod, type DetectionMethod } from "../lib/geometry/detectionMethods";
import { trackCorners } from "../lib/geometry/tracking";

type Options = {
  frame: Frame | null;
  size: Size;
  corners: Corners;
  onChange: (next: Corners) => void;
};

export function usePaperDetection({ frame, size, corners, onChange }: Options) {
  const [method, setMethod] = useState<DetectionMethod>(defaultDetectionMethod);
  const [mode, setMode] = useState<"off" | "once" | "tracking">("off");
  const [message, setMessage] = useState("");
  const latest = useRef({ corners, onChange });
  useEffect(() => {
    latest.current = { corners, onChange };
  }, [corners, onChange]);

  useEffect(() => {
    if (mode === "off" || !frame) return;
    let disposed = false;
    let handle: number | undefined;
    function fail() {
      if (disposed) return;
      setMode("off");
      setMessage("Paper detection is unavailable. Drag the corners to adjust the page.");
    }
    if (mode === "once") {
      const detectOnce = async () => {
        const detect =
          method === "refined"
            ? (await import("../lib/geometry/initialDetection")).detectInitialPage
            : (await import("../lib/geometry/detectPaper")).createDetector(size);
        if (disposed) return;
        const detected = detect(frame, size);
        if (detected) latest.current.onChange(detected);
        setMessage(
          detected
            ? ""
            : method === "fast"
              ? "Fast CV couldn't isolate the paper. Your corners are unchanged. Try Refined CV."
              : "Couldn't confirm all four edges. Your corners are unchanged. Clear the page edges or adjust them by hand.",
        );
        setMode("off");
      };
      void detectOnce().catch(fail);
      return () => {
        disposed = true;
      };
    }

    import("../lib/geometry/detectPaper")
      .then(({ createDetector }) => {
        if (disposed) return;
        const detect = createDetector(size);
        function check() {
          if (disposed) return;
          try {
            const detected = detect(frame!);
            const { corners, onChange } = latest.current;
            const next = trackCorners(corners, detected, size);
            if (next && next !== corners) onChange(next);
            setMessage(
              next
                ? ""
                : "Tracking paused. Keeping the last alignment until the page is visible near its original position.",
            );
          } catch {
            window.clearInterval(handle);
            fail();
          }
        }
        handle = window.setInterval(check, 350);
        check();
      })
      .catch(fail);
    return () => {
      disposed = true;
      window.clearInterval(handle);
    };
  }, [frame, size, mode, method]);

  return {
    message,
    method,
    selectMethod: (next: DetectionMethod) => {
      setMethod(next);
      setMessage("");
    },
    tracking: mode === "tracking",
    detecting: mode === "once",
    detect: () => setMode("once"),
    track: (enabled: boolean) => {
      setMode(enabled ? "tracking" : "off");
      setMessage("");
    },
  };
}
