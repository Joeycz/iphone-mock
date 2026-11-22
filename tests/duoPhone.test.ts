import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  compactSkinInfluences,
  DUO_COVER_SCREEN,
  DUO_COVER_WALLPAPER,
  DUO_INNER_SCREEN,
  DUO_INNER_WALLPAPER,
  DUO_SLIDER_CLIP,
} from "../src/scene/duoPhone";
import { createPhonePoseStore } from "../src/scene/phonePoseStore";
import { parseHeroDevice, PHONE_DUO } from "../src/scene/phoneSpecs";
import { wallpaperFold, wallpaperUv, wipeParams } from "../src/scene/duoWallpaper";
import { applyScreenTexture, makeScreenMaterial } from "../src/scene/ScreenMaterial";

const duoDir = join(process.cwd(), "public/models/iphone-duo");

describe("iPhone Duo vendor assets", () => {
  it("ships the L-size glTF with Slider clip, dual screens, and attribution", () => {
    const gltf = JSON.parse(readFileSync(join(duoDir, "iphone-duo.gltf"), "utf8")) as {
      animations: { name: string }[];
      nodes: { name?: string }[];
      buffers: { uri: string }[];
    };
    expect(gltf.animations.map((clip) => clip.name)).toContain(DUO_SLIDER_CLIP);
    expect(gltf.nodes.some((node) => node.name === DUO_INNER_SCREEN)).toBe(true);
    expect(gltf.nodes.some((node) => node.name === DUO_COVER_SCREEN)).toBe(true);
    expect(readFileSync(join(duoDir, gltf.buffers[0]!.uri)).byteLength).toBeGreaterThan(1_000_000);
    expect(readFileSync(join(process.cwd(), "public" + DUO_INNER_WALLPAPER)).byteLength).toBeGreaterThan(50_000);
    expect(readFileSync(join(duoDir, "ui/lockscreen-inner.avif")).byteLength).toBeGreaterThan(20_000);
    expect(readFileSync(join(duoDir, "ui/lockscreen-outer.avif")).byteLength).toBeGreaterThan(20_000);
    const attribution = readFileSync(join(duoDir, "ATTRIBUTION.txt"), "utf8");
    expect(attribution).toContain("Apple");
    expect(attribution).toContain("NOT covered");
    expect(attribution).toContain("MIT license");
  });
});

describe("parseHeroDevice", () => {
  it("accepts duo aliases and defaults to 17 Pro Max", () => {
    expect(parseHeroDevice("duo")).toBe("iphone-duo");
    expect(parseHeroDevice("iphone-duo")).toBe("iphone-duo");
    expect(parseHeroDevice("iphone-17-pro-max")).toBe("iphone-17-pro-max");
    expect(parseHeroDevice(null)).toBe("iphone-17-pro-max");
  });
});

describe("compactSkinInfluences", () => {
  it("keeps the four strongest weights and renormalizes", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(new Float32Array([1, 2, 3, 4]), 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(new Float32Array([0.1, 0.2, 0.05, 0.05]), 4));
    geometry.setAttribute("joints_1", new THREE.BufferAttribute(new Float32Array([5, 6, 7, 8]), 4));
    geometry.setAttribute("weights_1", new THREE.BufferAttribute(new Float32Array([0.4, 0.15, 0.03, 0.02]), 4));
    compactSkinInfluences(geometry);
    const index = geometry.getAttribute("skinIndex");
    const weight = geometry.getAttribute("skinWeight");
    expect(index.getX(0)).toBe(5);
    expect(index.getY(0)).toBe(2);
    expect(index.getZ(0)).toBe(6);
    expect(index.getW(0)).toBe(1);
    expect(weight.getX(0) + weight.getY(0) + weight.getZ(0) + weight.getW(0)).toBeCloseTo(1, 6);
    expect(geometry.getAttribute("joints_1")).toBeUndefined();
  });
});

