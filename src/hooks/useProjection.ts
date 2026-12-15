import { useLayoutEffect, useRef, useState } from "react";
import type { Frame } from "../types/calibration";
import { createRenderer, type View } from "../lib/webgl/WarpRenderer";

export function useProjection(source: Frame | null, view: View) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof createRenderer> | null>(null);
  const latest = useRef(view);
  const [error, setError] = useState("");
  const [generation, setGeneration] = useState(0);

  useLayoutEffect(() => {
    latest.current = view;
    renderer.current?.draw(view);
  }, [view]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !source) return;
    let videoFrame = 0,
      animationFrame = 0;
    const video = source instanceof HTMLVideoElement ? source : null;
    function release() {
      if (videoFrame) video?.cancelVideoFrameCallback(videoFrame);
      if (animationFrame) cancelAnimationFrame(animationFrame);
      renderer.current?.dispose();
      renderer.current = null;
    }
    function lost(event: Event) {
      event.preventDefault();
      release();
      setError("Graphics interrupted. Waiting for the browser to restore the page…");
    }
    function restore() {
      setGeneration((value) => value + 1);
    }
    function paint() {
      const target = renderer.current;
      if (!target) return;
      if (!video || video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        target.upload(source!);
        target.draw(latest.current);
      }
      if (video) {
        if (typeof video.requestVideoFrameCallback === "function") {
          videoFrame = video.requestVideoFrameCallback(paint);
        } else {
          animationFrame = requestAnimationFrame(paint);
        }
      }
    }

    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restore);
    try {
      renderer.current = createRenderer(canvas);
      paint();
      setError("");
    } catch (cause) {
      release();
      setError(cause instanceof Error ? cause.message : "Could not render the page.");
    }
    return () => {
      release();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restore);
    };
  }, [source, generation]);

  function redraw() {
    renderer.current?.draw(latest.current);
  }

  function capture() {
    const canvas = canvasRef.current;
    if (!canvas || !renderer.current) return;
    // Read immediately after drawing so preserveDrawingBuffer can stay off.
    redraw();
    canvas.toBlob((blob) => {
      if (!blob) {
        setError("Could not save the page. Try a smaller resolution.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `studycam-${new Date().toISOString().replaceAll(":", "-")}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }

  return { canvasRef, error, capture, redraw };
}
