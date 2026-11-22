import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  applyScreenTexture,
  bindScreenPlaceholder,
  DEFAULT_UV_RECT,
  makeScreenMaterial,
  SCREEN_FRAG,
  screenContentScale,
  screenCroppedUv,
  screenMappedUv,
  SCREEN_UNIFORMS,
  setScreenCover,
  setUvRect,
  uvRectCropAspect,
} from "../src/scene/ScreenMaterial";
import { PHONE_17_PRO_MAX, ProceduralPhone } from "../src/scene/ProceduralPhone";

const SCREEN_ASPECT = PHONE_17_PRO_MAX.screenW / PHONE_17_PRO_MAX.screenH;
const CA_16_9 = 16 / 9;

function walkFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(p) : [p];
  });
}

describe("cover/contain 16:9 vs 17 Pro Max screen", () => {
  it("cover crops left/right and maps y to the full content height", () => {
    const scale = screenContentScale(CA_16_9, SCREEN_ASPECT, true);
    expect(scale.x).toBeGreaterThan(1);
    expect(scale.y).toBe(1);

    const left = screenMappedUv({ x: 0, y: 0.5 }, scale);
    const right = screenMappedUv({ x: 1, y: 0.5 }, scale);
    expect(left.x).toBeGreaterThan(0);
    expect(left.x).toBeLessThan(1);
    expect(right.x).toBeGreaterThan(0);
    expect(right.x).toBeLessThan(1);

    expect(screenMappedUv({ x: 0.5, y: 0 }, scale).y).toBeCloseTo(0, 10);
    expect(screenMappedUv({ x: 0.5, y: 1 }, scale).y).toBeCloseTo(1, 10);
  });

  it("contain letterboxes top/bottom and maps x to the full content width", () => {
    const scale = screenContentScale(CA_16_9, SCREEN_ASPECT, false);
    expect(scale.x).toBe(1);
    expect(scale.y).toBeLessThan(1);

    const bottom = screenMappedUv({ x: 0.5, y: 0 }, scale);
    const top = screenMappedUv({ x: 0.5, y: 1 }, scale);
    expect(bottom.y).not.toBeGreaterThanOrEqual(0);
    expect(bottom.y).toBeLessThan(0);
    expect(top.y).not.toBeLessThanOrEqual(1);
    expect(top.y).toBeGreaterThan(1);

    expect(screenMappedUv({ x: 0, y: 0.5 }, scale).x).toBeCloseTo(0, 10);
    expect(screenMappedUv({ x: 1, y: 0.5 }, scale).x).toBeCloseTo(1, 10);
  });

  it("does not apply the cover factor as a reciprocal on the same axis for contain", () => {
    const cover = screenContentScale(CA_16_9, SCREEN_ASPECT, true);
    const contain = screenContentScale(CA_16_9, SCREEN_ASPECT, false);
    expect(contain.x).toBe(1);
    expect(contain.x).not.toBeCloseTo(1 / cover.x);
    expect(contain.y).toBeCloseTo(SCREEN_ASPECT / CA_16_9, 10);
    expect(contain.y).toBeCloseTo(1 / cover.x, 10);
  });

  it("keeps scale (1,1) when content aspect matches the screen", () => {
    expect(screenContentScale(SCREEN_ASPECT, SCREEN_ASPECT, true)).toEqual({ x: 1, y: 1 });
    expect(screenContentScale(SCREEN_ASPECT, SCREEN_ASPECT, false)).toEqual({ x: 1, y: 1 });
  });

  it("treats uvRect as a texture-space window using crop aspect, default identity", () => {
    expect(uvRectCropAspect(CA_16_9, DEFAULT_UV_RECT)).toBeCloseTo(CA_16_9, 10);
    const full = screenContentScale(CA_16_9, SCREEN_ASPECT, true);
    const identity = screenCroppedUv({ x: 0, y: 0.5 }, full, DEFAULT_UV_RECT);
    expect(identity.x).toBeCloseTo(screenMappedUv({ x: 0, y: 0.5 }, full).x, 10);

    const du = SCREEN_ASPECT / CA_16_9;
    const phoneWindow: [number, number, number, number] = [(1 - du) / 2, 0, (1 + du) / 2, 1];
    expect(uvRectCropAspect(CA_16_9, phoneWindow)).toBeCloseTo(SCREEN_ASPECT, 10);
    const cropScale = screenContentScale(uvRectCropAspect(CA_16_9, phoneWindow), SCREEN_ASPECT, true);
    expect(cropScale.x).toBeCloseTo(1, 10);
    expect(cropScale.y).toBeCloseTo(1, 10);
    const mid = screenCroppedUv({ x: 0.5, y: 0.5 }, cropScale, phoneWindow);
    expect(mid.x).toBeCloseTo(0.5, 10);
    expect(mid.y).toBeCloseTo(0.5, 10);
  });
});

