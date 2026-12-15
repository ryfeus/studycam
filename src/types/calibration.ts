export type Point = { x: number; y: number };
export type Corners = {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
};

export type CornerKey = keyof Corners;
export type Paper = "Letter" | "A4" | "Square";
export type Rotation = 0 | 90 | 180 | 270;

export type Calibration = {
  corners: Corners;
  rotation: Rotation;
  paper: Paper;
  mirrored: boolean;
};

export type Adjustments = {
  brightness: number;
  contrast: number;
  sharpen: number;
  filter: "color" | "grayscale" | "ink";
  threshold: number;
};

export type Frame = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement;
