import type { QuatXYZW } from "../protocol/messages";
import { clone, slerp } from "./quat";

export const DEFAULT_AV_DELAY_MS = 180;
export const MIN_AV_DELAY_MS = 0;
export const MAX_AV_DELAY_MS = 400;

/** Horizon > max slider delay so sample(now - 400) still has a left neighbor. */
const DEFAULT_HORIZON_MS = 2000;

type Sample = { t: number; q: QuatXYZW };

export type DelayBuffer = {
  push(now: number, q: QuatXYZW): void;
  sample(at: number): QuatXYZW | null;
  clear(): void;
};

export function clampAvDelayMs(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_AV_DELAY_MS;
  return Math.min(MAX_AV_DELAY_MS, Math.max(MIN_AV_DELAY_MS, ms));
}

/**
 * Pose delay buffer keyed by studio receive time (`performance.now()`).
 * Never key by phone `msg.t` — the two documents have independent origins.
 */
export function createDelayBuffer(horizonMs = DEFAULT_HORIZON_MS): DelayBuffer {
  const samples: Sample[] = [];

  function prune(newest: number): void {
    const cutoff = newest - horizonMs;
    while (samples.length > 1 && samples[1]!.t <= cutoff) samples.shift();
  }

  return {
    push(now, q) {
      if (!Number.isFinite(now)) return;
      const last = samples[samples.length - 1];
      if (last && now < last.t) return;
      if (last && now === last.t) {
        last.q = clone(q);
        return;
      }
      samples.push({ t: now, q: clone(q) });
      prune(now);
    },
    sample(at) {
      if (samples.length === 0) return null;
      const first = samples[0]!;
      if (at <= first.t) return clone(first.q);
      const last = samples[samples.length - 1]!;
      if (at >= last.t) return clone(last.q);
      let lo = 0;
      let hi = samples.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (samples[mid]!.t <= at) lo = mid;
        else hi = mid;
      }
      const a = samples[lo]!;
      const b = samples[hi]!;
      const span = b.t - a.t;
      const t = span <= 0 ? 1 : (at - a.t) / span;
      return slerp(a.q, b.q, t);
    },
    clear() {
      samples.length = 0;
    },
  };
}