describe("Duo screen material", () => {
  it("skips the millimetre clip and shares one texture across inner and cover", () => {
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), makeScreenMaterial({
      screenW: PHONE_DUO.innerW,
      screenH: PHONE_DUO.innerH,
      clip: false,
    }));
    const cover = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), makeScreenMaterial({
      screenW: PHONE_DUO.coverW,
      screenH: PHONE_DUO.coverH,
      clip: false,
    }));
    expect((inner.material as THREE.ShaderMaterial).uniforms.uClip.value).toBe(0);
    expect((inner.material as THREE.ShaderMaterial).uniforms.uHandoff.value).toBe(0);
    expect((inner.material as THREE.ShaderMaterial).vertexShader).toContain("skinning_pars_vertex");
    const texture = new THREE.Texture();
    texture.image = { width: 1920, height: 1080 };
    applyScreenTexture([inner, cover], texture);
    expect(((inner.material as THREE.ShaderMaterial).uniforms.uMap.value)).toBe(texture);
    expect(((cover.material as THREE.ShaderMaterial).uniforms.uMap.value)).toBe(texture);
    expect((inner.material as THREE.ShaderMaterial).uniforms.uScreenSizeMm.value.x).toBeCloseTo(PHONE_DUO.innerW * 1000, 5);
    expect((cover.material as THREE.ShaderMaterial).uniforms.uScreenSizeMm.value.x).toBeCloseTo(PHONE_DUO.coverW * 1000, 5);
  });

  it("projects both screens onto the open inner plane when handoff is on", () => {
    const inner = makeScreenMaterial({ clip: false, handoff: true, isCover: false });
    const cover = makeScreenMaterial({ clip: false, handoff: true, isCover: true });
    expect(inner.uniforms.uHandoff.value).toBe(1);
    expect(inner.uniforms.uIsCover.value).toBe(0);
    expect(cover.uniforms.uIsCover.value).toBe(1);
    expect(inner.uniforms.uPlaneY.value).toBeCloseTo(PHONE_DUO.bindPlaneY, 5);
    expect(inner.fragmentShader).toContain("uWallpaperScale");
    expect(inner.fragmentShader).toContain("uWipeAmount");
    expect(inner.fragmentShader).toContain("uComposed");
    expect(inner.fragmentShader).toContain("planarUv");
    expect(inner.fragmentShader).toContain("confidence");
    expect(inner.fragmentShader).toContain("smoothstep(0.05, 0.5, lookup.x)");
    const compose = readFileSync(join(process.cwd(), "src/scene/duoCompose.ts"), "utf8");
    expect(compose).toContain("blurArea");
    expect(compose).toContain("uWipeAmount");
    expect(inner.fragmentShader).toContain("uOverlay");
    expect(inner.fragmentShader).not.toContain("uReferenceEye");
    expect(inner.fragmentShader).not.toContain("anchorX");
    expect(inner.fragmentShader).not.toContain("72.0");
    const texture = new THREE.Texture();
    texture.image = { width: 1600, height: 1120 };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), inner);
    applyScreenTexture(mesh, texture);
    expect(texture.flipY).toBe(false);
    expect(texture.generateMipmaps).toBe(true);
  });
});

describe("official wallpaper camera", () => {
  it("does not zoom in the dead zone and zooms in as the device closes", () => {
    expect(wallpaperFold(0)).toBe(0);
    expect(wallpaperFold(0.11)).toBe(0);
    expect(wallpaperFold(1)).toBe(1);
    const openInner = wallpaperUv(1, false);
    const closedInner = wallpaperUv(0, false);
    const openCover = wallpaperUv(1, true);
    expect(openInner.scale[0]).toBeGreaterThan(closedInner.scale[0]);
    expect(openCover.scale[0]).toBeLessThan(openInner.scale[0]);
    expect(openInner.uiScale[0]).toBeCloseTo(1.012, 5);
  });

  it("clears inner wipe when fully open and peaks cover wipe at half fold", () => {
    expect(wipeParams(1, false).amount).toBe(0);
    expect(wipeParams(1, false).position).toBe(1);
    expect(wipeParams(0, false).amount).toBe(1);
    expect(wipeParams(1, true).amount).toBe(0);
    expect(wipeParams(0, true).amount).toBe(0);
    expect(wipeParams(0.5, true).amount).toBeCloseTo(0.5, 5);
  });
});

describe("phonePoseStore fold", () => {
  it("defaults to the Duo landing angle and is independent of pose", () => {
    const store = createPhonePoseStore();
    expect(store.fold).toBeCloseTo(PHONE_DUO.defaultFold, 6);
    store.fold = 1;
    expect(store.fold).toBe(1);
  });
});

describe("studio wiring", () => {
  it("loads the Duo hero from PhoneRig and keeps 17 Pro Max as the default", () => {
    const rig = readFileSync(join(process.cwd(), "src/scene/PhoneRig.tsx"), "utf8");
    expect(rig).toContain("IPHONE_DUO_MODEL");
    expect(rig).toContain('device === "iphone-duo"');
    const app = readFileSync(join(process.cwd(), "src/studio/StudioApp.tsx"), "utf8");
    expect(app).toContain("parseHeroDevice");
    expect(app).toContain('url.searchParams.set("device", "duo")');
    const canvas = readFileSync(join(process.cwd(), "src/studio/StudioCanvas.tsx"), "utf8");
    expect(canvas).toContain("DUO_INNER_WALLPAPER");
    expect(canvas).toContain("lockScreen");
    const driver = readFileSync(join(process.cwd(), "src/screen/ImageDriver.ts"), "utf8");
    expect(driver).toContain("coverSource");
    expect(driver).toContain("DUO_INNER_UI");
    expect(driver).toContain("DUO_OUTER_UI");
  });
});
