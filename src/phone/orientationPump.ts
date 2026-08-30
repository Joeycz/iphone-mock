export const ORIENT_CAP_MS = 16;
export const ORIENT_HEARTBEAT_MS = 1000 / 15;
export const ORIENT_TINY_DEG = 0.05;
export const ORIENT_ZERO_JUNK_MS = 300;

function screenAngleDeg(): number {
  return (screen.orientation?.angle ?? (window as Window & { orientation?: number }).orientation ?? 0) as number;
}

export function startOrientationPump(
  onSample: (e: DeviceOrientationEvent, orient: number) => void,
): () => void {
  const handler = (e: DeviceOrientationEvent) => onSample(e, screenAngleDeg());
  const onOrient = () => {
    /* 下一条 pose 会带新 orient；不改 q */
  };
  window.addEventListener("deviceorientation", handler, { capture: true });
  window.addEventListener("orientationchange", onOrient);
  screen.orientation?.addEventListener("change", onOrient);
  return () => {
    window.removeEventListener("deviceorientation", handler, { capture: true } as AddEventListenerOptions);
    window.removeEventListener("orientationchange", onOrient);
    screen.orientation?.removeEventListener("change", onOrient);
  };
}

export type EulerGate = {
  grantedAt: number;
  lastSentAt: number;
  lastAlpha: number;
  lastBeta: number;
  lastGamma: number;
  hasLast: boolean;
};

export function createEulerGate(grantedAt: number): EulerGate {
  return {
    grantedAt,
    lastSentAt: 0,
    lastAlpha: 0,
    lastBeta: 0,
    lastGamma: 0,
    hasLast: false,
  };
}

export function isFiniteEuler(alpha: number, beta: number, gamma: number): boolean {
  return Number.isFinite(alpha) && Number.isFinite(beta) && Number.isFinite(gamma);
}

/** Smallest change of heading around the 0/360 wrap. */
export function eulerDeltaDeg(a0: number, b0: number, g0: number, a1: number, b1: number, g1: number): number {
  let da = Math.abs(a1 - a0) % 360;
  if (da > 180) da = 360 - da;
  return Math.hypot(da, b1 - b0, g1 - g0);
}

/**
 * Drop iOS null/NaN samples, and the all-zero junk that arrives in the first
 * 300ms after requestPermission (real flat-on-table zeros after that are kept).
 */
export function shouldSendEuler(
  gate: EulerGate,
  now: number,
  alpha: number,
  beta: number,
  gamma: number,
  absolute: boolean,
): boolean {
  if (!isFiniteEuler(alpha, beta, gamma)) return false;
  if (
    now - gate.grantedAt < ORIENT_ZERO_JUNK_MS &&
    alpha === 0 &&
    beta === 0 &&
    gamma === 0 &&
    absolute === false
  ) {
    return false;
  }
  if (gate.lastSentAt !== 0 && now - gate.lastSentAt < ORIENT_CAP_MS) return false;
  if (gate.hasLast) {
    const delta = eulerDeltaDeg(gate.lastAlpha, gate.lastBeta, gate.lastGamma, alpha, beta, gamma);
    if (delta < ORIENT_TINY_DEG && now - gate.lastSentAt < ORIENT_HEARTBEAT_MS) return false;
  }
  return true;
}

export function markEulerSent(gate: EulerGate, now: number, alpha: number, beta: number, gamma: number): void {
  gate.lastSentAt = now;
  gate.lastAlpha = alpha;
  gate.lastBeta = beta;
  gate.lastGamma = gamma;
  gate.hasLast = true;
}
