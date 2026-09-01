import * as THREE from "three";
import { PHONE_17_PRO_MAX } from "./phoneSpecs";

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
};

export const SCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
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
varying vec2 vUv;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

void main() {
  vec2 uv = vUv;
  // 毫米空间：原点屏幕中心，+x 右，+y 上
  vec2 mm = (uv - 0.5) * uScreenSizeMm;           // x∈[-31.15,31.15], y∈[-67.45,67.45]
  float rr = sdRoundBox(mm, uScreenSizeMm * 0.5, uRadiusMm);
  if (rr > 0.0) discard;

  float iw = uIslandSizeMm.x, ih = uIslandSizeMm.y;
  float r = ih * 0.5;
  float yTop = uScreenSizeMm.y * 0.5 - uIslandTopMm;
  vec2 c = vec2(0.0, yTop - r);
  vec2 a = c + vec2(-(iw * 0.5 - r), 0.0);
  vec2 b = c + vec2( (iw * 0.5 - r), 0.0);
  if (sdCapsule(mm, a, b, r) < 0.0) discard;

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
  vec3 col;
  if (mapped.x < 0.0 || mapped.x > 1.0 || mapped.y < 0.0 || mapped.y > 1.0) {
    col = uLetterbox;
  } else {
    vec2 suv = mix(uUvRect.xy, uUvRect.zw, mapped);
    col = texture2D(uMap, suv).rgb;
    if (uDecodeVideo > 0.5) col = sRGBTransferEOTF(vec4(col, 1.0)).rgb;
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

export function makeScreenMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(SCREEN_UNIFORMS),
    vertexShader: SCREEN_VERT,
    fragmentShader: SCREEN_FRAG, // colorspace_pars lives on the ShaderMaterial prefix; colorspace_fragment is required
    toneMapped: false,
  });
}

function isVideoTexture(texture: THREE.Texture): boolean {
  return (texture as THREE.VideoTexture).isVideoTexture === true;
}

export function applyScreenTexture(mesh: THREE.Mesh, texture: THREE.Texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.flipY = true; // 锁死：图像/视频顶 → UV v=1（Island）。VideoTexture 默认 true，禁止改 false
  const mat = mesh.material as THREE.ShaderMaterial;
  mat.uniforms.uMap.value = texture;
  mat.uniforms.uDecodeVideo.value = isVideoTexture(texture) ? 1 : 0;
  const img = texture.image as { width?: number; height?: number; videoWidth?: number; videoHeight?: number };
  const w = img.videoWidth ?? img.width;
  const h = img.videoHeight ?? img.height;
  if (w && h) mat.uniforms.uContentAspect.value = w / h; // width/height，唯一约定
  mat.toneMapped = false;
  mat.needsUpdate = true;
}

/** 1×1 fill so async image/video attach rebinds uMap before the previous texture is disposed. */
export function bindScreenPlaceholder(mesh: THREE.Mesh): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([8, 8, 10, 255]), 1, 1);
  tex.needsUpdate = true;
  applyScreenTexture(mesh, tex);
  writeContentAspect(mesh, PHONE_17_PRO_MAX.screenW, PHONE_17_PRO_MAX.screenH);
  return tex;
}

export function setScreenCover(mesh: THREE.Mesh, cover: boolean) {
  const mat = mesh.material as THREE.ShaderMaterial;
  mat.uniforms.uCover.value = cover ? 1 : 0;
}

export function writeContentAspect(mesh: THREE.Mesh, width: number, height: number) {
  if (!width || !height) return;
  const mat = mesh.material as THREE.ShaderMaterial;
  mat.uniforms.uContentAspect.value = width / height;
}

/** Texture-space window [u0,v0,u1,v1], not a quaternion. v=0 is texture bottom. */
export function setUvRect(mesh: THREE.Mesh, rect: UvRect) {
  const mat = mesh.material as THREE.ShaderMaterial;
  const v = mat.uniforms.uUvRect.value as THREE.Vector4;
  v.set(rect[0], rect[1], rect[2], rect[3]);
}
