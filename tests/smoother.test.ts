import { describe, expect, it } from "vitest";
import { Q_IDENTITY, angleBetween, axisAngle, negate, slerp } from "../src/pose/quat.ts";
import { DEFAULT_SMOOTHER, stepSlerp } from "../src/pose/smoother.ts";

describe("smoother", () => {
  it("slerp short-arc of q vs −q stays near q", () => {
    const q = axisAngle(0.3, 0.4, 0.5, 0.8);
    const mid = slerp(q, negate(q), 0.5);
    expect(angleBetween(mid, q)).toBeLessThan(1e-5);
  });

  it("stepSlerp 30 Hz vs 60 Hz reaches the same pose", () => {
    const target = axisAngle(0, 1, 0, 0.3);
    const cfg = DEFAULT_SMOOTHER;
    const n = 15;
    let a = { ...Q_IDENTITY };
    for (let i = 0; i < n; i++) a = stepSlerp(a, target, 1 / 30, 1000 / 30, cfg);
    let b = { ...Q_IDENTITY };
    for (let i = 0; i < 2 * n; i++) b = stepSlerp(b, target, 1 / 60, 1000 / 60, cfg);
    expect(angleBetween(a, b)).toBeLessThan(1e-3);
    expect(angleBetween(a, target)).toBeLessThan(1e-2);
    expect(angleBetween(b, target)).toBeLessThan(1e-2);
  });

  it("a small-gap step blends instead of snapping or holding", () => {
    const display = { ...Q_IDENTITY };
    const target = axisAngle(0, 1, 0, 0.2);
    const out = stepSlerp(display, target, 1 / 60, 1000 / 60);
    const orig = angleBetween(display, target);
    expect(orig).toBeLessThan(DEFAULT_SMOOTHER.snapRad);
    expect(angleBetween(out, display)).toBeGreaterThan(0);
    expect(angleBetween(out, target)).toBeGreaterThan(0);
    expect(angleBetween(out, target)).toBeLessThan(orig);
  });

  it("gap above snapGapMs snaps instead of trailing", () => {
    const target = axisAngle(0, 1, 0, 0.2);
    const out = stepSlerp(Q_IDENTITY, target, 1 / 60, DEFAULT_SMOOTHER.snapGapMs + 1);
    expect(angleBetween(out, target)).toBeLessThan(1e-6);
  });
});
