import * as THREE from "three";
import { wallpaperUv, wipeParams } from "./duoWallpaper";
import { PHONE_17_PRO_MAX, PHONE_DUO } from "./phoneSpecs";

const EMPTY_OVERLAY = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
EMPTY_OVERLAY.needsUpdate = true;

export const SCREEN_UNIFORMS = {
  uMap: { value: null as THREE.Texture | null },
  uContentAspect: { value: PHONE_17_PRO_MAX.screenW / PHONE_17_PRO_MAX.screenH }, // 占位；driver.attach 必须覆盖为 width/height
  uScreenSizeMm: { value: new THREE.Vector2(PHONE_17_PRO_MAX.screenW * 1000, PHONE_17_PRO_MAX.screenH * 1000) },
  uRadiusMm: { value: PHONE_17_PRO_MAX.screenRadius * 1000 },
  uIslandSizeMm: { value: new THREE.Vector2(PHONE_17_PRO_MAX.islandW * 1000, PHONE_17_PRO_MAX.islandH * 1000) },
  uIslandTopMm: { value: PHONE_17_PRO_MAX.islandTop * 1000 },
  uCover: { value: 1 }, // 1 cover（产品 UI 铺满，默认）, 0 contain
  uLetterbox: { value: new THREE.Color("#000000") },
  uUvRect: { value: new THREE.Vector4(0, 0, 1, 1) }, // v2 crop，默认全图
  uDecodeVideo: { value: 0 }, // VideoTexture is RGBA8 in r170; sample is still sRGB-encoded
  uClip: { value: 1 }, // 0 skips SDF round-rect / Island; Duo uses the skinned mesh silhouette
  uHandoff: { value: 0 }, // 1: both screens sample the open inner plane; hardware folds through the image
  uIsCover: { value: 0 },
  uFold: { value: 1 / 3 },
  uBodyInverse: { value: new THREE.Matrix4() },
  uPlaneY: { value: PHONE_DUO.bindPlaneY },
  uPlaneSize: { value: new THREE.Vector2(PHONE_DUO.bindPlaneW, PHONE_DUO.bindPlaneH) },
  uOverlay: { value: EMPTY_OVERLAY as THREE.Texture },
  uHasOverlay: { value: 0 },
  uWallpaperScale: { value: new THREE.Vector2(1, 1) },
  uWallpaperShift: { value: new THREE.Vector2(0, 0) },
  uUiScale: { value: new THREE.Vector2(1.012, 1.012) },
  uWipeAmount: { value: 0 },
  uWipePosition: { value: 0.5 },
  uComposed: { value: EMPTY_OVERLAY as THREE.Texture },
  uHasComposed: { value: 0 },
};

export const SCREEN_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform mat4 uBodyInverse;
varying vec2 vUv;
varying vec3 vBodyPos;
varying vec3 vBodyCam;
void main() {
  vUv = uv;
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 world = modelMatrix * vec4(transformed, 1.0);
  vBodyPos = (uBodyInverse * world).xyz;
  vBodyCam = (uBodyInverse * vec4(cameraPosition, 1.0)).xyz;
  #include <project_vertex>
}
`;

export const SCREEN_FRAG = /* glsl */ `
#include <common>
uniform sampler2D uMap;
uniform float uContentAspect;    // MUST be content width/height
uniform vec2  uScreenSizeMm;
uniform float uRadiusMm;
uniform vec2  uIslandSizeMm;
uniform float uIslandTopMm;
uniform float uCover;
uniform vec3  uLetterbox;
uniform vec4  uUvRect;
uniform float uDecodeVideo;
uniform float uClip;
uniform float uHandoff;
uniform float uIsCover;
uniform float uFold;
uniform float uPlaneY;
uniform vec2 uPlaneSize;
uniform sampler2D uOverlay;
uniform float uHasOverlay;
uniform vec2 uWallpaperScale;
uniform vec2 uWallpaperShift;
uniform vec2 uUiScale;
uniform float uWipeAmount;
uniform float uWipePosition;
uniform sampler2D uComposed;
uniform float uHasComposed;
varying vec2 vUv;
varying vec3 vBodyPos;
varying vec3 vBodyCam;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

vec2 planarUv() {
  vec3 ray = vBodyPos - vBodyCam;
  float denom = abs(ray.y) < 1e-4 ? (ray.y < 0.0 ? -1e-4 : 1e-4) : ray.y;
  vec3 hit = vBodyCam + ray * ((uPlaneY - vBodyCam.y) / denom);
  return vec2(hit.x / uPlaneSize.x + 0.5, hit.z / uPlaneSize.y + 0.5);
}

