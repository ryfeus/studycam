import assert from "node:assert/strict";
import { chromium } from "playwright";
import { build, preview } from "vite";

const cameraFps = Number(process.argv[2] ?? 30);
assert.ok([30, 60].includes(cameraFps), "Choose a simulated camera rate of 30 or 60 FPS");

const cases = [
  { edge: 1440, sharpen: 0, share: false },
  { edge: 1440, sharpen: 0, share: true },
  { edge: 1080, sharpen: 0, share: true },
  { edge: 1920, sharpen: 0, share: true },
  { edge: 1440, sharpen: 50, share: true },
];

// This runs in the main window and in the share window. presentedFrames
// counts frames submitted for presentation even if callbacks were skipped.
async function measureLive() {
  const video = document.querySelector("video");
  const gl = document.querySelector(".corrected canvas")?.getContext("webgl");
  let draws = 0;
  let presented = 0;
  let callback;
  function frame(_, metadata) {
    presented = metadata.presentedFrames;
    callback = video.requestVideoFrameCallback(frame);
  }
  callback = video.requestVideoFrameCallback(frame);
  const original = gl?.drawArrays;
  if (gl) {
    gl.drawArrays = function (...args) {
      original.apply(this, args);
      draws++;
    };
  }
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const samples = [];
  try {
    await wait(1500);
    if (!presented) throw Error("No video frames during warmup");
    for (let i = 0; i < 3; ++i) {
      const start = performance.now();
      const before = presented;
      draws = 0;
      await wait(4000);
      const seconds = (performance.now() - start) / 1000;
      samples.push({ video: (presented - before) / seconds, webgl: draws / seconds });
    }
    if (gl?.isContextLost()) throw Error("WebGL context lost");
    return samples;
  } finally {
    video.cancelVideoFrameCallback(callback);
    if (gl) gl.drawArrays = original;
  }
}

function rates(values) {
  const median = values.toSorted((a, b) => a - b)[1];
  return `${median.toFixed(1)} (${values.map((n) => n.toFixed(1)).join(", ")})`;
}

async function bench(url, software) {
  const flags = software
    ? ["--disable-gpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    : ["--enable-gpu", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])];
  const browser = await chromium.launch({
    channel: "chromium",
    args: [
      ...flags,
      `--use-fake-device-for-media-stream=fps=${cameraFps}`,
      "--use-fake-ui-for-media-stream",
    ],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const click = (name) => page.getByRole("button", { name, exact: true }).click();
    await page.goto(url);
    await click("Start camera");
    await page.getByRole("button", { name: "Freeze" }).waitFor();
    await click("Lock corners");
    const { renderer, camera } = await page.evaluate(() => {
      const gl = document.querySelector(".corrected canvas").getContext("webgl");
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const track = document.querySelector("video").srcObject.getVideoTracks()[0];
      const { width, height, frameRate } = track.getSettings();
      return {
        renderer: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        camera: [width, height, frameRate],
      };
    });
    console.log("Chromium", browser.version(), renderer, camera);
    assert.deepEqual(camera, [1920, 1080, cameraFps]);
    assert.ok(renderer, "Chromium did not report the WebGL renderer");
    if (software) assert.match(renderer, /SwiftShader/i);
    else assert.doesNotMatch(renderer, /SwiftShader|llvmpipe|softpipe|software|basic render/i);

    let popup;
    for (const { edge, sharpen, share } of cases) {
      await click("Adjust");
      await page.getByLabel("Long edge").selectOption(String(edge));
      await page.getByLabel("Sharpen").fill(String(sharpen));
      await click("Close settings");
      if (share && !popup) {
        [popup] = await Promise.all([page.waitForEvent("popup"), click("Open share window")]);
      }
      if (popup)
        await popup.waitForFunction((h) => document.querySelector("video")?.videoHeight === h, edge);
      const [main, output] = await Promise.all([
        page.evaluate(measureLive),
        popup?.evaluate(measureLive),
      ]);
      console.log(
        edge,
        sharpen + "% sharpen",
        "camera",
        rates(main.map((s) => s.video)),
        "draw",
        rates(main.map((s) => s.webgl)),
        "share",
        output ? rates(output.map((s) => s.video)) : "off",
      );
    }
    await click("Stop camera");
    await page.locator(".media img").waitFor();
    await page.addScriptTag({ content: rendererBundle });
    for (const config of cases.filter((c) => c.share)) {
      const { fps, backend } = await page.evaluate(
        (options) => window.rendererBench.measureRenderer(options),
        config,
      );
      assert.equal(backend, renderer, "Isolated test used a different WebGL renderer");
      console.log(config.edge, config.sharpen + "% sharpen", "upload + warp", rates(fps));
    }
  } finally {
    await browser.close();
  }
}

// Measure the same static build that Pages serves. Bundle the isolated test in
// memory and inject it only after all the live measurements have finished.
const [bundle] = await build({
  configFile: false,
  logLevel: "error",
  build: {
    write: false,
    lib: { entry: "tests/renderer.mjs", name: "rendererBench", formats: ["iife"] },
  },
});
const rendererBundle = bundle.output[0].code;
const server = await preview({ mode: "pages", preview: { host: "127.0.0.1", port: 0 } });
try {
  for (const software of [false, true]) await bench(server.resolvedUrls.local[0], software);
} finally {
  await server.close();
}
