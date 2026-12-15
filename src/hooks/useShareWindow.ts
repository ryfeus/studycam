import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

// The meeting app shares this local window. Only the corrected WebGL canvas
// feeds it, so neither calibration controls nor the raw video are captured.
export function useShareWindow(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  redraw: () => void,
  enabled: boolean,
) {
  const session = useRef<{ popup: Window; stream: MediaStream } | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  const close = useCallback(() => {
    const active = session.current;
    session.current = null;
    if (active) {
      active.stream.getTracks().forEach((track) => track.stop());
      if (!active.popup.closed) active.popup.close();
    }
    setOpen(false);
    setError("");
  }, []);

  useLayoutEffect(() => {
    if (!enabled) return;
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [enabled, close]);

  function toggle() {
    if (session.current) return close();
    const canvas = canvasRef.current;
    if (!enabled || !canvas) return;
    if (!canvas.captureStream) {
      setError("This browser can't open a page stream. Use Fullscreen and share this window instead.");
      return;
    }
    const popup = window.open("", "_blank", "popup,width=760,height=860");
    if (!popup) {
      setError("Allow pop-ups for StudyCam and try again, or share the fullscreen view.");
      return;
    }

    function fail() {
      if (session.current?.popup !== popup) return;
      close();
      setError("The page stream stopped. Reopen the share window or use Fullscreen.");
    }
    try {
      popup.opener = null;
      const doc = popup.document;
      doc.title = "StudyCam Page";
      doc.body.style.cssText = "margin:0;background:#0b1324;overflow:hidden";
      const video = doc.createElement("video");
      video.setAttribute("aria-label", "Live corrected page");
      video.muted = true;
      video.playsInline = true;
      video.style.cssText = "display:block;width:100vw;height:100vh;object-fit:contain";
      // Keep the shared output free of buttons, including in fullscreen.
      video.addEventListener("dblclick", async () => {
        if (!doc.fullscreenEnabled) return;
        try {
          if (doc.fullscreenElement) await doc.exitFullscreen();
          else await doc.documentElement.requestFullscreen();
          setError("");
        } catch {
          setError("The browser blocked fullscreen for the share window.");
        }
      });
      doc.body.append(video);

      // Follow changes to the canvas, including one-off adjustments on stills.
      const stream = canvas.captureStream();
      session.current = { popup, stream };
      popup.addEventListener(
        "pagehide",
        () => {
          if (session.current?.popup === popup) close();
        },
        { once: true },
      );
      stream.getVideoTracks()[0].addEventListener("ended", fail, { once: true });
      video.srcObject = stream;
      setError("");
      setOpen(true);
      void video.play().catch(fail);
      // A static sample or paused video may not have another frame scheduled.
      redraw();
    } catch {
      close();
      if (!popup.closed) popup.close();
      setError("Couldn't open a page stream. Use Fullscreen to share the corrected page.");
    }
  }
  return { open, error, toggle };
}
