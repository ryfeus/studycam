import { useRef } from "react";
import { CircleHelp, Video, VideoOff, X } from "lucide-react";
import { useCamera } from "./hooks/useCamera";
import { Workspace } from "./components/Workspace";

export default function App() {
  const guide = useRef<HTMLDialogElement>(null);
  const { camera, error, starting, devices, startCamera, stopCamera } = useCamera();

  return (
    <>
      <header className="topbar">
        <div className="container row">
          <div className="brand">
            <img src={`${import.meta.env.BASE_URL}studycam.svg`} alt="" width="36" height="36" />
            StudyCam
          </div>
          <nav>
            <button
              className="quiet"
              onClick={() => guide.current?.showModal()}
              aria-label="Quick guide"
            >
              <CircleHelp />
              <span className="optional">Quick guide</span>
            </button>
            {camera && devices.length > 1 && (
              <select
                className="devices"
                aria-label="Camera"
                value={camera.deviceId}
                onChange={(event) => void startCamera(event.target.value)}
              >
                {devices.map((device, i) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            )}
            {camera || starting ? (
              <button className="secondary" onClick={stopCamera}>
                <VideoOff />
                {starting ? "Cancel" : "Stop camera"}
              </button>
            ) : (
              <button className="primary" onClick={() => void startCamera()}>
                <Video />
                Start camera
              </button>
            )}
          </nav>
        </div>
      </header>
      {starting && (
        <div className="notice container" role="status">
          Waiting for camera access…
        </div>
      )}
      {error && (
        <div className="notice container" role="alert">
          {error}
          <button aria-label="Dismiss error" onClick={stopCamera}>
            <X />
          </button>
        </div>
      )}
      <Workspace
        key={camera ? `${camera.deviceId}:${camera.size.width}x${camera.size.height}` : "sample"}
        camera={camera}
      />
      <dialog ref={guide} aria-labelledby="guide-title">
        <div className="row">
          <h2 id="guide-title">Quick guide</h2>
          <button className="icon" aria-label="Close guide" onClick={() => guide.current?.close()}>
            <X />
          </button>
        </div>
        <ol>
          <li>
            <strong>Frame the page</strong>Use even light and show as much of the sheet as possible.
            If a corner is cut off, keep part of each adjoining edge visible.
          </li>
          <li>
            <strong>Align the corners</strong>Leave Refined CV selected and click Detect paper.
            You can drag handles beyond the frame. Dashed lines show where the edges continue.
            Missing areas appear white. Use arrow keys for fine adjustments and Shift for larger steps.
          </li>
          <li>
            <strong>Check the preview</strong>Choose the paper size. If the writing is upside down,
            click 180°. Use Adjust to sharpen the text or try the black-and-white ink filter.
            Double-click the page to fill the screen. Press Esc to return.
          </li>
          <li>
            <strong>Lock and write</strong>Lock the corners to resume live video. Track paper can follow
            small movements. If you move the page far, adjust the corners again. Save a PNG whenever you
            like.
          </li>
          <li>
            <strong>Share the page</strong>In writing view, click Open share window. In Zoom or another
            meeting app, share the window named StudyCam Page. The desk view and controls stay in this
            window.
          </li>
        </ol>
        <p>
          Video stays on your device. StudyCam remembers your last locked camera alignment in this
          browser.
        </p>
      </dialog>
    </>
  );
}
