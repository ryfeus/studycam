// Real WebGL, synthetic camera. This never opens a physical capture device.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer, preview } from "vite";

const pages = process.argv.includes("--pages");
const base = pages && !process.argv.includes("--root") ? "/studycam/" : "/";
const host = { host: "127.0.0.1", port: 0 };
const server = pages
  ? await preview({ mode: "pages", base, preview: host })
  : await createServer({ server: host });
let browser;
try {
  if (!pages) await server.listen();
  const url = server.resolvedUrls.local[0];
  assert.equal(new URL(url).pathname, base);
  browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader", "--use-fake-device-for-media-stream"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (event) => {
    if (event.type() === "error") errors.push(event.text());
  });
  if (pages) {
    // All production assets, including lazy-loaded detectors, stay under the site URL.
    page.on("request", (request) => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith(url)) {
        errors.push(`Request outside the Pages site: ${request.url()}`);
      }
    });
    page.on("response", (response) => {
      if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    });
  }
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const paper = page.locator(".corrected canvas");

  async function checkFullscreen() {
    await button("Exit fullscreen").waitFor();
    assert.equal(await page.getByRole("button").count(), 1);
    assert.ok(
      await paper.evaluate((canvas) => {
        const { x, y, width, height } = canvas.getBoundingClientRect();
        const scale = Math.min(innerWidth / canvas.width, innerHeight / canvas.height);
        return (
          Math.abs(width - scale * canvas.width) < 1 &&
          Math.abs(height - scale * canvas.height) < 1 &&
          Math.abs(2 * x + width - innerWidth) < 1 &&
          Math.abs(2 * y + height - innerHeight) < 1
        );
      }),
      "the entire corrected page should fit and be centered in the viewport",
    );
  }

  async function openShare() {
    const [output] = await Promise.all([page.waitForEvent("popup"), click("Open share window")]);
    output.setDefaultTimeout(15000);
    await output.waitForFunction(() => document.querySelector("video")?.readyState >= 2);
    assert.equal(await output.title(), "StudyCam Page");
    assert.equal(await output.locator("body > *").count(), 1);
    assert.equal(
      await output.locator("video").evaluate((video) => video.srcObject.getAudioTracks().length),
      0,
    );
    return output;
  }

  async function checkStream(output, x, y, expected) {
    await output.waitForFunction(
      ([x, y, expected]) => {
        const video = document.querySelector("video");
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.drawImage(video, 0, 0, 100, 100);
        const color = ctx.getImageData(x, y, 1, 1).data;
        return expected.every((channel, i) => Math.abs(channel - color[i]) < 25);
      },
      [x, y, expected],
    );
  }

  // A fresh browser download proves that even unchanged/frozen frames are
  // redrawn at export time, without a preserved WebGL drawing buffer.
  async function snapshot() {
    const [file] = await Promise.all([
      page.waitForEvent("download", { timeout: 12000 }),
      click("Save PNG"),
    ]).catch(async (error) => {
      console.error(errors, await page.locator("body").innerText());
      throw error;
    });
    assert.match(file.suggestedFilename(), /\.png$/);
    const bytes = await readFile(await file.path());
    return page.evaluate(async (data) => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 100;
      canvas.height = 100;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, 100, 100);
      // The desk photo's bowed right edge appears on the left after the default half turn.
      ctx.drawImage(img, 0, Math.floor(img.height / 2), 1, 1, 0, 50, 1, 1);
      const rgb = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
      return {
        width: img.width,
        height: img.height,
        center: rgb(50, 50),
        top: rgb(25, 34),
        bottom: rgb(74, 65),
        corner: rgb(3, 3),
        leftEdge: rgb(0, 50),
      };
    }, bytes.toString("base64"));
  }

  await page.addInitScript(() => {
    window.mode = "synthetic";
    window.calls = 0;
    navigator.mediaDevices.getUserMedia = async (options) => {
      window.calls++;
      if (options.audio !== false) throw Error("Unexpected audio request");
      if (window.mode === "denied") throw new DOMException("denied", "NotAllowedError");
      const scene = document.createElement("canvas");
      scene.width = 1280;
      scene.height = 720;
      const ctx = scene.getContext("2d");
      window.fill = (color) => {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1280, 720);
      };
      window.showPaper = (joined = false, clipped = false) => {
        window.fill("#443521");
        ctx.fillStyle = "white";
        ctx.beginPath();
        ctx.moveTo(441, 142);
        ctx.lineTo(clipped ? 1003 : 903, 142);
        ctx.lineTo(clipped ? 1440 : 1081, 618);
        ctx.lineTo(262, 618);
        ctx.fill();
        // A bright object connects part of the far edge to the frame boundary.
        if (joined) ctx.fillRect(560, 0, 85, 144);
      };
      window.fill("#ec3333");
      const stream = scene.captureStream(24);
      window.track = stream.getVideoTracks()[0];
      // Canvas streams otherwise get a fresh device id on every capture.
      const settings = window.track.getSettings();
      window.track.getSettings = () => ({ ...settings, deviceId: "test-camera" });
      if (window.mode === "pending")
        await new Promise((resolve) => {
          window.grant = resolve;
        });
      return stream;
    };
    navigator.mediaDevices.enumerateDevices = async () => [];
  });
  await page.goto(url);
  await paper.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
  assert.ok(await page.evaluate(() => [...document.fonts].every((font) => font.status !== "error")));
  assert.equal(await page.evaluate(() => window.calls), 0);
  assert.ok(
    await page.evaluate(() => {
      const desk = document.querySelector(".raw").getBoundingClientRect();
      const preview = document.querySelector(".corrected").getBoundingClientRect();
      return desk.width > innerWidth / 2 && desk.top === preview.top &&
        document.documentElement.scrollHeight <= innerHeight;
    }),
    "the wide sample and preview should fit side by side at 1280 × 720",
  );
  const sample = await snapshot();
  assert.equal(sample.height, 1440);
  assert.ok(
    [...sample.corner, ...sample.leftEdge].every((c) => c > 195),
    "expected white paper without the desk at the edges",
  );
  assert.ok(sample.top[1] > sample.top[0] + 15, "expected green leaf near top left");
  assert.ok(sample.bottom[0] > sample.bottom[1] + 30, "expected yellow leaf near bottom right");

  const handle = button("Top left corner");
  const method = page.getByRole("combobox", { name: "Paper detection method" });
  assert.equal(await method.inputValue(), "refined");
  const initial = await handle.boundingBox();
  await page.mouse.move(initial.x + 21, initial.y + 21);
  await page.mouse.down();
  await page.mouse.move(initial.x + 80, initial.y + 70, { steps: 4 });
  await page.mouse.up();
  assert.ok((await handle.boundingBox()).x > initial.x + 50);
  const edited = await handle.getAttribute("style");
  await click("Fullscreen");
  await checkFullscreen();
  assert.ok(await page.evaluate(() => document.fullscreenElement === document.querySelector(".page")));
  await page.evaluate(() => document.exitFullscreen());
  await button("Lock corners").waitFor();
  assert.equal(await handle.getAttribute("style"), edited);
  assert.notDeepEqual(await snapshot(), sample);
  await click("Detect paper");
  await page.waitForFunction(
    (left) => Math.abs(document.querySelector(".handle").getBoundingClientRect().left - left) < 6,
    initial.x,
  );
  await click("Reset corners");
  await click("Mirror");
  assert.deepEqual(await snapshot(), sample);
  await click("Rotate 180°");
  const inverted = await snapshot();
  assert.equal(inverted.width, sample.width);
  assert.equal(inverted.height, sample.height);
  assert.ok(inverted.top[0] > inverted.top[1] + 30, "half turn did not move the yellow leaf");
  await click("Lock corners");
  assert.equal(await method.count(), 0);
  const preview = await openShare();
  await checkStream(preview, 74, 65, inverted.bottom);
  await preview.locator("video").dblclick();
  await preview.waitForFunction(() => !!document.fullscreenElement);
  await preview.locator("video").dblclick();
  await preview.waitForFunction(() => !document.fullscreenElement);
  await click("Rotate 180°");
  await checkStream(preview, 74, 65, sample.bottom);
  await click("Adjust");
  await page.getByLabel("Filter").selectOption("ink");
  await page.getByLabel("Ink threshold").fill("95");
  await checkStream(preview, 74, 65, [0, 0, 0]);
  await page.getByLabel("Ink threshold").fill("5");
  await checkStream(preview, 74, 65, [255, 255, 255]);
  await page.getByLabel("Sharpen").fill("70");
  await click("Reset settings");
  await click("Close settings");
  await Promise.all([preview.waitForEvent("close"), click("Close share window")]);
  await click("Adjust corners");
  await click("Rotate 90°");
  assert.equal((await snapshot()).width, 1440);
  await click("Adjust");
  await page.getByLabel("Filter").selectOption("grayscale");
  await click("Close settings");
  assert.equal(new Set((await snapshot()).top).size, 1);
  await click("Lock corners");
  assert.equal(await page.locator(".handle").count(), 0);
  await click("Fullscreen");
  await checkFullscreen();
  await page.waitForFunction(() => !!document.fullscreenElement);
  await click("Exit fullscreen");
  await page.waitForFunction(() => !document.fullscreenElement);
  await click("Adjust corners");
  console.log("Sample, dragging, rotation, PNG and shared output with live filter changes passed.");

  await click("Start camera");
  await button("Freeze").waitFor();
  assert.equal(await method.inputValue(), "refined");
  // Without a resize all handles must already have distinct positions.
  const positions = await page
    .locator(".handle")
    .evaluateAll((handles) => handles.map((el) => el.style.cssText));
  assert.equal(new Set(positions).size, 4);
  await click("Detect paper");
  await page.getByText(/corners are unchanged/).waitFor();
  assert.deepEqual(
    await page.locator(".handle").evaluateAll((handles) => handles.map((el) => el.style.cssText)),
    positions,
  );
  assert.ok((await snapshot()).center[0] > 200);
  await click("Freeze");
  // The longer Frozen and Resume labels must still fit beside the preview.
  await page.setViewportSize({ width: 901, height: 720 });
  assert.equal(
    (await page.locator(".raw").boundingBox()).y,
    (await page.locator(".corrected").boundingBox()).y,
    "desk tools wrapped above the frozen frame",
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.fill("#2345ee"));
  await page.waitForTimeout(250);
  assert.ok((await snapshot()).center[0] > 200, "frozen page changed");
  await handle.press("Shift+ArrowRight");
  const moved = await handle.getAttribute("style");
  await click("Rotate 180°");
  await click("Lock corners");
  await page.waitForTimeout(200);
  assert.ok((await snapshot()).center[2] > 200, "locked page did not resume");
  const live = await openShare();
  await checkStream(live, 50, 50, [35, 69, 238]);
  await click("Fullscreen");
  await checkFullscreen();
  await page.evaluate(() => window.fill("#1bed3a"));
  await checkStream(live, 50, 50, [27, 237, 58]);
  await paper.dblclick();
  await button("Track paper").waitFor();
  assert.ok((await snapshot()).center[1] > 200, "live page did not update");
  await click("Track paper");
  await page.getByText(/Tracking paused/).waitFor();
  await page.evaluate(() => window.showPaper());
  await page.getByText(/Tracking paused/).waitFor({ state: "hidden" });
  await Promise.all([live.waitForEvent("close"), click("Adjust corners")]);
  assert.notEqual(await handle.getAttribute("style"), moved);
  await click("Stop camera");
  assert.equal(await page.evaluate(() => window.track.readyState), "ended");
  await click("Start camera");
  await button("Freeze").waitFor();
  assert.equal(await handle.getAttribute("style"), moved);
  assert.equal(
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.includes("test-camera"));
      return JSON.parse(localStorage.getItem(key)).rotation;
    }),
    0,
  );

  // Both live and frozen detection should use raw source coordinates even
  // with the output rotated and the camera preview mirrored.
  const aligned = async () => {
    await click("Detect paper");
    await page.waitForFunction(() => {
      const expected = [
        [441, 142],
        [903, 142],
        [1081, 618],
        [262, 618],
      ];
      const handles = [...document.querySelectorAll(".handle")];
      return (
        handles.length === 4 &&
        handles.every(
          ({ style }, i) =>
            Math.hypot(
              (100 - parseFloat(style.left)) * 12.8 - expected[i][0],
              parseFloat(style.top) * 7.2 - expected[i][1],
            ) < 5,
        )
      );
    });
  };
  const waitForGreen = async (expected) => {
    await page.waitForFunction((green) => {
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(document.querySelector("video"), 0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[1] > 80 === green;
    }, expected);
  };
  await click("Mirror");
  await page.evaluate(() => window.showPaper(true));
  await waitForGreen(true);
  await aligned();
  await click("Freeze");
  await click("Reset corners");
  await page.evaluate(() => window.fill("#ec3333"));
  await waitForGreen(false);
  // The bright object joins the sheet to the border. Fast CV must decline
  // this frozen frame while Refined CV can still recover its four sides.
  const beforeFast = await handle.getAttribute("style");
  await method.selectOption("fast");
  await click("Detect paper");
  await page.getByText(/Try Refined CV/).waitFor();
  assert.equal(await handle.getAttribute("style"), beforeFast);
  await method.selectOption("refined");
  assert.equal(await page.getByText(/Try Refined CV/).count(), 0);
  assert.equal(await handle.getAttribute("style"), beforeFast);
  await aligned();
  console.log(
    "Initial detection on live and frozen frames and preservation of uncertain corners passed.",
  );
  // Drag through the mirrored left edge, then bring the handle back. Its
  // displayed position must stay accessible even when its source point is not.
  const bottom = button("Bottom left corner");
  const desk = page.locator(".raw");
  const dragBottom = async (dx) => {
    const box = await bottom.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  const deskBox = await desk.boundingBox();
  await dragBottom(-deskBox.width * 0.23);
  const outsideX = () => bottom.evaluate((el) => parseFloat(el.style.left));
  const x = await outsideX();
  assert.ok(x < -6 && x > -9);
  assert.ok((await bottom.boundingBox()).x + 21 >= deskBox.x - 1);
  await bottom.press("Shift+ArrowLeft");
  assert.ok(Math.abs((await outsideX()) - x + 10 / 12.8) < 0.01);
  await dragBottom(deskBox.width * 0.2);
  assert.ok((await outsideX()) > 0);

  await click("Resume");
  await page.evaluate(() => window.showPaper(false, true));
  await waitForGreen(true);
  await click("Freeze");
  await click("Detect paper");
  await page.locator(".extensions").waitFor();
  assert.ok(Math.abs((await outsideX()) + 12.5) < 0.5);
  await click("Rotate 180°");
  await page.evaluate(() => window.fill("#ec3333"));
  await waitForGreen(false);
  await click("Lock corners");
  const second = await openShare();
  // Missing pixels stay white instead of stretching the bright red edge.
  await checkStream(second, 3, 3, [255, 255, 255]);
  await checkStream(second, 50, 50, [236, 51, 51]);
  const partial = await snapshot();
  assert.deepEqual(partial.corner, [255, 255, 255]);
  assert.ok(partial.center[1] < 80);
  await second.close();
  await button("Open share window").waitFor();
  const reopened = await openShare();
  await Promise.all([reopened.waitForEvent("close"), click("Stop camera")]);
  assert.equal(await page.evaluate(() => window.track.readyState), "ended");
  await click("Start camera");
  await page.locator(".extensions").waitFor();
  assert.ok(Math.abs((await outsideX()) + 12.5) < 0.5);
  await click("Reset corners");
  assert.equal(await page.locator(".extensions").count(), 0);
  await click("Stop camera");
  console.log("Clipped page detection, adjustment, white fill and calibration restore passed.");
  await click("Lock corners");
  await page.evaluate(() => {
    window.open = () => null;
  });
  await click("Open share window");
  await page.getByText(/Allow pop-ups/).waitFor();
  await click("Adjust corners");
  await page.evaluate(() => {
    window.mode = "pending";
  });
  await click("Start camera");
  await click("Cancel");
  await page.evaluate(() => window.grant());
  await page.waitForFunction(() => window.track.readyState === "ended");
  await page.evaluate(() => {
    window.mode = "denied";
  });
  await click("Start camera");
  await page.getByText(/Camera access was denied/).waitFor();
  await click("Dismiss error");
  console.log("Live updates, freeze, tracking, persistence, cancellation, cleanup and denial passed.");
  for (const width of [320, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "overflow at " + width,
    );
  }
  // Embedded browsers can disallow native fullscreen. The page still fills the window.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.evaluate(() => Object.defineProperty(document, "fullscreenEnabled", { value: false }));
  await paper.dblclick();
  await checkFullscreen();
  await page.keyboard.press("Escape");
  await button("Lock corners").waitFor();
  console.log("Fullscreen preview, writing view, share window and mobile fallback passed.");
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl" ? null : original.call(this, type, ...args);
    };
  });
  await page.reload();
  await page.getByText(/WebGL is unavailable/).waitFor();
  assert.ok(await button("Save PNG").isDisabled());
  assert.ok(await button("Fullscreen").isDisabled());
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
