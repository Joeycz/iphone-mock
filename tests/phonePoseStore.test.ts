import { describe, expect, it } from "vitest";
import { applyCalib, makeCalib } from "../src/pose/calibrate.ts";
import { DEFAULT_AV_DELAY_MS } from "../src/pose/delayBuffer.ts";
import { angleBetween, axisAngle, Q_IDENTITY } from "../src/pose/quat.ts";
import type { PoseMessage } from "../src/protocol/messages.ts";
import {
  createPhonePoseStore,
  ingestPose,
  poseTarget,
  setAvDelayMs,
} from "../src/scene/phonePoseStore.ts";

function poseAt(t: number, seq = 1): PoseMessage {
  return {
    type: "pose",
    seq,
    t,
    alpha: 10,
    beta: 20,
    gamma: 30,
    orient: 90,
    absolute: false,
    q: { ...Q_IDENTITY },
  };
}

describe("phonePoseStore ingestPose", () => {
  it("first gapMs is 0, second is studio receive interval, phone t is ignored, calib stays off", () => {
    const store = createPhonePoseStore();
    expect(store.calib).toBeNull();
    expect(store.receiveGapMs).toBe(0);

    ingestPose(store, poseAt(50_000, 1), 100);
    expect(store.receiveGapMs).toBe(0);
    expect(store.lastReceivedAt).toBe(100);
    expect(store.calib).toBeNull();
    expect(store.hasLive).toBe(true);

    ingestPose(store, poseAt(50_040, 2), 133);
    expect(store.receiveGapMs).toBe(33);
    expect(store.lastReceivedAt).toBe(133);
    expect(store.receiveGapMs).not.toBe(40);
    expect(store.calib).toBeNull();
  });

  it("keys the delay buffer by studio receive time, not overlapping phone t", () => {
    const store = createPhonePoseStore();
    expect(store.avDelayMs).toBe(DEFAULT_AV_DELAY_MS);
    expect(store.liveCapture).toBe(false);

    const qA = axisAngle(0, 1, 0, Math.PI / 2);
    const qB = { ...Q_IDENTITY };
    // Phone t overlaps the sample lookup; studio receive times do not.
    ingestPose(store, { ...poseAt(1000, 1), q: qA }, 5000);
    ingestPose(store, { ...poseAt(1180, 2), q: qB }, 5180);
    store.useSliders = false;
    setAvDelayMs(store, 180);

    const preview = poseTarget(store, 5180);
    expect(angleBetween(preview, qB)).toBeLessThan(1e-4);

    store.liveCapture = true;
    const delayed = poseTarget(store, 5180);
    expect(angleBetween(delayed, qA)).toBeLessThan(1e-4);
    expect(angleBetween(delayed, qB)).toBeGreaterThan(1);
    // Phone-keyed buffer sampled at 5180-180=5000 would hold qB (last phone key 1180).

    store.avDelayMs = 0;
    expect(angleBetween(poseTarget(store, 5180), qB)).toBeLessThan(1e-4);
  });

  it("applies current calib at sample time and skips the buffer when sliders drive", () => {
    const store = createPhonePoseStore();
    const qA = axisAngle(0, 1, 0, Math.PI / 2);
    const qB = axisAngle(0, 1, 0, Math.PI / 4);
    ingestPose(store, { ...poseAt(1000, 1), q: qA }, 5000);
    ingestPose(store, { ...poseAt(1180, 2), q: qB }, 5180);
    store.useSliders = false;
    store.liveCapture = true;
    setAvDelayMs(store, 180);

    store.calib = makeCalib(qB);
    const delayed = poseTarget(store, 5180);
    const expected = applyCalib(qA, store.calib, "world");
    expect(angleBetween(delayed, expected)).toBeLessThan(1e-4);
    expect(angleBetween(delayed, qA)).toBeGreaterThan(1e-3);

    store.useSliders = true;
    store.sliderAlpha = 0;
    store.sliderBeta = 90;
    store.sliderGamma = 0;
    const slider = poseTarget(store, 5180);
    expect(angleBetween(slider, applyCalib(Q_IDENTITY, store.calib, "world"))).toBeLessThan(1e-4);
    expect(angleBetween(slider, expected)).toBeGreaterThan(1e-3);
  });
});
