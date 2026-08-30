import { describe, expect, it } from "vitest";
import {
  createDelayBuffer,
  DEFAULT_AV_DELAY_MS,
  MAX_AV_DELAY_MS,
} from "../src/pose/delayBuffer.ts";
import { angleBetween, axisAngle, Q_IDENTITY } from "../src/pose/quat.ts";

const qEarly = Q_IDENTITY;
const qLate = axisAngle(0, 1, 0, Math.PI / 2);

describe("delayBuffer receive-time clock", () => {
  it("defaults avDelayMs to 180 with a 0–400 slider range", () => {
    expect(DEFAULT_AV_DELAY_MS).toBe(180);
    expect(MAX_AV_DELAY_MS).toBe(400);
  });

  it("samples by studio receive time and interpolates neighbors", () => {
    const buf = createDelayBuffer();
    buf.push(1000, qEarly);
    buf.push(1100, qLate);

    expect(buf.sample(900)).not.toBeNull();
    expect(angleBetween(buf.sample(900)!, qEarly)).toBeLessThan(1e-5);
    expect(angleBetween(buf.sample(1000)!, qEarly)).toBeLessThan(1e-5);
    expect(angleBetween(buf.sample(1100)!, qLate)).toBeLessThan(1e-5);
    expect(angleBetween(buf.sample(2000)!, qLate)).toBeLessThan(1e-5);

    const mid = buf.sample(1050)!;
    expect(angleBetween(qEarly, mid)).toBeCloseTo(Math.PI / 4, 4);
    expect(angleBetween(mid, qLate)).toBeCloseTo(Math.PI / 4, 4);
  });

  it("sample(now - avDelayMs) returns the pose received avDelayMs ago", () => {
    const buf = createDelayBuffer();
    buf.push(1000, qEarly);
    buf.push(1180, qLate);
    const studioNow = 1180;
    const delayed = buf.sample(studioNow - DEFAULT_AV_DELAY_MS)!;
    expect(angleBetween(delayed, qEarly)).toBeLessThan(1e-5);
    expect(angleBetween(buf.sample(studioNow)!, qLate)).toBeLessThan(1e-5);
  });

  it("proves independence from an unrelated phone document clock", () => {
    // Two synthetic clocks: origins are independent, like two performance.now() documents.
    const phoneT = [50_000, 50_180] as const;
    const studioRecv = [1_000, 1_180] as const;
    const receiveBuf = createDelayBuffer();
    const phoneKeyedBuf = createDelayBuffer();

    receiveBuf.push(studioRecv[0], qEarly);
    receiveBuf.push(studioRecv[1], qLate);
    phoneKeyedBuf.push(phoneT[0], qEarly);
    phoneKeyedBuf.push(phoneT[1], qLate);

    const studioNow = studioRecv[1];
    const at = studioNow - DEFAULT_AV_DELAY_MS; // 1000

    // Correct path: key = studio receive time → pose from 180ms ago.
    expect(angleBetween(receiveBuf.sample(at)!, qEarly)).toBeLessThan(1e-5);

    // Wrong path: key = phone t. Sampling with studio now - delay (1000)
    // is tens of seconds before the first phone key (50000), so the buffer
    // clamps to the first sample forever as studio time advances — a constant.
    expect(angleBetween(phoneKeyedBuf.sample(at)!, qEarly)).toBeLessThan(1e-5);
    expect(angleBetween(phoneKeyedBuf.sample(10_000 - DEFAULT_AV_DELAY_MS)!, qEarly)).toBeLessThan(
      1e-5,
    );

    // Receive-time buffer at a later studio now holds the late pose, not a constant.
    expect(angleBetween(receiveBuf.sample(10_000 - DEFAULT_AV_DELAY_MS)!, qLate)).toBeLessThan(1e-5);

    // Naive offset using *current* clocks: sample(phoneNow - (phoneNow - studioNow))
    // degenerates to sample(studioNow) — no delay.
    const phoneNow = phoneT[1];
    const naiveOffset = phoneNow - studioNow;
    const brokenKey = phoneNow - naiveOffset;
    expect(brokenKey).toBe(studioNow);
    expect(angleBetween(receiveBuf.sample(brokenKey)!, qLate)).toBeLessThan(1e-5);
  });

  it("returns null when empty and ignores phone-t-sized keys on a receive-time buffer", () => {
    const buf = createDelayBuffer();
    expect(buf.sample(0)).toBeNull();
    buf.push(1_000, qEarly);
    buf.push(1_180, qLate);
    // A lookup at the phone clock (~50s) is after the last receive sample → hold last.
    expect(angleBetween(buf.sample(50_000)!, qLate)).toBeLessThan(1e-5);
    buf.clear();
    expect(buf.sample(1_000)).toBeNull();
  });
});
