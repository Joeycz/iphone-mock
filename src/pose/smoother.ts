import { angleBetween, shortest, slerp, clone } from "./quat";
import type { QuatXYZW } from "../protocol/messages";

export type Smoother = {
  lambda: number; // s⁻¹, default 18 → τ ≈ 55ms
  deadbandRad: number; // default 0.003 ≈ 0.17°
  snapRad: number; // default 0.44 ≈ 25°
  snapGapMs: number; // default 200
};

export const DEFAULT_SMOOTHER: Smoother = {
  lambda: 18,
  deadbandRad: 0.003,
  snapRad: 0.44,
  snapGapMs: 200,
};

export function stepSlerp(
  display: QuatXYZW,
  target: QuatXYZW,
  dtSec: number,
  gapMs: number,
  cfg: Smoother = DEFAULT_SMOOTHER,
): QuatXYZW {
  const tgt = shortest(display, target);
  const ang = angleBetween(display, tgt);
  if (gapMs > cfg.snapGapMs || ang > cfg.snapRad) return clone(tgt);
  if (ang < cfg.deadbandRad) return display;
  const a = 1 - Math.exp(-cfg.lambda * dtSec);
  return slerp(display, tgt, a);
}
