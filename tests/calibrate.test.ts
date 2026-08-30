import { describe, expect, it } from "vitest";
import { applyCalib, makeCalib } from "../src/pose/calibrate.ts";
import { deviceToThreeQuat } from "../src/pose/deviceToQuat.ts";
import { Q_IDENTITY, angleBetween, axisAngle, rotateVec } from "../src/pose/quat.ts";

describe("calibrate", () => {
  it("calib=off (0,90,0) is identity", () => {
    const q = applyCalib(deviceToThreeQuat(0, 90, 0), null);
    expect(angleBetween(q, Q_IDENTITY)).toBeLessThan(1e-5);
  });

  it("world calib at a pitched pose: +alpha is Ry(45°) and +Y stays up", () => {
    const calib = makeCalib(deviceToThreeQuat(0, 60, 0));
    const q = applyCalib(deviceToThreeQuat(45, 60, 0), calib, "world");
    const ry = axisAngle(0, 1, 0, Math.PI / 4);
    expect(angleBetween(q, ry)).toBeLessThan(1e-4);
    const y = rotateVec(q, { x: 0, y: 1, z: 0 });
    expect(y.x).toBeCloseTo(0, 4);
    expect(y.y).toBeCloseTo(1, 4);
    expect(y.z).toBeCloseTo(0, 4);
  });

  it("body calib at the same pitched pose is not Ry(45°)", () => {
    const calib = makeCalib(deviceToThreeQuat(0, 60, 0));
    const q = applyCalib(deviceToThreeQuat(45, 60, 0), calib, "body");
    const ry = axisAngle(0, 1, 0, Math.PI / 4);
    expect(angleBetween(q, ry)).toBeGreaterThan(0.05);
  });

  it("calibrating at current qWorld yields qRest", () => {
    const qWorld = deviceToThreeQuat(12, 48, -7);
    const calib = makeCalib(qWorld);
    expect(angleBetween(applyCalib(qWorld, calib, "world"), Q_IDENTITY)).toBeLessThan(1e-6);
    expect(angleBetween(applyCalib(qWorld, calib, "body"), Q_IDENTITY)).toBeLessThan(1e-6);
  });

  it("makeCalib at any slider pose then applyCalib is identity", () => {
    for (const [a, b, g] of [
      [0, 90, 0],
      [30, 40, 10],
      [180, 0, -20],
    ] as const) {
      const qWorld = deviceToThreeQuat(a, b, g);
      const q = applyCalib(qWorld, makeCalib(qWorld), "world");
      expect(angleBetween(q, Q_IDENTITY)).toBeLessThan(1e-6);
    }
  });
});
