const DEG = Math.PI / 180;

export const CAMERA_PRESETS = [
  { name: "front", radius: 0.32, phi: 90 * DEG, theta: 0 * DEG, fov: 32 },
  { name: "threeQuarter", radius: 0.34, phi: 78 * DEG, theta: 38 * DEG, fov: 32 },
  { name: "lowAngle", radius: 0.33, phi: 68 * DEG, theta: 18 * DEG, fov: 28 },
] as const;

export type CameraPresetName = (typeof CAMERA_PRESETS)[number]["name"];

export type CameraPreset = (typeof CAMERA_PRESETS)[number];

export const CAMERA_PRESET_MS = 400;

export function getCameraPreset(name: CameraPresetName): CameraPreset {
  return CAMERA_PRESETS.find((p) => p.name === name) ?? CAMERA_PRESETS[0];
}
