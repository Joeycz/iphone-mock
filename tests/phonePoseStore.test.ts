import { describe, expect, it } from "vitest";
import { createPhonePoseStore, ingestPose } from "../src/scene/phonePoseStore.ts";
import { Q_IDENTITY } from "../src/pose/quat.ts";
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
});
