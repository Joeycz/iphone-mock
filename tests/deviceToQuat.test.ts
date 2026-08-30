import { describe, expect, it } from "vitest";
import { Euler, MathUtils, Quaternion } from "three";
import { buildPhonePose } from "../src/net/phoneSocket.ts";
import { deviceToThreeQuat } from "../src/pose/deviceToQuat.ts";
import {
  Q1,
  Q_IDENTITY,
  angleBetween,
  axisAngle,
  multiply,
  rotateVec,
} from "../src/pose/quat.ts";
import type { QuatXYZW } from "../src/protocol/messages.ts";

const EPS = 1e-5;

/** Contrast-only: qEuler ⊗ q1 ⊗ qZ(−orient). Must not be the default converter. */
function deviceToThreeQuatWithOrient(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
  orientDeg: number,
): QuatXYZW {
  const q = deviceToThreeQuat(alphaDeg, betaDeg, gammaDeg);
  const qZ = axisAngle(0, 0, 1, (-orientDeg * Math.PI) / 180);
  return multiply(q, qZ);
}

function threeOracle(alpha: number, beta: number, gamma: number): Quaternion {
  const euler = new Euler(
    MathUtils.degToRad(beta),
    MathUtils.degToRad(alpha),
    MathUtils.degToRad(-gamma),
    "YXZ",
  );
  const qEuler = new Quaternion().setFromEuler(euler);
  const q1 = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
  return qEuler.multiply(q1);
}

function expectQuat(q: QuatXYZW, x: number, y: number, z: number, w: number, eps = EPS): void {
  expect(Math.abs(q.x - x), "x").toBeLessThan(eps);
  expect(Math.abs(q.y - y), "y").toBeLessThan(eps);
  expect(Math.abs(q.z - z), "z").toBeLessThan(eps);
  expect(Math.abs(q.w - w), "w").toBeLessThan(eps);
}

function expectVec(
  v: { x: number; y: number; z: number },
  x: number,
  y: number,
  z: number,
  eps = EPS,
): void {
  expect(Math.abs(v.x - x), "vx").toBeLessThan(eps);
  expect(Math.abs(v.y - y), "vy").toBeLessThan(eps);
  expect(Math.abs(v.z - z), "vz").toBeLessThan(eps);
}

describe("deviceToThreeQuat anchors", () => {
  it("(0,90,0) hero is identity: +Z and +Y stay world", () => {
    const q = deviceToThreeQuat(0, 90, 0);
    expectQuat(q, 0, 0, 0, 1);
    expect(angleBetween(q, Q_IDENTITY)).toBeLessThan(EPS);
    expectVec(rotateVec(q, { x: 0, y: 0, z: 1 }), 0, 0, 1);
    expectVec(rotateVec(q, { x: 0, y: 1, z: 0 }), 0, 1, 0);
  });

  it("(0,0,0) flat is Q1: screen faces +Y", () => {
    const q = deviceToThreeQuat(0, 0, 0);
    expectQuat(q, Q1.x, Q1.y, Q1.z, Q1.w);
    expectVec(rotateVec(q, { x: 0, y: 0, z: 1 }), 0, 1, 0);
  });

  it("(45,90,0) is Ry(45°) and +Y is unchanged", () => {
    const q = deviceToThreeQuat(45, 90, 0);
    const ry = axisAngle(0, 1, 0, Math.PI / 4);
    expectQuat(q, 0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8));
    expect(angleBetween(q, ry)).toBeLessThan(EPS);
    expectVec(rotateVec(q, { x: 0, y: 1, z: 0 }), 0, 1, 0);
  });

  it("(0,90,30) is world Ry(30°) not local-X roll", () => {
    const q = deviceToThreeQuat(0, 90, 30);
    const ry = axisAngle(0, 1, 0, Math.PI / 6);
    expectQuat(q, 0, 0.258819045, 0, 0.965925826);
    expect(angleBetween(q, ry)).toBeLessThan(EPS);
    expectVec(rotateVec(q, { x: 0, y: 1, z: 0 }), 0, 1, 0);
    expectVec(rotateVec(q, { x: 0, y: 0, z: 1 }), 0.5, 0, 0.866025404);
    const localXRollY = rotateVec(axisAngle(1, 0, 0, Math.PI / 6), { x: 0, y: 1, z: 0 });
    expect(Math.abs(localXRollY.y - 1)).toBeGreaterThan(0.1);
  });

  it("orient=90 must not change the default converter", () => {
    const a = deviceToThreeQuat(0, 90, 0);
    const withOrient = deviceToThreeQuatWithOrient(0, 90, 0, 90);
    const rz = axisAngle(0, 0, 1, -Math.PI / 2);
    expect(angleBetween(a, Q_IDENTITY)).toBeLessThan(EPS);
    expect(angleBetween(withOrient, rz)).toBeLessThan(EPS);
    expect(angleBetween(a, withOrient)).toBeGreaterThan(1);
  });

  it("matches three.js YXZ ⊗ q1 oracle without screen orient", () => {
    for (const [a, b, g] of [
      [0, 90, 0],
      [0, 0, 0],
      [45, 90, 0],
      [0, 90, 30],
      [12, 40, -8],
    ] as const) {
      const q = deviceToThreeQuat(a, b, g);
      const t = threeOracle(a, b, g);
      expect(angleBetween(q, { x: t.x, y: t.y, z: t.z, w: t.w })).toBeLessThan(EPS);
    }
  });
});

describe("phone send path", () => {
  it("buildPhonePose writes deviceToThreeQuat and keeps orient on the message", () => {
    const msg0 = buildPhonePose(3, 12.5, {
      alpha: 0,
      beta: 90,
      gamma: 0,
      orient: 90,
      absolute: false,
    });
    const msg1 = buildPhonePose(4, 13, {
      alpha: 0,
      beta: 90,
      gamma: 0,
      orient: 0,
      absolute: false,
    });
    expect(msg0.orient).toBe(90);
    expect(msg0.alpha).toBe(0);
    expect(msg0.beta).toBe(90);
    expect(msg0.gamma).toBe(0);
    expect(angleBetween(msg0.q, Q_IDENTITY)).toBeLessThan(EPS);
    expect(angleBetween(msg0.q, msg1.q)).toBeLessThan(EPS);
    const yaw = buildPhonePose(5, 14, {
      alpha: 45,
      beta: 90,
      gamma: 0,
      orient: 90,
      absolute: false,
    });
    expect(angleBetween(yaw.q, axisAngle(0, 1, 0, Math.PI / 4))).toBeLessThan(EPS);
  });
});
