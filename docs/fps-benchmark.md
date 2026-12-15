# StudyCam frame rates

With a simulated 30 FPS camera, the share window kept up at the default 1,440 px page size on both Metal and SwiftShader. With a 60 FPS camera, Metal delivered 60 FPS at that size. On SwiftShader, lowering **Adjust → Long edge** from 1,440 to 1,080 px raised the share window from 45.4 to 59.1 FPS.

## Live page

These measurements come from the production [StudyCam](../README.md) build served locally on December 14, 2026. The test used an Apple M1 Max running macOS 26.6.2 and headless Chromium 153.0.8010.12. Chromium simulated a 1,920 × 1,080 webcam. It reported ANGLE Metal on the Apple GPU for the hardware runs and SwiftShader on the CPU for the software runs.

Each column gives the measured output in frames per second for the indicated camera rate. The writing row counts WebGL draws with sharing off. The share rows count video frames submitted for presentation in the **StudyCam Page** window. The measurement stops before a meeting app captures, compresses or transmits the page.

| Output and long edge | Metal at 30 | SwiftShader at 30 | Metal at 60 | SwiftShader at 60 |
| --- | ---: | ---: | ---: | ---: |
| Writing, 1,440 px | 30.0 | 30.0 | 60.0 | 59.7 |
| Share, 1,080 px | 30.0 | 30.0 | 60.0 | 59.1 |
| Share, 1,440 px (default) | 30.0 | 30.0 | 60.0 | 45.4 |
| Share, 1,920 px | 30.0 | 29.4 | 60.0 | 31.7 |
| Share, 1,440 px with 50% sharpening | 30.0 | 30.0 | 60.0 | 41.3 |

The [benchmark](../tests/benchmark.mjs) uses a US Letter page in color with locked corners and tracking off. Sharpening is off unless specified. Each value is the median of three four-second samples after 1.5 seconds of warmup. A difference of one frame in a sample changes the reading by 0.25 FPS.

## Rendering a single page repeatedly

The [isolated test](../tests/renderer.mjs) measures how fast the [WebGL renderer](../src/lib/webgl/WarpRenderer.ts) can upload and correct frames without waiting for a camera or display. It alternates between two 1,920 × 1,080 canvases and reads a changing pixel after every seven draws to verify that rendering finished.

| Long edge | Metal FPS | SwiftShader FPS | Metal speedup |
| --- | ---: | ---: | ---: |
| 1,080 px | 258 | 169 | 1.5× |
| 1,440 px | 257 | 134 | 1.9× |
| 1,920 px | 252 | 97 | 2.6× |
| 1,440 px with 50% sharpening | 259 | 79 | 3.3× |

This test runs after the camera stops. Each command warms up for half a second per setting and collects three one-second samples. The table uses the median of all six samples across both commands, rounded to the nearest frame per second. These rates exclude capture, display and streaming.

## Reproduce

Use Node.js 24 and npm. From the repository root, run each command separately.

```sh
npm ci
npx playwright install chromium
npm run bench:fps
npm run bench:fps -- 60
```

Allow about three minutes per benchmark. Each command builds the Pages version, serves it on localhost and starts separate Chromium sessions for hardware and software WebGL. It checks the simulated camera settings and renderer, then prints each median followed by its three samples. The isolated test loads separately and stays out of the deployed site.

The comparison requires both a working hardware backend and SwiftShader. A machine limited to software rendering will fail the hardware check. Browser version, display scheduling and other workloads can change the results.
