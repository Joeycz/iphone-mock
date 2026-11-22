import * as THREE from "three";

const COMPOSE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const COMPOSE_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uOverlay;
uniform vec3 uLetterbox;
uniform vec2 uWallpaperScale;
uniform vec2 uWallpaperShift;
uniform vec2 uUiScale;
uniform float uWipeAmount;
uniform float uWipePosition;
varying vec2 vUv;

vec3 sampleComposed(vec2 uv, float lod) {
  vec2 wpUv = (uv - 0.5) * uWallpaperScale + 0.5 + uWallpaperShift;
  vec3 wallpaper = uLetterbox;
  if (wpUv.x >= 0.0 && wpUv.x <= 1.0 && wpUv.y >= 0.0 && wpUv.y <= 1.0) {
    wallpaper = texture2D(uMap, wpUv, lod).rgb;
  }
  vec4 ui = texture2D(uOverlay, (uv - 0.5) * uUiScale + 0.5, lod);
  return mix(wallpaper, ui.rgb, ui.a);
}

void main() {
  float distanceToWipe = abs(vUv.x - uWipePosition);
  float mapped = clamp((distanceToWipe + 0.25) / 1.25, 0.0, 1.0);
  float blurArea = mapped * uWipeAmount * 2.5 / 0.75;
  float lod = clamp(blurArea, 0.0, 1.0) * 8.0;
  vec3 col = sampleComposed(vUv, lod);
  if (lod > 0.04) {
    float weight = 1.0;
    for (int i = 1; i <= 8; i++) {
      float f = float(i);
      float dist = sqrt(f / 8.0);
      float angle = f * 2.399963;
      vec2 offset = vec2(cos(angle), sin(angle)) * dist * blurArea * 0.035;
      float w = exp(-dist * dist * 1.35);
      col += sampleComposed(vUv + offset, lod) * w;
      weight += w;
    }
    col /= weight;
  }
  vec3 shade = vec3(smoothstep(1.3, 0.9, blurArea) * smoothstep(1.0, 0.9, abs(vUv.y - 0.5) * 2.0));
  float wipe = 1.0 - clamp(smoothstep(0.0, 1.0, distanceToWipe) * uWipeAmount * 1.5, 0.0, 1.0);
  float edges = mix(1.0, smoothstep(0.05, 0.5, vUv.x), smoothstep(0.0, 0.55, uWipeAmount));
  col *= mix(0.1, 1.0, wipe * edges) * shade;
  gl_FragColor = vec4(col, 1.0);
}
`;

function makeTarget(width: number, height: number): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
    stencilBuffer: false,
  });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  return target;
}

export type DuoComposer = {
  update: (gl: THREE.WebGLRenderer, screens: THREE.Mesh[]) => void;
  dispose: () => void;
};

export function createDuoComposer(): DuoComposer {
  const innerTarget = makeTarget(1600, 1125);
  const outerTarget = makeTarget(700, 1024);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null },
      uOverlay: { value: null },
      uLetterbox: { value: new THREE.Color("#000000") },
      uWallpaperScale: { value: new THREE.Vector2(1, 1) },
      uWallpaperShift: { value: new THREE.Vector2(0, 0) },
      uUiScale: { value: new THREE.Vector2(1.012, 1.012) },
      uWipeAmount: { value: 0 },
      uWipePosition: { value: 0.5 },
    },
    vertexShader: COMPOSE_VERT,
    fragmentShader: COMPOSE_FRAG,
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
  });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  const viewport = new THREE.Vector4();

  function compose(gl: THREE.WebGLRenderer, mesh: THREE.Mesh, target: THREE.WebGLRenderTarget) {
    const src = mesh.material as THREE.ShaderMaterial;
    if (!src.isShaderMaterial || !src.uniforms.uMap?.value) return;
    material.uniforms.uMap.value = src.uniforms.uMap.value;
    material.uniforms.uOverlay.value = src.uniforms.uOverlay.value;
    material.uniforms.uLetterbox.value.copy(src.uniforms.uLetterbox.value);
    material.uniforms.uWallpaperScale.value.copy(src.uniforms.uWallpaperScale.value);
    material.uniforms.uWallpaperShift.value.copy(src.uniforms.uWallpaperShift.value);
    material.uniforms.uUiScale.value.copy(src.uniforms.uUiScale.value);
    material.uniforms.uWipeAmount.value = src.uniforms.uWipeAmount.value;
    material.uniforms.uWipePosition.value = src.uniforms.uWipePosition.value;
    const previous = gl.getRenderTarget();
    gl.getViewport(viewport);
    gl.setRenderTarget(target);
    gl.setViewport(0, 0, target.width, target.height);
    gl.render(scene, camera);
    gl.setRenderTarget(previous);
    gl.setViewport(viewport);
    src.uniforms.uComposed.value = target.texture;
    src.uniforms.uHasComposed.value = 1;
  }

  return {
    update(gl, screens) {
      const inner = screens[0];
      const cover = screens[1];
      if (inner) compose(gl, inner, innerTarget);
      if (cover) compose(gl, cover, outerTarget);
    },
    dispose() {
      innerTarget.dispose();
      outerTarget.dispose();
      material.dispose();
    },
  };
}
