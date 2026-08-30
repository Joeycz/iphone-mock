import { describe, expect, it } from "vitest";
import { createPhonePoseStore, ingestPose, poseTarget, setAvDelayMs } from "../src/scene/phonePoseStore.ts";
import { DEFAULT_AV_DELAY_MS } from "../src/pose/delayBuffer.ts";
import { angleBetween, axisAngle, Q_IDENTITY } from "../src/pose/quat.ts";
import type { PoseMessage } from "../src/protocol/messages.ts";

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

  it("keys the delay buffer by studio receive time; preview does not delay", () => {
    const store = createPhonePoseStore();
    expect(store.avDelayMs).toBe(DEFAULT_AV_DELAY_MS);
    expect(store.liveCapture).toBe(false);

    const qA = { ...Q_IDENTITY };
    const qB = axisAngle(0, 1, 0, Math.PI / 2);
    ingestPose(store, { ...poseAt(90_000, 1), q: qA }, 1000);
    ingestPose(store, { ...poseAt(90_180, 2), q: qB }, 1180);
    store.useSliders = false;
    setAvDelayMs(store, 180);

    const preview = poseTarget(store, 1180);
    expect(angleBetween(preview, qB)).toBeLessThan(1e-4);

    store.liveCapture = true;
    const delayed = poseTarget(store, 1180);
    expect(angleBetween(delayed, qA)).toBeLessThan(1e-4);

    store.avDelayMs = 0;
    expect(angleBetween(poseTarget(store, 1180), qB)).toBeLessThan(1e-4);
  });
});
