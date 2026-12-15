# StudyCam

Turn your laptop webcam into a live document camera. Write on paper at your desk and share an upright view of the page in Zoom or Google Meet.

**[Try StudyCam](https://projects.ryfeus.io/studycam/)** · The sample opens without camera permission.

![StudyCam shows upside-down ginkgo notes at an angle on the left and the same page straightened and upright on the right.](docs/studycam.png)

Try dragging an orange handle on the sample. Click **Detect paper** to find the edges again, then **Lock corners** to see the corrected page on its own. You can try the share window with the sample, too.

## Share your handwriting

1. Click **Start camera** and angle the webcam toward a flat sheet. Leave some desk visible around the edges. Even light and a darker background help.
2. Click **Detect paper**. Use **Freeze** if you need a still frame to adjust the corners. Drag a handle or focus it and use the arrow keys to move one camera pixel at a time. Hold Shift to move ten.
3. Choose the paper size and check the preview. The first time you use a camera, StudyCam rotates the page 180°. Click **180°** to flip it or **90°** for a quarter turn. **Mirror** flips only the desk view.
4. Click **Lock corners** to resume live video and write. Click **Open share window**, then select **StudyCam Page** in your meeting app's window picker. Keep both windows open.

Only the corrected page appears in the share window. Anything inside the outline, including your hand as you write, stays visible. If the browser blocks the pop-up, allow it or double-click the corrected page to go fullscreen and share that window.

Use **Adjust** to sharpen faint lines or switch to black-and-white **Ink**. The same settings apply to the preview, share window and **Save PNG**. **Adjust corners** closes the share window and returns to setup. **Stop camera** releases the camera.

## When the page is hard to see

| What you see | What to try |
| --- | --- |
| The handles stay put after detection | Clear the edges and retry with **Refined CV**, or place the handles yourself. **Fast CV** works best for a fully visible bright sheet on a darker desk. |
| A corner falls outside the frame | Keep part of both adjoining edges visible. StudyCam can estimate their intersection, or you can drag the handle past the frame. Missing pixels appear white. |
| The paper moves while you write | Turn on **Track paper** for small movements. If tracking pauses or the page moves far, use **Adjust corners**. |
| Writing near the far edge looks blurry | Raise the camera or move the sheet closer. Perspective correction can't recover detail the webcam missed. |

## Privacy and browser requirements

StudyCam processes frames in your browser. It requests video only when you start the camera and never uploads frames. The browser remembers your last locked alignment, orientation and paper size for each camera and resolution. Sample adjustments are temporary.

Opening the share window creates a local video stream. You decide when to share it through your meeting app. StudyCam uses window sharing and doesn't install a virtual camera.

Use a browser with WebGL enabled. Camera access requires HTTPS or localhost. The browser tests run in Chromium.

## How it works

The four handles mark the corners in the original camera image. [Refined CV](src/lib/geometry/initialDetection.ts) looks for bright regions and [straight edges](src/lib/geometry/pageLines.ts) in a snapshot up to 960 pixels across. It checks all four sides, then refines the winning outline at camera resolution. An uncertain match leaves the current alignment intact.

Once the corners are set, a [homography](src/lib/geometry/homography.ts) maps each pixel of the rectangular output back to the camera image. The [WebGL shader](src/lib/webgl/WarpRenderer.ts) samples that image and applies the filters in one pass. The [share window](src/hooks/useShareWindow.ts) gets a video stream from the same canvas via `captureStream()`.

The live view can keep drawing without searching for the page on every frame. Optional [tracking](src/lib/geometry/tracking.ts) runs the [Fast CV detector](src/lib/geometry/detectPaper.ts) on an image up to 360 pixels across every 350 ms. It smooths small movements and rejects large jumps.

## Run locally

Use Node.js 24 and npm. If you're on Node.js 22, use version 22.14 or later.

```sh
git clone https://github.com/ryfeus/studycam.git
cd studycam
npm ci
npm run dev
```

Open the localhost URL printed by Vite. To check the app, run the following commands from the repository root.

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The [browser suite](tests/browser.mjs) starts its own local server and uses a simulated webcam. It checks pixels in downloaded PNGs and shared video, along with corner detection, fullscreen, camera cleanup and saved settings.

On an Apple M1 Max with a simulated 60 FPS camera, the share window reached 60 FPS on Metal and 45.4 FPS on software WebGL at the default 1,440 px setting. The [FPS benchmark](docs/fps-benchmark.md) covers other resolutions and explains how to repeat the measurements.

## Deploy

`npm run build` produces a static site in `dist/` for the root of an HTTPS host. The Pages build uses relative URLs so the same files also work under `/studycam/`. To preview the published path locally, run these commands.

```sh
npm run build:pages
npm run test:browser -- --pages --root
npm run test:browser -- --pages
npx vite preview --mode pages --base /studycam/
```

For [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), choose **GitHub Actions** as the source under **Settings → Pages**. The [deployment workflow](.github/workflows/pages.yml) tests the production build and publishes only `dist/` on pushes to `main`. You can also run it manually from **Actions** on `main`.

### Shared project domain

The [account site](https://github.com/ryfeus/ryfeus.github.io) manages `projects.ryfeus.io`. Leave **Custom domain** blank in the StudyCam repository. GitHub Pages [inherits the account domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages#using-a-custom-domain-across-multiple-repositories) and serves this repository at `/studycam/`. Each project deploys independently.

## License and credits

StudyCam uses the [MIT license](LICENSE). The [sample desk image](public/sample-desk.jpg) is AI-generated. The app bundles [React](public/react-LICENSE.txt), [Lucide icons](public/lucide-LICENSE.txt), [Space Grotesk](public/fonts/SpaceGrotesk-OFL.txt) and [IBM Plex Mono](public/fonts/IBMPlexMono-OFL.txt).
