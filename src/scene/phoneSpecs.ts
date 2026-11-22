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

/**
 * iPhone Duo L-size viewer glTF. Bind pose is open, inner display in XZ facing +Y.
 * Scale 0.01 maps the 15.78×11.04 model-unit inner panel to a 7.6" diagonal.
 */
export const PHONE_DUO = {
  modelScale: 0.01,
  /** Bind +Y (screen up) → studio +Z (toward the camera). */
  rootRotationX: Math.PI / 2,
  innerW: 157.845e-3,
  innerH: 110.359e-3,
  coverW: 77.324e-3,
  coverH: 111.828e-3,
  screenRadius: 8e-3,
  defaultFold: 1 / 3,
  /** Bind-space inner display plane (XZ, facing +Y) used for fold wallpaper handoff. */
  bindPlaneY: 0.2492995,
  bindPlaneW: 15.784506,
  bindPlaneH: 11.03588,
} as const;

export const HERO_DEVICES = ["iphone-17-pro-max", "iphone-duo"] as const;
export type HeroDevice = (typeof HERO_DEVICES)[number];

export function parseHeroDevice(value: string | null | undefined): HeroDevice {
  return value === "duo" || value === "iphone-duo" ? "iphone-duo" : "iphone-17-pro-max";
}

/** Backwards-compatible export for callers that used the original size token. */
export const PHONE_61 = PHONE_17_PRO_MAX;