void main() {
  vec2 uv = vUv;
  // 毫米空间：原点屏幕中心，+x 右，+y 上
  vec2 mm = (uv - 0.5) * uScreenSizeMm;           // x∈[-31.15,31.15], y∈[-67.45,67.45]
  if (uClip > 0.5) {
    float rr = sdRoundBox(mm, uScreenSizeMm * 0.5, uRadiusMm);
    if (rr > 0.0) discard;

    float iw = uIslandSizeMm.x, ih = uIslandSizeMm.y;
    float r = ih * 0.5;
    float yTop = uScreenSizeMm.y * 0.5 - uIslandTopMm;
    vec2 c = vec2(0.0, yTop - r);
    vec2 a = c + vec2(-(iw * 0.5 - r), 0.0);
    vec2 b = c + vec2( (iw * 0.5 - r), 0.0);
    if (sdCapsule(mm, a, b, r) < 0.0) discard;
  }

  vec3 col;
  if (uHandoff > 0.5) {
    vec3 toCam = normalize(vBodyCam - vBodyPos);
    vec3 n = normalize(cross(dFdx(vBodyPos), dFdy(vBodyPos)));
    vec3 ax = dot(toCam, n) < 0.0 ? -n : n;
    float cosMax = cos(1.570796327);
    float ndv = dot(toCam, ax);
    if (ndv < cosMax) {
      vec3 tangent = toCam - ax * ndv;
      float tLen = length(tangent);
      if (tLen > 1e-5) {
        tangent /= tLen;
        toCam = ax * cosMax + tangent * sin(1.570796327);
      } else {
        toCam = ax;
      }
    }
    vec3 ray = vBodyPos - vBodyCam;
    float det = -dot(normalize(ray), vec3(0.0, 1.0, 0.0));
    float confidence = smoothstep(0.0, 0.05, det);
    float rest = uIsCover > 0.5 ? smoothstep(0.55, 0.0, uFold) : 0.0;
    vec2 lookup = mix(planarUv(), vUv, rest);
    lookup = (lookup - 0.5) / 1.12 + 0.5;
    if (uHasComposed > 0.5) {
      col = texture2D(uComposed, lookup).rgb;
    } else {
      vec2 wpUv = (lookup - 0.5) * uWallpaperScale + 0.5 + uWallpaperShift;
      col = uLetterbox;
      if (wpUv.x >= 0.0 && wpUv.x <= 1.0 && wpUv.y >= 0.0 && wpUv.y <= 1.0) {
        col = texture2D(uMap, wpUv).rgb;
        if (uDecodeVideo > 0.5) col = sRGBTransferEOTF(vec4(col, 1.0)).rgb;
      }
      vec4 ui = texture2D(uOverlay, (lookup - 0.5) * uUiScale + 0.5);
      col = mix(col, ui.rgb, ui.a);
    }
    float distanceToWipe = abs(vUv.x - uWipePosition);
    float wipe = 1.0 - clamp(smoothstep(0.0, 1.0, distanceToWipe) * uWipeAmount * 1.5, 0.0, 1.0);
    float edges = smoothstep(1.1, 1.0, lookup.x) * smoothstep(-0.1, 0.0, lookup.x) *
                  smoothstep(1.1, 1.0, lookup.y) * smoothstep(-0.1, 0.0, lookup.y);
    if (uIsCover < 0.5) {
      edges = mix(edges, edges * smoothstep(0.05, 0.5, lookup.x), smoothstep(0.0, 0.55, uWipeAmount));
    }
    float facing = max(dot(n, normalize(vBodyCam - vBodyPos)), 0.0);
    float brightness = wipe * edges * confidence * smoothstep(0.08, 0.5, facing);
    col *= mix(0.1, 1.0, clamp(brightness, 0.0, 1.0));
  } else {
    float screenAspect = uScreenSizeMm.x / uScreenSizeMm.y; // width/height ≈ 0.462
    float du = uUvRect.z - uUvRect.x;
    float dv = uUvRect.w - uUvRect.y;
    float ca = uContentAspect * abs(du) / max(abs(dv), 1e-6);
    ca = max(ca, 1e-6);
    vec2 scale = vec2(1.0);
    // mapped = (uv-0.5)/scale+0.5 in crop-rect space; suv = mix(rect, mapped)
    // cover：因子打在「多出来」的轴（scale≥1 裁切）
    // contain：同一因子打在另一轴（scale≤1 信箱），不是同轴取倒数（那会拉歪宽高比）
    if (uCover > 0.5) {
      if (ca > screenAspect) scale.x = ca / screenAspect;      // 内容更宽：裁左右
      else                   scale.y = screenAspect / ca;      // 内容更高：裁上下
    } else {
      if (ca > screenAspect) scale.y = screenAspect / ca;      // 内容更宽：上下留边，满宽，保持 ca
      else                   scale.x = ca / screenAspect;      // 内容更高：左右留边，满高
    }
    vec2 mapped = (uv - 0.5) / scale + 0.5;
    if (mapped.x < 0.0 || mapped.x > 1.0 || mapped.y < 0.0 || mapped.y > 1.0) {
      col = uLetterbox;
    } else {
      vec2 suv = mix(uUvRect.xy, uUvRect.zw, mapped);
      col = texture2D(uMap, suv).rgb;
      if (uDecodeVideo > 0.5) col = sRGBTransferEOTF(vec4(col, 1.0)).rgb;
    }
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export type Vec2 = { x: number; y: number };
export type UvRect = [number, number, number, number];
export const DEFAULT_UV_RECT: UvRect = [0, 0, 1, 1];

/** Same axis scale as SCREEN_FRAG. contain applies the factor on the other axis, not the reciprocal. */
export function screenContentScale(contentAspect: number, screenAspect: number, cover: boolean): Vec2 {
  const ca = contentAspect;
  const sa = screenAspect;
  const scale = { x: 1, y: 1 };
  if (cover) {
    if (ca > sa) scale.x = ca / sa;
    else scale.y = sa / ca;
  } else {
    if (ca > sa) scale.y = sa / ca;
    else scale.x = ca / sa;
  }
  return scale;
}

export function screenMappedUv(uv: Vec2, scale: Vec2): Vec2 {
  return {
    x: (uv.x - 0.5) / scale.x + 0.5,
    y: (uv.y - 0.5) / scale.y + 0.5,
  };
}

/** Crop window aspect: full content aspect times (u1-u0)/(v1-v0). Default rect is identity. */
export function uvRectCropAspect(contentAspect: number, rect: UvRect): number {
  const du = Math.abs(rect[2] - rect[0]);
  const dv = Math.abs(rect[3] - rect[1]);
  if (dv < 1e-6) return contentAspect;
  return contentAspect * du / dv;
}

export function screenCroppedUv(uv: Vec2, scale: Vec2, rect: UvRect): Vec2 {
  const mapped = screenMappedUv(uv, scale);
  return {
    x: rect[0] + (rect[2] - rect[0]) * mapped.x,
    y: rect[1] + (rect[3] - rect[1]) * mapped.y,
  };
}

export type ScreenMaterialOptions = {
  screenW?: number;
  screenH?: number;
  radius?: number;
  islandW?: number;
  islandH?: number;
  islandTop?: number;
  clip?: boolean;
  handoff?: boolean;
  isCover?: boolean;
};

export function makeScreenMaterial(options: ScreenMaterialOptions = {}): THREE.ShaderMaterial {
  const uniforms = THREE.UniformsUtils.clone(SCREEN_UNIFORMS);
  const screenW = options.screenW ?? PHONE_17_PRO_MAX.screenW;
  const screenH = options.screenH ?? PHONE_17_PRO_MAX.screenH;
  uniforms.uContentAspect.value = screenW / screenH;
  uniforms.uScreenSizeMm.value.set(screenW * 1000, screenH * 1000);
  uniforms.uRadiusMm.value = (options.radius ?? PHONE_17_PRO_MAX.screenRadius) * 1000;
  uniforms.uIslandSizeMm.value.set(
    (options.islandW ?? PHONE_17_PRO_MAX.islandW) * 1000,
    (options.islandH ?? PHONE_17_PRO_MAX.islandH) * 1000,
  );
  uniforms.uIslandTopMm.value = (options.islandTop ?? PHONE_17_PRO_MAX.islandTop) * 1000;
  uniforms.uClip.value = options.clip === false ? 0 : 1;
  uniforms.uHandoff.value = options.handoff === true ? 1 : 0;
  uniforms.uIsCover.value = options.isCover === true ? 1 : 0;
  if (options.handoff) {
    const isCover = options.isCover === true;
    const framing = wallpaperUv(PHONE_DUO.defaultFold, isCover);
    uniforms.uWallpaperScale.value.set(...framing.scale);
    uniforms.uWallpaperShift.value.set(...framing.shift);
    uniforms.uUiScale.value.set(...framing.uiScale);
    const wipe = wipeParams(PHONE_DUO.defaultFold, isCover);
    uniforms.uWipeAmount.value = wipe.amount;
    uniforms.uWipePosition.value = wipe.position;
  }
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SCREEN_VERT,
    fragmentShader: SCREEN_FRAG, // colorspace_pars lives on the ShaderMaterial prefix; colorspace_fragment is required
    toneMapped: false,
  });
}

