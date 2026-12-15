import { createRenderer } from "../src/lib/webgl/WarpRenderer.ts";
import { loadCalibration, outputSize, neutral } from "../src/lib/calibration.ts";
import { pageToSource } from "../src/lib/geometry/homography.ts";

// Measure upload + warp independently of the camera, display and share window.
export async function measureRenderer({ edge, sharpen }) {
  const sourceSize = { width: 1920, height: 1080 };
  const calibration = loadCalibration(sourceSize, "benchmark");
  const view = {
    sourceSize,
    size: outputSize(calibration, edge),
    transform: pageToSource(calibration.corners, sourceSize, 0),
    adjustments: { ...neutral, sharpen },
  };
  const image = document.querySelector(".media img");
  await image.decode();
  const sources = ["black", "white"].map((color) => {
    const canvas = Object.assign(document.createElement("canvas"), sourceSize);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.fillRect(900, 350, 120, 240);
    return canvas;
  });
  const target = document.createElement("canvas");
  const renderer = createRenderer(target);
  const gl = target.getContext("webgl");
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const backend = gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  const pixel = new Uint8Array(4);
  let frames = 0;
  function run(ms) {
    const start = performance.now();
    const before = frames;
    do {
      // Odd batch size alternates the expected center pixel at each barrier.
      for (let i = 0; i < 7; ++i) {
        renderer.upload(sources[frames++ % 2]);
        renderer.draw(view);
      }
      // Force completion rather than timing only command submission.
      gl.readPixels(target.width >> 1, target.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (pixel[0] !== (frames % 2 ? 0 : 255)) throw Error("Unexpected rendered pixel");
    } while (performance.now() - start < ms);
    return ((frames - before) * 1000) / (performance.now() - start);
  }
  try {
    run(500);
    return { backend, fps: [run(1000), run(1000), run(1000)] };
  } finally {
    renderer.dispose();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
