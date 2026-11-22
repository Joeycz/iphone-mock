/** Official iPhone Duo wallpaper camera + screen crops, from Lotus WallpaperRenderer. */

export const DUO_INNER_UI = "/models/iphone-duo/ui/lockscreen-inner.avif";
export const DUO_OUTER_UI = "/models/iphone-duo/ui/lockscreen-outer.avif";

export const DUO_WALLPAPER_CAMERA = {
  innerAspect: 1 / 0.703370787,
  outerAspect: 0.687315634,
  overscan: 1.012,
  deadZone: 0.11,
  sensorSize: 0.415,
  open: { focal: 0.356996, zoom: 1.7525, shiftX: -0.03 },
  folded: { focal: 0.83, zoom: 1.30246313, shiftX: 0 },
} as const;

export type WallpaperUv = {
  scale: [number, number];
  shift: [number, number];
  uiScale: [number, number];
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Hinge dead zone: first 11% of opening does not move the wallpaper camera. */
export function wallpaperFold(fold: number): number {
  const { deadZone } = DUO_WALLPAPER_CAMERA;
  return Math.min(1, Math.max(0, (fold - deadZone) / (1 - deadZone)));
}

function projectionScale(focal: number, zoom: number): number {
  return (2 * focal) / DUO_WALLPAPER_CAMERA.sensorSize * zoom;
}

/** Official Wipe script: inner uses 1-fold; outer peaks at half-open. */
export function wipeParams(fold: number, isCover: boolean): { amount: number; position: number } {
  const f = Math.min(1, Math.max(0, fold));
  if (isCover) {
    return { amount: Math.min(1, Math.max(0, 1 - 2 * Math.abs(f - 0.5))) * 0.5, position: 0 };
  }
  return { amount: 1 - f, position: 1 };
}

export function wallpaperUv(fold: number, isCover: boolean, contentAspect = DUO_WALLPAPER_CAMERA.innerAspect): WallpaperUv {
  const t = wallpaperFold(fold);
  const cam = DUO_WALLPAPER_CAMERA;
  const focal = lerp(cam.folded.focal, cam.open.focal, t);
  const zoom = lerp(cam.folded.zoom, cam.open.zoom, t);
  const shiftX = lerp(cam.folded.shiftX, cam.open.shiftX, t);
  const current = projectionScale(focal, zoom);
  const open = projectionScale(cam.open.focal, cam.open.zoom);
  const zoomUv = open / current;

  const frameAspect = cam.innerAspect;
  const coverX = contentAspect > frameAspect ? frameAspect / contentAspect : 1;
  const coverY = contentAspect > frameAspect ? 1 : contentAspect / frameAspect;

  const screenAspect = isCover ? cam.outerAspect : cam.innerAspect;
  const ratio = screenAspect / frameAspect;
  const cropX = Math.min(ratio, 1);
  const cropY = Math.min(1 / ratio, 1);

  const scaleX = coverX * cropX * zoomUv;
  const scaleY = coverY * cropY * zoomUv;
  // Inner pose uses [shift.y, -shift.x]; outer keeps horizontal shift.
  const shift: [number, number] = isCover ? [shiftX * 0.35, 0] : [0, -shiftX * 0.45];
  const over = cam.overscan;
  return { scale: [scaleX, scaleY], shift, uiScale: [over, over] };
}
