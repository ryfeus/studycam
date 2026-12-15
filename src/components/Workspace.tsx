import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Expand,
  FileText,
  FlipHorizontal2,
  ImageIcon,
  LockKeyhole,
  MonitorUp,
  MonitorX,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scan,
  ScanLine,
  ShieldCheck,
  Shrink,
  ScanSearch,
  Focus,
} from "lucide-react";
import type { useCamera } from "../hooks/useCamera";
import { usePageFullscreen } from "../hooks/usePageFullscreen";
import { useProjection } from "../hooks/useProjection";
import { useShareWindow } from "../hooks/useShareWindow";
import { usePaperDetection } from "../hooks/usePaperDetection";
import {
  defaultCorners,
  loadCalibration,
  neutral,
  outputSize,
  ratios,
  sampleSize,
  saveCalibration,
} from "../lib/calibration";
import { pageToSource } from "../lib/geometry/homography";
import { detectionMethods, type DetectionMethod } from "../lib/geometry/detectionMethods";
import { CORNER_ORDER, outsideFrame } from "../lib/geometry/points";
import type { Size } from "../lib/geometry/coordinateMapping";
import type { Calibration, Corners, Paper, Rotation } from "../types/calibration";
import { CalibrationOverlay } from "./CalibrationOverlay";
import { AdjustPanel } from "./AdjustPanel";

type Props = { camera: ReturnType<typeof useCamera>["camera"] };

// Fit both the camera image and any off-camera handles in the desk stage.
// Keep the initial space during a drag back into the image, until release.
function deskFrame(size: Size, corners: Corners, start: Corners | null, mirrored: boolean) {
  const points = CORNER_ORDER.map((key) => corners[key]);
  if (start) points.push(...CORNER_ORDER.map((key) => start[key]));
  const xs = points.map((p) => p.x / size.width);
  const ys = points.map((p) => p.y / size.height);
  const left = -Math.min(0, ...xs);
  const right = Math.max(1, ...xs) - 1;
  const top = -Math.min(0, ...ys);
  const bottom = Math.max(1, ...ys) - 1;
  const ratio = size.width / size.height;
  return {
    aspectRatio: ratio,
    width: `min(${100 / (1 + left + right)}cqw, ${(100 * ratio) / (1 + top + bottom)}cqh)`,
    transform: `translate(${(left - right) * (mirrored ? -50 : 50)}%, ${(top - bottom) * 50}%)`,
  };
}

