import { invert, multiply, Q_IDENTITY } from "./quat";
import type { QuatXYZW } from "../protocol/messages";

export type RelativeMode = "world" | "body";
export type Calib = { qCalibInv: QuatXYZW; qRest: QuatXYZW } | null; // null = calib off

export function makeCalib(qWorld: QuatXYZW, qRest: QuatXYZW = Q_IDENTITY): NonNullable<Calib> {
  return { qCalibInv: invert(qWorld), qRest };
}

/** 默认。qOut = qWorld ⊗ qCalib⁻¹ ⊗ qRest */
export function applyCalibWorld(qWorld: QuatXYZW, calib: NonNullable<Calib>): QuatXYZW {
  return multiply(multiply(qWorld, calib.qCalibInv), calib.qRest);
}

/** debug。qOut = qRest ⊗ qCalib⁻¹ ⊗ qWorld */
export function applyCalibBody(qWorld: QuatXYZW, calib: NonNullable<Calib>): QuatXYZW {
  return multiply(multiply(calib.qRest, calib.qCalibInv), qWorld);
}

export function applyCalib(
  qWorld: QuatXYZW,
  calib: Calib,
  mode: RelativeMode = "world",
): QuatXYZW {
  if (!calib) return qWorld; // calib=off：绝对锚点可见
  return mode === "world" ? applyCalibWorld(qWorld, calib) : applyCalibBody(qWorld, calib);
}
