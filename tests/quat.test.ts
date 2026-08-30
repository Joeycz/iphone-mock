import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  Q1,
  Q_IDENTITY,
  angleBetween,
  axisAngle,
  invert,
  negate,
  normalize,
  slerp,
} from "../src/pose/quat.ts";

describe("src/pose isolation", () => {
  it("production pose math does not import three or react", () => {
    const dir = join(process.cwd(), "src/pose");
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".ts")) continue;
      const src = readFileSync(join(dir, name), "utf8");
      expect(src, name).not.toMatch(/from\s+["']three["']/);
      expect(src, name).not.toMatch(/from\s+["']three\//);
      expect(src, name).not.toMatch(/from\s+["']react["']/);
      expect(src, name).not.toMatch(/from\s+["']react\//);
    }
  });
});

describe("quat", () => {
  it("Q1 is −π/2 around X", () => {
    const q = axisAngle(1, 0, 0, -Math.PI / 2);
    expect(angleBetween(q, Q1)).toBeLessThan(1e-6);
  });

  it("invert of a unit quat is its conjugate", () => {
    const q = normalize({ x: 0.1, y: -0.2, z: 0.3, w: 0.9 });
    const inv = invert(q);
    expect(inv.x).toBeCloseTo(-q.x, 6);
    expect(inv.y).toBeCloseTo(-q.y, 6);
    expect(inv.z).toBeCloseTo(-q.z, 6);
    expect(inv.w).toBeCloseTo(q.w, 6);
  });

  it("angleBetween is 2 acos(|dot|)", () => {
    const a = Q_IDENTITY;
    const b = axisAngle(0, 1, 0, 0.4);
    expect(angleBetween(a, b)).toBeCloseTo(0.4, 6);
    expect(angleBetween(a, negate(b))).toBeCloseTo(0.4, 6);
  });

  it("slerp(q, −q, 0.5) stays on the short arc near q", () => {
    const q = axisAngle(0, 1, 0, 0.3);
    const mid = slerp(q, negate(q), 0.5);
    expect(angleBetween(mid, q)).toBeLessThan(1e-5);
  });

  it("JSON roundtrip then normalize+slerp is finite", () => {
    const q = axisAngle(0.2, 0.5, 0.8, 1.1);
    const round = JSON.parse(JSON.stringify(q)) as typeof q;
    const n = normalize(round);
    const s = slerp(Q_IDENTITY, n, 0.3);
    expect(Number.isFinite(n.x) && Number.isFinite(n.w)).toBe(true);
    expect(Number.isFinite(s.x) && Number.isFinite(s.w)).toBe(true);
    expect(Number.isNaN(s.y)).toBe(false);
  });
});