export function Workspace({ camera }: Props) {
  const size = camera?.size ?? sampleSize;
  const storageKey = camera && `studycam:v1:${camera.deviceId}:${size.width}x${size.height}`;
  const [calibration, setCalibration] = useState(() => loadCalibration(size, storageKey));
  const { corners, paper, rotation, mirrored } = calibration;
  const [dragStart, setDragStart] = useState<Corners | null>(null);
  const [locked, setLocked] = useState(false);
  const [adjustments, setAdjustments] = useState(neutral);
  const [resolution, setResolution] = useState(1440);
  const [sample, setSample] = useState<HTMLImageElement | null>(null);
  const [frozen, setFrozen] = useState<HTMLCanvasElement | null>(null);
  const [message, setMessage] = useState("");
  const { pageRef, full, toggleFull } = usePageFullscreen();
  const media = useRef<HTMLDivElement>(null);
  const still = useRef<HTMLDivElement>(null);
  const frame = frozen ?? camera?.video ?? sample;
  const detection = usePaperDetection({
    frame,
    size,
    corners,
    onChange: (next) => setCalibration((current) => ({ ...current, corners: next })),
  });

  // Keep the same video and stream while switching between views.
  useLayoutEffect(() => {
    if (!camera || !media.current) return;
    media.current.append(camera.video);
    return () => camera.video.remove();
  }, [camera]);

  useLayoutEffect(() => {
    if (!frozen) return;
    still.current?.append(frozen);
    return () => frozen.remove();
  }, [frozen]);

  const view = useMemo(
    () => ({
      transform: pageToSource(calibration.corners, size, calibration.rotation),
      sourceSize: size,
      size: outputSize(calibration, resolution),
      adjustments,
    }),
    [calibration, size, resolution, adjustments],
  );
  const { canvasRef, error, capture, redraw } = useProjection(frame, view);
  const share = useShareWindow(canvasRef, redraw, locked && !error && !!frame);

  function change(patch: Partial<Calibration>) {
    const next = { ...calibration, ...patch };
    setCalibration(next);
    if (locked) saveCalibration(storageKey, next);
  }

  function freeze() {
    if (!camera || frozen) return setFrozen(null);
    const still = document.createElement("canvas");
    still.width = size.width;
    still.height = size.height;
    const context = still.getContext("2d");
    if (!context) return setMessage("Could not freeze this frame.");
    context.drawImage(camera.video, 0, 0);
    setFrozen(still);
  }

  function lock() {
    detection.track(false);
    saveCalibration(storageKey, calibration);
    setFrozen(null);
    setMessage("");
    setLocked(true);
  }

  return (
    <main className={locked ? "container workspace locked" : "container workspace"}>
      <div className="intro">
        <h1>Set up your page</h1>
        <p>
          {CORNER_ORDER.some((key) => outsideFrame(corners[key], size))
            ? "Dashed lines extend past the camera frame. Missing areas appear white."
            : "Drag the handles to the paper corners, even beyond the camera frame."}
        </p>
      </div>

      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {share.error && (
        <p className="notice" role="alert">
          {share.error}
        </p>
      )}
      {share.open && (
        <p className="share-note" role="status">
          In your meeting app, share the window named <strong>StudyCam Page</strong>.
        </p>
      )}
      {detection.message && (
        <p className="notice" role="status">
          {detection.message}
        </p>
      )}
      <div className="views">
        <section className="desk" aria-label="Desk view">
          <div className="row view-heading">
            <h2>
              <Scan />
              Desk view
              <span className="source-badge">
                {camera ? (
                  <>
                    <i className={frozen ? "paused" : ""} />
                    {frozen ? "Frozen" : "Live"}
                  </>
                ) : (
                  <>
                    <ImageIcon />
                    Sample
                  </>
                )}
              </span>
            </h2>
            <div className="tools desk-tools">
              {camera && (
                <button
                  className="tool"
                  onClick={freeze}
                  aria-label={frozen ? "Resume" : "Freeze"}
                  title={frozen ? "Resume" : "Freeze"}
                >
                  {frozen ? <Play /> : <Pause />}
                  <span className="compact-label">{frozen ? "Resume" : "Freeze"}</span>
                </button>
              )}
              <div className="detection-tools">
                <select
                  aria-label="Paper detection method"
                  value={detection.method}
                  disabled={detection.detecting}
                  onChange={(event) => detection.selectMethod(event.target.value as DetectionMethod)}
                >
                  {Object.entries(detectionMethods).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                <button
                  className="tool"
                  aria-label="Detect paper"
                  disabled={!frame || detection.detecting}
                  onClick={detection.detect}
                >
                  <ScanSearch />
                  <span>
                    Detect<span className="optional"> paper</span>
                  </span>
                </button>
              </div>
              <button
                className="tool"
                aria-label="Reset corners"
                title="Reset corners"
                onClick={() => {
                  detection.track(false);
                  change({ corners: defaultCorners(size, Boolean(camera)) });
                }}
              >
                <RotateCcw />
                <span className="compact-label">
                  Reset<span className="optional"> corners</span>
                </span>
              </button>
            </div>
          </div>
          <div
            className="stage raw"
            style={{ aspectRatio: Math.min(1.8, Math.max(1.5, size.width / size.height)) }}
          >
            <div
              className="frame"
              style={deskFrame(size, corners, dragStart, mirrored)}
              onGotPointerCapture={() => setDragStart(corners)}
              onLostPointerCapture={() => setDragStart(null)}
            >
              <div className={mirrored ? "media mirrored" : "media"} ref={media}>
                {!camera && (
                  <img
                    alt="Sample desk with upside-down handwritten notes about ginkgo leaves"
                    src={`${import.meta.env.BASE_URL}sample-desk.jpg`}
                    onLoad={(event) => setSample(event.currentTarget)}
                    onError={() => setMessage("Sample unavailable. Start your camera to use StudyCam.")}
                  />
                )}
              </div>
              {frozen && <div className={mirrored ? "media mirrored" : "media"} ref={still} />}
              {!locked && (
                <CalibrationOverlay
                  size={size}
                  mirrored={mirrored}
                  corners={corners}
                  onChange={(corners) => {
                    detection.track(false);
                    change({ corners });
                  }}
                />
              )}
            </div>
          </div>
        </section>

        <section
          ref={pageRef}
          className={full ? "page is-fullscreen" : "page"}
          aria-label="Corrected page"
        >
          <div className="row view-heading">
            <h2>
              <FileText />
              {locked ? "Writing view" : "Page preview"}
              {locked && !camera && (
                <span className="source-badge">
                  <ImageIcon />
                  Sample
                </span>
              )}
            </h2>
            <div className="tools">
              {locked && (
                <button
                  className="tool"
                  onClick={() => {
                    detection.track(false);
                    setLocked(false);
                  }}
                >
                  <ScanLine />
                  Adjust corners
                </button>
              )}
              <AdjustPanel
                value={adjustments}
                onChange={setAdjustments}
                resolution={resolution}
                onResolution={setResolution}
              />
              <button
                className="icon"
                aria-label={full ? "Exit fullscreen" : "Fullscreen"}
                title={full ? "Exit fullscreen" : "Fullscreen"}
                disabled={!full && (!!error || !frame)}
                onClick={toggleFull}
              >
                {full ? <Shrink /> : <Expand />}
              </button>
            </div>
          </div>
          <div className="stage corrected">
            <canvas
              aria-label="Perspective-corrected paper"
              ref={canvasRef}
              hidden={Boolean(error) || !frame}
              onDoubleClick={toggleFull}
              style={{
                aspectRatio: view.size.width / view.size.height,
                width: `min(100cqw, ${(100 * view.size.width) / view.size.height}cqh)`,
              }}
            />
            {error && <p role="alert">{error}</p>}
          </div>
        </section>
      </div>

      <div className="row toolbar">
        <div className="tools controls">
          <label>
            Paper size
            <select
              aria-label="Paper size"
              value={paper}
              onChange={(event) => change({ paper: event.target.value as Paper })}
            >
              {Object.keys(ratios).map((key) => (
                <option key={key} value={key}>
                  {key === "Letter" ? "US Letter" : key}
                </option>
              ))}
            </select>
          </label>
          <span className="divider" />
          <div className="rotate-tools" role="group" aria-label="Rotate page">
            {([90, 180] as const).map((degrees) => (
              <button
                key={degrees}
                className="tool"
                title={`Rotate page ${degrees}° clockwise`}
                aria-label={`Rotate ${degrees}°`}
                onClick={() => change({ rotation: ((rotation + degrees) % 360) as Rotation })}
              >
                <RotateCw />
                {degrees}°
              </button>
            ))}
          </div>
          {!locked && (
            <button
              className="tool"
              aria-pressed={mirrored}
              title="Mirror desk view only"
              onClick={() => change({ mirrored: !mirrored })}
            >
              <FlipHorizontal2 />
              Mirror
            </button>
          )}
          {locked && camera && (
            <button
              className="tool"
              aria-pressed={detection.tracking}
              onClick={() => detection.track(!detection.tracking)}
            >
              <Focus />
              Track paper
            </button>
          )}
        </div>
        <div className="tools">
          <button className="secondary" onClick={capture} disabled={!!error || !frame}>
            <Download />
            Save PNG
          </button>
          {locked ? (
            <button className="primary" onClick={share.toggle} disabled={!!error || !frame}>
              {share.open ? <MonitorX /> : <MonitorUp />}
              {share.open ? "Close share window" : "Open share window"}
            </button>
          ) : (
            <button className="primary" onClick={lock} disabled={!!error || !frame}>
              <LockKeyhole />
              Lock corners
            </button>
          )}
        </div>
      </div>
      <div className="privacy">
        <ShieldCheck />
        Everything stays on your device
      </div>
    </main>
  );
}
