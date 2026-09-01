import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { countTriangles, PHONE_17_PRO_MAX, ProceduralPhone } from "../src/scene/ProceduralPhone";

function walkFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(p) : [p];
  });
}

describe("ProceduralPhone", () => {
  it("ships the selected local GLB with its attribution", () => {
    const glb = readFileSync(join(process.cwd(), "public/models/iphone-17-pro-max/iphone-17-pro-max.glb"));
    const attribution = readFileSync(join(process.cwd(), "public/models/iphone-17-pro-max/ATTRIBUTION.txt"), "utf8");
    expect(glb.subarray(0, 4).toString("ascii")).toBe("glTF");
    expect(attribution).toContain("CC BY 4.0");
    expect(attribution).toContain("Ranguel");
  });

  it("builds an iPhone 17 Pro Max group with an independent Screen plane", () => {
    expect(PHONE_17_PRO_MAX.bodyW).toBeCloseTo(78e-3, 8);
    expect(PHONE_17_PRO_MAX.bodyH).toBeCloseTo(163.4e-3, 8);
    expect(PHONE_17_PRO_MAX.bodyD).toBeCloseTo(8.75e-3, 8);
    const group = ProceduralPhone.build();
    expect(group.type).toBe("Group");

    const screen = group.getObjectByName("Screen") as THREE.Mesh;
    expect(screen).toBeTruthy();
    expect(screen.material).toBeInstanceOf(THREE.ShaderMaterial);
    expect((screen.material as THREE.ShaderMaterial).toneMapped).toBe(false);
    expect(screen.position.z).toBeCloseTo(PHONE_17_PRO_MAX.screenZ, 8);
    expect(screen.geometry.type).toBe("PlaneGeometry");
    const params = (screen.geometry as THREE.PlaneGeometry).parameters;
    expect(params.width).toBeCloseTo(PHONE_17_PRO_MAX.screenW, 8);
    expect(params.height).toBeCloseTo(PHONE_17_PRO_MAX.screenH, 8);

    expect(group.getObjectByName("Body")).toBeTruthy();
    expect(group.getObjectByName("FrontGlass")).toBeTruthy();
    expect(group.getObjectByName("Island")).toBeTruthy();
    expect(group.getObjectByName("CameraBump")).toBeTruthy();
    expect(group.getObjectByName("CameraPlateGlass")).toBeTruthy();
    expect(group.getObjectByName("LensUltraWide")).toBeTruthy();
    expect(group.getObjectByName("LiDAR")).toBeTruthy();
    expect(group.getObjectByName("Buttons")).toBeTruthy();
    expect(group.getObjectByName("CameraControl")).toBeTruthy();

    const island = group.getObjectByName("Island") as THREE.Mesh;
    expect(island.position.z).toBeCloseTo(PHONE_17_PRO_MAX.islandZ, 8);
    expect(island.position.z - screen.position.z).toBeCloseTo(0.05e-3, 8);
    island.geometry.computeBoundingBox();
    const islandTopGap =
      PHONE_17_PRO_MAX.screenH / 2 - (island.position.y + island.geometry.boundingBox!.max.y);
    expect(islandTopGap).toBeCloseTo(PHONE_17_PRO_MAX.islandTop, 6);

    const body = group.getObjectByName("Body") as THREE.Mesh;
    expect((body.material as THREE.MeshPhysicalMaterial).color.getHex()).toBe(0xe85b20);
    body.geometry.computeBoundingBox();
    const bodyBox = body.geometry.boundingBox!;
    const size = bodyBox.getSize(new THREE.Vector3());
    expect(size.x, "body width").toBeCloseTo(PHONE_17_PRO_MAX.bodyW, 6);
    expect(size.y, "body height").toBeCloseTo(PHONE_17_PRO_MAX.bodyH, 6);
    expect(size.z, "body depth").toBeCloseTo(PHONE_17_PRO_MAX.bodyD, 6);

    const glass = group.getObjectByName("FrontGlass") as THREE.Mesh;
    glass.geometry.computeBoundingBox();
    const glassBox = glass.geometry.boundingBox!;
    const glassMaxZ = glass.position.z + glassBox.max.z;
    const bodyFrontZ = body.position.z + bodyBox.max.z;
    expect(glassMaxZ).toBeGreaterThan(bodyFrontZ);
    expect(glassMaxZ).toBeLessThan(PHONE_17_PRO_MAX.screenZ);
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
    expect(canvasSrc).toMatch(/return Math\.max\(width \/ W, height \/ H\)/);
    expect(canvasSrc).toMatch(/scene\.background = texture/);
  });
});