export type ScreenTarget = THREE.Mesh | readonly THREE.Mesh[];

export function asScreenMeshes(target: ScreenTarget): THREE.Mesh[] {
  return Array.isArray(target) ? [...target] : [target as THREE.Mesh];
}

function isVideoTexture(texture: THREE.Texture): boolean {
  return (texture as THREE.VideoTexture).isVideoTexture === true;
}

function screenMaterial(mesh: THREE.Mesh): THREE.ShaderMaterial | null {
  const mat = mesh.material;
  if (Array.isArray(mat)) return null;
  if ((mat as THREE.ShaderMaterial).isShaderMaterial) return mat as THREE.ShaderMaterial;
  return null;
}

export function applyScreenTexture(target: ScreenTarget, texture: THREE.Texture) {
  const meshes = asScreenMeshes(target);
  const handoff = meshes.some((mesh) => (screenMaterial(mesh)?.uniforms.uHandoff.value ?? 0) > 0.5);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = handoff;
  texture.minFilter = handoff ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  // 17 Pro Max: image top → v=1 (Island). Duo bind UV has v=0 at studio top after Rx(+90).
  texture.flipY = !handoff;
  const img = texture.image as { width?: number; height?: number; videoWidth?: number; videoHeight?: number };
  const w = img.videoWidth ?? img.width;
  const h = img.videoHeight ?? img.height;
  const decode = isVideoTexture(texture) ? 1 : 0;
  for (const mesh of meshes) {
    const mat = screenMaterial(mesh);
    if (!mat) continue;
    mat.uniforms.uMap.value = texture;
    mat.uniforms.uDecodeVideo.value = decode;
    if (w && h) mat.uniforms.uContentAspect.value = w / h; // width/height，唯一约定
    mat.toneMapped = false;
    mat.needsUpdate = true;
  }
}

