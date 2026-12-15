export type CameraErrorCode =
  "permission-denied" | "no-camera" | "insecure-origin" | "camera-in-use" | "unsupported" | "unknown";

export type CameraError = {
  code: CameraErrorCode;
  message: string;
};

export type VideoDimensions = {
  width: number;
  height: number;
};
