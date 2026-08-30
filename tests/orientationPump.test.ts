import { describe, expect, it } from "vitest";
import { buildPhonePose } from "../src/net/phoneSocket.ts";
import { deviceToThreeQuat } from "../src/pose/deviceToQuat.ts";
import { angleBetween } from "../src/pose/quat.ts";
import {
  createEulerGate,
  eulerDeltaDeg,
  markEulerSent,
  ORIENT_CAP_MS,
  ORIENT_HEARTBEAT_MS,
  ORIENT_ZERO_JUNK_MS,
  shouldSendEuler,
} from "../src/phone/orientationPump.ts";

describe("shouldSendEuler", () => {
  it("drops non-finite samples", () => {
    const gate = createEulerGate(0);
    expect(shouldSendEuler(gate, 10, Number.NaN, 90, 0, false)).toBe(false);
    expect(shouldSendEuler(gate, 10, 0, Number.POSITIVE_INFINITY, 0, false)).toBe(false);
  });

  it("drops all-zero junk only in the first 300ms after grant when absolute is false", () => {
    const gate = createEulerGate(1000);
    expect(shouldSendEuler(gate, 1000 + ORIENT_ZERO_JUNK_MS - 1, 0, 0, 0, false)).toBe(false);
    expect(shouldSendEuler(gate, 1000 + ORIENT_ZERO_JUNK_MS, 0, 0, 0, false)).toBe(true);
    expect(shouldSendEuler(gate, 1000 + 10, 0, 0, 0, true)).toBe(true);
  });

  it("caps at ~60 Hz and heartbeats at 15 Hz when the angle is tiny", () => {
    const gate = createEulerGate(0);
    expect(shouldSendEuler(gate, 100, 10, 90, 0, false)).toBe(true);
    markEulerSent(gate, 100, 10, 90, 0);

    expect(shouldSendEuler(gate, 100 + ORIENT_CAP_MS - 1, 10.2, 90.2, 0, false)).toBe(false);
    expect(shouldSendEuler(gate, 100 + ORIENT_CAP_MS, 12, 92, 2, false)).toBe(true);
    markEulerSent(gate, 100 + ORIENT_CAP_MS, 12, 92, 2);

    const stillAt = 100 + ORIENT_CAP_MS + 20;
    expect(shouldSendEuler(gate, stillAt, 12.001, 92.001, 2.001, false)).toBe(false);
    expect(shouldSendEuler(gate, 100 + ORIENT_CAP_MS + ORIENT_HEARTBEAT_MS, 12.001, 92.001, 2.001, false)).toBe(
      true,
    );
  });
});

describe("eulerDeltaDeg", () => {
  it("wraps alpha across 0/360", () => {
    expect(eulerDeltaDeg(359, 0, 0, 1, 0, 0)).toBeCloseTo(2, 5);
  });
});

describe("phone pose q", () => {
  it("buildPhonePose converts euler and keeps orient as a HUD field", () => {
    const sample = {
      alpha: 10,
      beta: 20,
      gamma: 30,
      orient: 90,
      absolute: false,
    };
    const msg = buildPhonePose(3, 12.5, sample);
    expect(msg.type).toBe("pose");
    expect(msg.seq).toBe(3);
    expect(msg.t).toBe(12.5);
    expect(msg.orient).toBe(90);
    expect(msg.alpha).toBe(10);
    expect(msg.beta).toBe(20);
    expect(msg.gamma).toBe(30);
    expect(angleBetween(msg.q, deviceToThreeQuat(10, 20, 30))).toBeLessThan(1e-9);
  });
});