/** 1×1 fill so async image/video attach rebinds uMap before the previous texture is disposed. */
export function bindScreenPlaceholder(target: ScreenTarget): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([8, 8, 10, 255]), 1, 1);
  tex.needsUpdate = true;
  applyScreenTexture(target, tex);
  applyScreenOverlay(target, null);
  writeContentAspect(target, PHONE_17_PRO_MAX.screenW, PHONE_17_PRO_MAX.screenH);
  return tex;
}

export function setScreenCover(target: ScreenTarget, cover: boolean) {
  for (const mesh of asScreenMeshes(target)) {
    const mat = screenMaterial(mesh);
    if (mat) mat.uniforms.uCover.value = cover ? 1 : 0;
  }
}

export function applyScreenOverlay(target: ScreenTarget, texture: THREE.Texture | null) {
  const meshes = asScreenMeshes(target);
  const handoff = meshes.some((mesh) => (screenMaterial(mesh)?.uniforms.uHandoff.value ?? 0) > 0.5);
  if (texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = handoff;
    texture.minFilter = handoff ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.flipY = !handoff;
    texture.needsUpdate = true;
  }
  for (const mesh of meshes) {
    const mat = screenMaterial(mesh);
    if (!mat || !mat.uniforms.uOverlay) continue;
    mat.uniforms.uOverlay.value = texture ?? EMPTY_OVERLAY;
    mat.uniforms.uHasOverlay.value = texture ? 1 : 0;
  }
}

export function writeContentAspect(target: ScreenTarget, width: number, height: number) {
  if (!width || !height) return;
  for (const mesh of asScreenMeshes(target)) {
    const mat = screenMaterial(mesh);
    if (mat) mat.uniforms.uContentAspect.value = width / height;
  }
}

/** Texture-space window [u0,v0,u1,v1], not a quaternion. v=0 is texture bottom. */
export function setHandoffFold(target: ScreenTarget, fold: number, bodyInverse: THREE.Matrix4) {
  for (const mesh of asScreenMeshes(target)) {
    const mat = screenMaterial(mesh);
    if (!mat || !mat.uniforms.uHandoff) continue;
    mat.uniforms.uFold.value = fold;
    (mat.uniforms.uBodyInverse.value as THREE.Matrix4).copy(bodyInverse);
    const isCover = (mat.uniforms.uIsCover.value as number) > 0.5;
    const contentAspect = (mat.uniforms.uContentAspect.value as number) || PHONE_DUO.innerW / PHONE_DUO.innerH;
    const framing = wallpaperUv(fold, isCover, contentAspect);
    (mat.uniforms.uWallpaperScale.value as THREE.Vector2).set(...framing.scale);
    (mat.uniforms.uWallpaperShift.value as THREE.Vector2).set(...framing.shift);
    (mat.uniforms.uUiScale.value as THREE.Vector2).set(...framing.uiScale);
    const wipe = wipeParams(fold, isCover);
    mat.uniforms.uWipeAmount.value = wipe.amount;
    mat.uniforms.uWipePosition.value = wipe.position;
  }
}

export function setUvRect(target: ScreenTarget, rect: UvRect) {
  for (const mesh of asScreenMeshes(target)) {
    const mat = screenMaterial(mesh);
    if (!mat) continue;
    const v = mat.uniforms.uUvRect.value as THREE.Vector4;
    v.set(rect[0], rect[1], rect[2], rect[3]);
  }
}
