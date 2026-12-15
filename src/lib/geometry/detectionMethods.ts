// Keep the selector available before either detector loads.
export const detectionMethods = {
  refined: "Refined CV",
  fast: "Fast CV",
};
export type DetectionMethod = keyof typeof detectionMethods;
export const defaultDetectionMethod: DetectionMethod = "refined";
