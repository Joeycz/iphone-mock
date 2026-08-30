import type { QuatXYZW } from "../protocol/messages";

export const EPS = 1e-6;
export const Q_IDENTITY: QuatXYZW = { x: 0, y: 0, z: 0, w: 1 };
export const Q1: QuatXYZW = { x: -Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }; // -π/2 around X

export function clone(q: QuatXYZW): QuatXYZW {
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

export function dot(a: QuatXYZW, b: QuatXYZW): number {
  return a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
}

export function lengthSq(q: QuatXYZW): number {
  return dot(q, q);
}

export function normalize(q: QuatXYZW): QuatXYZW {
  const ls = lengthSq(q);
  if (ls < EPS * EPS) return { ...Q_IDENTITY };
  const inv = 1 / Math.sqrt(ls);
  return { x: q.x * inv, y: q.y * inv, z: q.z * inv, w: q.w * inv };
}

export function conjugate(q: QuatXYZW): QuatXYZW {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

/** 单位四元数的逆 = 共轭。非单位输入先 normalize。 */
export function invert(q: QuatXYZW): QuatXYZW {
  return conjugate(normalize(q));
}

export function negate(q: QuatXYZW): QuatXYZW {
  return { x: -q.x, y: -q.y, z: -q.z, w: -q.w };
}

export function multiply(a: QuatXYZW, b: QuatXYZW): QuatXYZW {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function axisAngle(ax: number, ay: number, az: number, rad: number): QuatXYZW {
  const h = rad / 2,
    s = Math.sin(h);
  return normalize({ x: ax * s, y: ay * s, z: az * s, w: Math.cos(h) });
}

/** Three.js Euler order 'YXZ'：x=β, y=α, z=−γ */
export function eulerYXZToQuat(x: number, y: number, z: number): QuatXYZW {
  const c1 = Math.cos(x / 2),
    c2 = Math.cos(y / 2),
    c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2),
    s2 = Math.sin(y / 2),
    s3 = Math.sin(z / 2);
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 - s1 * s2 * c3,
    w: c1 * c2 * c3 + s1 * s2 * s3,
  };
}

export function shortest(from: QuatXYZW, to: QuatXYZW): QuatXYZW {
  return dot(from, to) < 0 ? negate(to) : to;
}

/** 测地线角：2 acos(|dot|)，单位四元数，范围 [0, π] */
export function angleBetween(a: QuatXYZW, b: QuatXYZW): number {
  const d = Math.min(1, Math.abs(dot(normalize(a), normalize(b))));
  return 2 * Math.acos(d);
}

export function slerp(a: QuatXYZW, b: QuatXYZW, t: number): QuatXYZW {
  const aN = normalize(a);
  let bN = normalize(b);
  let cosΩ = dot(aN, bN);
  if (cosΩ < 0) {
    bN = negate(bN);
    cosΩ = -cosΩ;
  }
  if (cosΩ > 1 - 1e-6) {
    return normalize({
      x: aN.x + t * (bN.x - aN.x),
      y: aN.y + t * (bN.y - aN.y),
      z: aN.z + t * (bN.z - aN.z),
      w: aN.w + t * (bN.w - aN.w),
    });
  }
  const Ω = Math.acos(Math.min(1, cosΩ));
  const sinΩ = Math.sin(Ω);
  const s0 = Math.sin((1 - t) * Ω) / sinΩ;
  const s1 = Math.sin(t * Ω) / sinΩ;
  return {
    x: s0 * aN.x + s1 * bN.x,
    y: s0 * aN.y + s1 * bN.y,
    z: s0 * aN.z + s1 * bN.z,
    w: s0 * aN.w + s1 * bN.w,
  };
}

export function rotateVec(q: QuatXYZW, v: { x: number; y: number; z: number }) {
  const p: QuatXYZW = { x: v.x, y: v.y, z: v.z, w: 0 };
  const r = multiply(multiply(q, p), invert(q));
  return { x: r.x, y: r.y, z: r.z };
}
