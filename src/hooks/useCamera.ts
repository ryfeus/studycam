import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraError, CameraErrorCode, VideoDimensions } from "../types/camera";

const messages: Record<CameraErrorCode, string> = {
  "permission-denied": "Camera access was denied. Allow camera access in your browser and try again.",
  "no-camera": "No camera was found. Connect a camera and try again.",
  "insecure-origin": "Camera access requires localhost or HTTPS.",
  "camera-in-use": "The camera is unavailable. Close other apps using it and try again.",
  unsupported: "This browser does not support camera access.",
  unknown: "The camera could not start. Check the device and try again.",
};

function cameraError(code: CameraErrorCode): CameraError {
  return { code, message: messages[code] };
}

export function normalizeCameraError(error: unknown): CameraError {
  switch (error instanceof DOMException && error.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return cameraError("permission-denied");
    case "NotFoundError":
    case "OverconstrainedError":
      return cameraError("no-camera");
    case "NotReadableError":
    case "TrackStartError":
      return cameraError("camera-in-use");
    case "SecurityError":
      return cameraError("insecure-origin");
    default:
      return cameraError("unknown");
  }
}

export const hasCameraSupport = () => Boolean(navigator.mediaDevices?.getUserMedia);
export const hasSecureCameraContext = () => window.isSecureContext;

type Camera = {
  video: HTMLVideoElement;
  size: VideoDimensions;
  deviceId: string;
};

export function useCamera() {
  const [camera, setCamera] = useState<Camera | null>(null);
  const [starting, setStarting] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<AbortController | null>(null);

  const stopCamera = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setStarting(false);
    setCamera(null);
    setDevices([]);
    setError(null);
  }, []);

  async function startCamera(deviceId?: string) {
    stopCamera();
    if (!hasSecureCameraContext()) return setError(messages["insecure-origin"]);
    if (!hasCameraSupport()) return setError(messages.unsupported);
    const session = new AbortController();
    const { signal } = session;
    current.current = session;
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" }),
        },
      });
      const release = () => stream.getTracks().forEach((track) => track.stop());
      if (signal.aborted) return release();

      const video = document.createElement("video");
      signal.addEventListener(
        "abort",
        () => {
          release();
          video.pause();
          video.srcObject = null;
        },
        { once: true },
      );

      const track = stream.getVideoTracks()[0];
      track.addEventListener(
        "ended",
        () => {
          stopCamera();
          setError("The camera disconnected. Reconnect it to resume.");
        },
        { signal },
      );
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (signal.aborted) return;
      const sync = () => {
        const size = { width: video.videoWidth, height: video.videoHeight };
        setCamera({ video, size, deviceId: track.getSettings().deviceId || "default" });
      };
      if (!video.videoWidth || !video.videoHeight) throw new Error("Empty camera frame");
      sync();
      video.addEventListener("resize", sync, { signal });
      setStarting(false);
      if (navigator.mediaDevices.enumerateDevices) {
        const list = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!signal.aborted) setDevices(list.filter((device) => device.kind === "videoinput"));
      }
    } catch (reason) {
      if (signal.aborted) return;
      stopCamera();
      setError(normalizeCameraError(reason).message);
    }
  }

  useEffect(() => {
    window.addEventListener("pagehide", stopCamera);
    return () => {
      window.removeEventListener("pagehide", stopCamera);
      current.current?.abort();
    };
  }, [stopCamera]);

  return { camera, devices, error, starting, startCamera, stopCamera };
}
