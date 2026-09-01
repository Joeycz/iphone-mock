/** Shared dimensions for the current hero device. All values are in meters. */
export const PHONE_17_PRO_MAX = {
  bodyW: 78e-3,
  bodyH: 163.4e-3,
  bodyD: 8.75e-3,
  screenW: 72.9e-3,
  screenH: 158.3e-3,
  screenRadius: 9.5e-3,
  /** The downloaded GLB faces -Z before the rig's Y half-turn. */
  assetScreenZ: -3.52e-3,
  islandW: 19.97e-3,
  islandH: 5.86e-3,
  islandTop: 1.9e-3,
  frontGlassZ: 4.375e-3,
  screenZ: 4.525e-3,
  islandZ: 4.575e-3,
} as const;

/** Backwards-compatible export for callers that used the original size token. */
export const PHONE_61 = PHONE_17_PRO_MAX;