describe("ScreenMaterial", () => {
  it("is ShaderMaterial with millimetre SDF and colorspace_fragment", () => {
    const mat = makeScreenMaterial();
    expect(mat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(mat).not.toBeInstanceOf(THREE.RawShaderMaterial);
    expect(mat.toneMapped).toBe(false);
    expect(mat.fragmentShader).not.toContain("#include <colorspace_pars_fragment>");
    expect(mat.fragmentShader).toContain("#include <colorspace_fragment>");
    expect(mat.fragmentShader).toContain("vec2 mm = (uv - 0.5) * uScreenSizeMm");
    expect(mat.fragmentShader).toContain("vec2 mapped = (uv - 0.5) / scale + 0.5");
    expect(mat.fragmentShader).toContain("vec2 suv = mix(uUvRect.xy, uUvRect.zw, mapped)");
    expect(mat.fragmentShader).toContain("uDecodeVideo");
    expect(mat.fragmentShader).toContain("uClip");
    expect(mat.fragmentShader).toContain("uHandoff");
    expect(mat.fragmentShader).toContain("uPlaneSize");
    expect(mat.vertexShader).toContain("skinning_pars_vertex");
    expect(mat.vertexShader).toContain("uBodyInverse");
    expect(mat.uniforms.uClip.value).toBe(1);
    expect(mat.fragmentShader).toContain("sRGBTransferEOTF");
    expect(SCREEN_FRAG).toMatch(/if \(uCover > 0\.5\) \{[\s\S]*scale\.x = ca \/ screenAspect;[\s\S]*scale\.y = screenAspect \/ ca;/);
    expect(SCREEN_FRAG).toMatch(/\} else \{[\s\S]*scale\.y = screenAspect \/ ca;[\s\S]*scale\.x = ca \/ screenAspect;/);
    expect(mat.uniforms.uScreenSizeMm.value.x).toBeCloseTo(SCREEN_UNIFORMS.uScreenSizeMm.value.x);
    expect(mat.uniforms.uScreenSizeMm.value.y).toBeCloseTo(SCREEN_UNIFORMS.uScreenSizeMm.value.y);
    expect(mat.uniforms.uDecodeVideo.value).toBe(0);
    expect(mat.uniforms.uUvRect.value).toBeInstanceOf(THREE.Vector4);
    expect(mat.uniforms.uUvRect.value).not.toBeInstanceOf(THREE.Quaternion);
    expect(mat.uniforms.uUvRect.value.toArray()).toEqual([0, 0, 1, 1]);
    expect(DEFAULT_UV_RECT).toEqual([0, 0, 1, 1]);
  });

  it("applyScreenTexture locks color space, filtering, flipY, and width/height aspect", () => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), makeScreenMaterial());
    const texture = new THREE.Texture();
    texture.image = { width: 1920, height: 1080 };
    applyScreenTexture(mesh, texture);

    expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(texture.generateMipmaps).toBe(false);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.wrapS).toBe(THREE.ClampToEdgeWrapping);
    expect(texture.wrapT).toBe(THREE.ClampToEdgeWrapping);
    expect(texture.flipY).toBe(true);

    const mat = mesh.material as THREE.ShaderMaterial;
    expect(mat.uniforms.uMap.value).toBe(texture);
    expect(mat.uniforms.uContentAspect.value).toBeCloseTo(1920 / 1080, 10);
    expect(mat.toneMapped).toBe(false);

    expect(mat.uniforms.uDecodeVideo.value).toBe(0);

    const videoTex = new THREE.Texture();
    videoTex.image = { videoWidth: 1280, videoHeight: 720, width: 300, height: 150 };
    (videoTex as THREE.Texture & { isVideoTexture: boolean }).isVideoTexture = true;
    applyScreenTexture(mesh, videoTex);
    expect(mat.uniforms.uContentAspect.value).toBeCloseTo(1280 / 720, 10);
    expect(mat.uniforms.uDecodeVideo.value).toBe(1);

    setScreenCover(mesh, false);
    expect(mat.uniforms.uCover.value).toBe(0);
    setScreenCover(mesh, true);
    expect(mat.uniforms.uCover.value).toBe(1);

    const placeholder = bindScreenPlaceholder(mesh);
    expect(mat.uniforms.uMap.value).toBe(placeholder);
    expect(mat.uniforms.uDecodeVideo.value).toBe(0);
    expect(mat.uniforms.uContentAspect.value).toBeCloseTo(SCREEN_ASPECT, 10);
    placeholder.dispose();

    setUvRect(mesh, [0.1, 0.2, 0.8, 0.9]);
    expect(mat.uniforms.uUvRect.value).toBeInstanceOf(THREE.Vector4);
    expect(mat.uniforms.uUvRect.value.toArray()).toEqual([0.1, 0.2, 0.8, 0.9]);
  });
});

