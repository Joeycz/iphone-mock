import { makeCalib, type Calib, type RelativeMode } from "../pose/calibrate";
import { deviceToThreeQuat } from "../pose/deviceToQuat";
import { clone, Q_IDENTITY } from "../pose/quat";
import { DEFAULT_SMOOTHER, type Smoother } from "../pose/smoother";
import type { PoseMessage, QuatXYZW } from "../protocol/messages";

export const LAMBDA_PRESETS = [10, 18, 32] as const;

export type PhonePoseStore = {
  liveQ: QuatXYZW;
  liveAlpha: number;
  liveBeta: number;
  liveGamma: number;
  liveOrient: number;
  hasLive: boolean;
  /** Studio receive interval; 0 until the first pose so the opener does not snap. */
  lastReceivedAt: number;
  receiveGapMs: number;
  sliderAlpha: number;
  sliderBeta: number;
  sliderGamma: number;
  lastSliderAt: number;
  sliderGapMs: number;
  /** When true, sliders override live even after a phone is sending. */
  useSliders: boolean;
  invertGamma: boolean;
  lambda: number;
  calib: Calib;
  mode: RelativeMode;
  showGizmo: boolean;
  debugLog: boolean;
  qDisplay: QuatXYZW;
};

export type PhonePoseFlags = {
  debug?: boolean;
  relative?: RelativeMode;
  invertGamma?: boolean;
};

export function createPhonePoseStore(flags: PhonePoseFlags = {}): PhonePoseStore {
  return {
    liveQ: { ...Q_IDENTITY },
    liveAlpha: 0,
    liveBeta: 90,
    liveGamma: 0,
    liveOrient: 0,
    hasLive: false,
    lastReceivedAt: 0,
    receiveGapMs: 0,
    sliderAlpha: 0,
    sliderBeta: 90,
    sliderGamma: 0,
    lastSliderAt: 0,
    sliderGapMs: 0,
    useSliders: false,
    invertGamma: flags.invertGamma === true,
    lambda: 18,
    calib: null,
    mode: flags.relative === "body" ? "body" : "world",
    showGizmo: flags.debug === true,
    debugLog: flags.debug === true,
    qDisplay: { ...Q_IDENTITY },
  };
}

export function drivingSliders(store: PhonePoseStore): boolean {
  return store.useSliders || !store.hasLive;
}

export function worldQuat(store: PhonePoseStore): QuatXYZW {
  if (drivingSliders(store)) {
    const gamma = store.invertGamma ? -store.sliderGamma : store.sliderGamma;
    return deviceToThreeQuat(store.sliderAlpha, store.sliderBeta, gamma);
  }
  if (store.invertGamma) {
    return deviceToThreeQuat(store.liveAlpha, store.liveBeta, -store.liveGamma);
  }
  return clone(store.liveQ);
}

export function ingestPose(store: PhonePoseStore, msg: PoseMessage, now = performance.now()): void {
  // Studio receive clock only — phone msg.t must not become gapMs.
  store.receiveGapMs = store.lastReceivedAt === 0 ? 0 : now - store.lastReceivedAt;
  store.lastReceivedAt = now;
  store.liveQ = { x: msg.q.x, y: msg.q.y, z: msg.q.z, w: msg.q.w };
  store.liveAlpha = msg.alpha;
  store.liveBeta = msg.beta;
  store.liveGamma = msg.gamma;
  store.liveOrient = msg.orient;
  store.hasLive = true;
}

export function noteSliderSample(store: PhonePoseStore, now = performance.now()): void {
  store.sliderGapMs = store.lastSliderAt === 0 ? 0 : now - store.lastSliderAt;
  store.lastSliderAt = now;
}

export function calibrateToCurrent(store: PhonePoseStore): void {
  store.calib = makeCalib(worldQuat(store));
}

export function clearCalib(store: PhonePoseStore): void {
  store.calib = null;
}

export function smootherCfg(store: PhonePoseStore): Smoother {
  return { ...DEFAULT_SMOOTHER, lambda: store.lambda };
}
