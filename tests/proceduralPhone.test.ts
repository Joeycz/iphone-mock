import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { countTriangles, PHONE_61, ProceduralPhone } from "../src/scene/ProceduralPhone";

function walkFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(p) : [p];
  });
}

describe("ProceduralPhone", () => {
  it("builds a 61-size group with an independent Screen plane", () => {
    const group = ProceduralPhone.build();
    expect(group.type).toBe("Group");

    const screen = group.getObjectByName("Screen") as THREE.Mesh;
    expect(screen).toBeTruthy();
    expect(screen.material).toBeInstanceOf(THREE.ShaderMaterial);
    expect((screen.material as THREE.ShaderMaterial).toneMapped).toBe(false);
    expect(screen.position.z).toBeCloseTo(PHONE_61.screenZ, 8);
    expect(screen.geometry.type).toBe("PlaneGeometry");
    const params = (screen.geometry as THREE.PlaneGeometry).parameters;
    expect(params.width).toBeCloseTo(PHONE_61.screenW, 8);
    expect(params.height).toBeCloseTo(PHONE_61.screenH, 8);

    expect(group.getObjectByName("Body")).toBeTruthy();
    expect(group.getObjectByName("FrontGlass")).toBeTruthy();
    expect(group.getObjectByName("Island")).toBeTruthy();
    expect(group.getObjectByName("CameraBump")).toBeTruthy();
    expect(group.getObjectByName("Buttons")).toBeTruthy();

    const island = group.getObjectByName("Island") as THREE.Mesh;
    expect(island.position.z).toBeCloseTo(PHONE_61.islandZ, 8);
    expect(island.position.z - screen.position.z).toBeCloseTo(0.05e-3, 8);
    island.geometry.computeBoundingBox();
    const islandTopGap =
      PHONE_61.screenH / 2 - (island.position.y + island.geometry.boundingBox!.max.y);
    expect(islandTopGap).toBeCloseTo(PHONE_61.islandTop, 6);

    const body = group.getObjectByName("Body") as THREE.Mesh;
    body.geometry.computeBoundingBox();
    const bodyBox = body.geometry.boundingBox!;
    const size = bodyBox.getSize(new THREE.Vector3());
    expect(size.x, "body width").toBeCloseTo(PHONE_61.bodyW, 6);
    expect(size.y, "body height").toBeCloseTo(PHONE_61.bodyH, 6);
    expect(size.z, "body depth").toBeCloseTo(PHONE_61.bodyD, 6);

    const glass = group.getObjectByName("FrontGlass") as THREE.Mesh;
    glass.geometry.computeBoundingBox();
    const glassBox = glass.geometry.boundingBox!;
    const glassMaxZ = glass.position.z + glassBox.max.z;
    const bodyFrontZ = body.position.z + bodyBox.max.z;
    expect(glassMaxZ).toBeGreaterThan(bodyFrontZ);
    expect(glassMaxZ).toBeLessThan(PHONE_61.screenZ);
    const glassSize = glassBox.getSize(new THREE.Vector3());
    expect(glassSize.x).toBeLessThan(size.x - 7e-3);
    expect(glassSize.y).toBeLessThan(size.y - 7e-3);

    const tris = countTriangles(group);
    expect(tris).toBeLessThan(8000);
  });
});

describe("phone bundle isolation", () => {
  it("does not import three from src/phone", () => {
    const files = walkFiles(join(process.cwd(), "src/phone"));
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toMatch(/from\s+["']three["']/);
      expect(src).not.toMatch(/from\s+["']@react-three\//);
    }
  });
});

describe("studio canvas constraints", () => {
  it("does not steal the GL context or size from the window", () => {
    const files = walkFiles(join(process.cwd(), "src"));
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/setPixelRatio\(\s*devicePixelRatio/);
      expect(src, file).not.toMatch(/getContext\(\s*["']webgl/);
      expect(src, file).not.toMatch(/gl\.setSize\(\s*window/);
      expect(src, file).not.toMatch(/useGLTF/);
      expect(src, file).not.toMatch(/<Environment[^>]*preset=/);
    }
    const canvasSrc = readFileSync(join(process.cwd(), "src/studio/StudioCanvas.tsx"), "utf8");
    expect(canvasSrc).toMatch(/offsetSize:\s*true/);
  });
});