describe("procedural Screen mesh", () => {
  it("uses the millimetre ShaderMaterial on the independent Screen plane", () => {
    const group = ProceduralPhone.build();
    const screen = group.getObjectByName("Screen") as THREE.Mesh;
    expect(screen.material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(screen.material).not.toBeInstanceOf(THREE.RawShaderMaterial);
    expect((screen.material as THREE.ShaderMaterial).toneMapped).toBe(false);
    expect(screen.position.z).toBeCloseTo(PHONE_17_PRO_MAX.screenZ, 8);

    const island = group.getObjectByName("Island") as THREE.Mesh;
    expect(island.position.z - screen.position.z).toBeCloseTo(0.05e-3, 8);
  });
});

describe("screen sources", () => {
  it("does not import three from src/phone", () => {
    const files = walkFiles(join(process.cwd(), "src/phone"));
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toMatch(/from\s+["']three["']/);
      expect(src).not.toMatch(/from\s+["']@react-three\//);
    }
  });

  it("does not use RawShaderMaterial or Basic+onBeforeCompile; getDisplayMedia stays in CaptureDriver", () => {
    const files = walkFiles(join(process.cwd(), "src"));
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/RawShaderMaterial/);
      expect(src, file).not.toMatch(/onBeforeCompile/);
      const isCapture = file.replaceAll("\\", "/").endsWith("/CaptureDriver.ts");
      if (isCapture) expect(src, file).toMatch(/getDisplayMedia/);
      else expect(src, file).not.toMatch(/getDisplayMedia/);
    }
    const materialSrc = readFileSync(join(process.cwd(), "src/scene/ScreenMaterial.ts"), "utf8");
    expect(materialSrc).toMatch(/new THREE\.ShaderMaterial/);
    expect(materialSrc).toMatch(/flipY = !handoff/);
  });

  it("CaptureDriver uses getDisplayMedia 30fps, VideoTexture, and stops tracks on dispose", () => {
    const src = readFileSync(join(process.cwd(), "src/screen/CaptureDriver.ts"), "utf8");
    expect(src).toMatch(/frameRate:\s*30/);
    expect(src).toMatch(/displaySurface:\s*"window"/);
    expect(src).toMatch(/audio:\s*false/);
    expect(src).toMatch(/selfBrowserSurface:\s*"exclude"/);
    expect(src).toMatch(/getDisplayMedia\(constraints\)/);
    expect(src).toMatch(/typeof CaptureController === "function"/);
    expect(src).toMatch(/setFocusBehavior\("no-focus-change"\)/);
    expect(src).toMatch(/addEventListener\("resize"/);
    expect(src).toMatch(/applyScreenTexture/);
    expect(src).toMatch(/VideoTexture/);
    expect(src).toMatch(/getTracks\(\)/);
    expect(src).toMatch(/\.stop\(\)/);
    expect(src).not.toMatch(/Home Indicator/i);
    expect(src).not.toMatch(/safe-?area/i);
  });

  it("uvRect crop is four floats, not a quaternion", () => {
    const panel = readFileSync(join(process.cwd(), "src/studio/hud/ScreenSourcePanel.tsx"), "utf8");
    expect(panel).toMatch(/连接原生屏幕/);
    expect(panel).toMatch(/USB 兼容采集/);
    expect(panel).toMatch(/打开 USB 屏幕预览/);
    expect(panel).toMatch(/原生 App/);
    expect(panel).toMatch(/__iphone-mock\/open-iphone-mirror/);
    expect(panel).toMatch(/u0/);
    expect(panel).toMatch(/v0/);
    expect(panel).toMatch(/u1/);
    expect(panel).toMatch(/v1/);
    expect(panel).not.toMatch(/Quaternion/);
    expect(panel).toMatch(/avDelayMs/);
    expect(panel).toMatch(/v=0 为纹理底/);
    expect(panel).toMatch(/Island 在 v=1/);
    const materialSrc = readFileSync(join(process.cwd(), "src/scene/ScreenMaterial.ts"), "utf8");
    expect(materialSrc).toMatch(/uUvRect/);
    expect(materialSrc).toMatch(/type UvRect = \[number, number, number, number\]/);
    const remoteSrc = readFileSync(join(process.cwd(), "src/screen/RemoteScreenDriver.ts"), "utf8");
    expect(remoteSrc).toMatch(/VideoDecoder/);
    expect(remoteSrc).toMatch(/EncodedVideoChunk/);
    expect(remoteSrc).toMatch(/IMV1/);
    expect(remoteSrc).toMatch(/waitingForKeyFrame/);
    expect(remoteSrc).toMatch(/wallpaper%20orange_5\.jpeg/);
    const roomSrc = readFileSync(join(process.cwd(), "src/pairing/screenRoom.ts"), "utf8");
    expect(roomSrc).toMatch(/screen_hello/);
    expect(roomSrc).toMatch(/room\.meta/);
  });

  it("keeps demo UI free of iOS chrome overlays", () => {
    const src = readFileSync(join(process.cwd(), "src/screen/demoUi.ts"), "utf8");
    expect(src).not.toMatch(/Home Indicator/i);
    expect(src).not.toMatch(/statusBar/i);
    expect(src).not.toMatch(/safe-?area/i);
    expect(src).not.toMatch(/battery|wifi|cellular/i);
  });

  it("binds a placeholder before async decode and uploads canvas at 30fps via useFrame", () => {
    const imageSrc = readFileSync(join(process.cwd(), "src/screen/ImageDriver.ts"), "utf8");
    expect(imageSrc).toMatch(/bindScreenPlaceholder/);
    expect(imageSrc).toMatch(/onerror/);
    const videoSrc = readFileSync(join(process.cwd(), "src/screen/VideoDriver.ts"), "utf8");
    expect(videoSrc).toMatch(/bindScreenPlaceholder/);
    expect(videoSrc).toMatch(/addEventListener\("error"/);
    const canvasSrc = readFileSync(join(process.cwd(), "src/screen/CanvasDriver.ts"), "utf8");
    expect(canvasSrc).not.toMatch(/requestAnimationFrame/);
    expect(canvasSrc).toMatch(/1000 \/ 30/);
    const studioSrc = readFileSync(join(process.cwd(), "src/studio/StudioCanvas.tsx"), "utf8");
    expect(studioSrc).toMatch(/useFrame/);
    expect(studioSrc).toMatch(/\.tick\?/);
  });
});
