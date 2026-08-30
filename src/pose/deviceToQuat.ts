import { eulerYXZToQuat, multiply, Q1 } from "./quat";
import type { QuatXYZW } from "../protocol/messages";

const DEG = Math.PI / 180;

/**
 * W3C DeviceOrientation → Three-world quaternion for the phone body.
 * euler.set(beta, alpha, -gamma, 'YXZ'); q = qEuler ⊗ q1(-π/2, X)
 * 不乘 qZ(-orient)。
 */
export function deviceToThreeQuat(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
): QuatXYZW {
  const alpha = (Number.isFinite(alphaDeg) ? alphaDeg : 0) * DEG;
  const beta = (Number.isFinite(betaDeg) ? betaDeg : 0) * DEG;
  const gamma = (Number.isFinite(gammaDeg) ? gammaDeg : 0) * DEG;
  const qEuler = eulerYXZToQuat(beta, alpha, -gamma);
  return multiply(qEuler, Q1);
}
