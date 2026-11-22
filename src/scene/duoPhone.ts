import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { makeScreenMaterial, setHandoffFold } from "./ScreenMaterial";
import { PHONE_DUO } from "./phoneSpecs";

export const IPHONE_DUO_MODEL = "/models/iphone-duo/iphone-duo.gltf";
export const DUO_INNER_WALLPAPER = "/models/iphone-duo/wallpapers/apple-desert.avif";
export const DUO_COVER_WALLPAPER = "/models/iphone-duo/wallpapers/apple-desert-cover.avif";
export { DUO_INNER_UI, DUO_OUTER_UI } from "./duoWallpaper";
export const DUO_INNER_SCREEN = "skeleton_0_3_screenTexture_geo";
export const DUO_COVER_SCREEN = "skeleton_0_7_outerDisplayScreenTexture_geo";
export const DUO_SLIDER_CLIP = "Slider";

const FINISH_ENV_CAP = 0.46;

export type DuoRig = {
  group: THREE.Group;
  screens: THREE.Mesh[];
  setFold: (fold: number) => void;
};

/** Keep the four strongest influences; Three's default skinning only samples WEIGHTS_0. */
export function compactSkinInfluences(geometry: THREE.BufferGeometry, limit = 4): void {
  const index0 = geometry.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
  const weight0 = geometry.getAttribute("skinWeight") as THREE.BufferAttribute | undefined;
  const index1 = geometry.getAttribute("joints_1") as THREE.BufferAttribute | undefined;
  const weight1 = geometry.getAttribute("weights_1") as THREE.BufferAttribute | undefined;
  if (!index0 || !weight0 || !index1 || !weight1) return;

  const indexAt = (attr: THREE.BufferAttribute, i: number, k: number) =>
    [attr.getX(i), attr.getY(i), attr.getZ(i), attr.getW(i)][k]!;
  const weightAt = (attr: THREE.BufferAttribute, i: number, k: number) =>
    [attr.getX(i), attr.getY(i), attr.getZ(i), attr.getW(i)][k]!;

  for (let i = 0; i < index0.count; i++) {
    const bones = [0, 1, 2, 3, 0, 1, 2, 3].map((k, slot) => ({
      i: indexAt(slot < 4 ? index0 : index1, i, k),
      w: weightAt(slot < 4 ? weight0 : weight1, i, k),
    })).sort((a, b) => b.w - a.w).slice(0, limit);
    const sum = bones.reduce((acc, bone) => acc + bone.w, 0) || 1;
    const x = bones[0] ?? { i: 0, w: 0 };
    const y = bones[1] ?? { i: 0, w: 0 };
    const z = bones[2] ?? { i: 0, w: 0 };
    const w = bones[3] ?? { i: 0, w: 0 };
    index0.setXYZW(i, x.i, y.i, z.i, w.i);
    weight0.setXYZW(i, x.w / sum, y.w / sum, z.w / sum, w.w / sum);
  }
  index0.needsUpdate = true;
  weight0.needsUpdate = true;
  geometry.deleteAttribute("joints_1");
  geometry.deleteAttribute("weights_1");
}

function materialList(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function screenMaterialFor(name: string): THREE.ShaderMaterial {
  const inner = name === DUO_INNER_SCREEN;
  return makeScreenMaterial({
    screenW: inner ? PHONE_DUO.innerW : PHONE_DUO.coverW,
    screenH: inner ? PHONE_DUO.innerH : PHONE_DUO.coverH,
    radius: PHONE_DUO.screenRadius,
    islandW: 0,
    islandH: 0,
    islandTop: 0,
    clip: false,
    handoff: true,
    isCover: !inner,
  });
}

export function buildDuoRig(gltf: GLTF): DuoRig {
  const group = new THREE.Group();
  group.name = "PhoneRig";

  const model = cloneSkinned(gltf.scene);
  model.scale.setScalar(PHONE_DUO.modelScale);
  model.rotation.x = PHONE_DUO.rootRotationX;

  let inner: THREE.Mesh | null = null;
  let cover: THREE.Mesh | null = null;

  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    if (mesh.geometry.getAttribute("joints_1")) {
      mesh.geometry = mesh.geometry.clone();
      compactSkinInfluences(mesh.geometry);
    }

    if (mesh.name === DUO_INNER_SCREEN || mesh.name === DUO_COVER_SCREEN) {
      mesh.material = screenMaterialFor(mesh.name);
      mesh.renderOrder = 3;
      if (mesh.name === DUO_INNER_SCREEN) inner = mesh;
      else cover = mesh;
      return;
    }

    const clonedMaterials = materialList(mesh).map((material) => {
      const clone = material.clone();
      const pbr = clone as THREE.MeshStandardMaterial;
      if (pbr.isMeshStandardMaterial) {
        pbr.envMapIntensity = Math.min(pbr.envMapIntensity || 1, FINISH_ENV_CAP);
      }
      return clone;
    });
    mesh.material = Array.isArray(mesh.material) ? clonedMaterials : clonedMaterials[0]!;
  });

  if (!inner || !cover) {
    throw new Error("iPhone Duo model is missing inner or cover screen meshes");
  }
  const innerScreen = inner as THREE.Mesh;
  const coverScreen = cover as THREE.Mesh;

  group.add(model);
  const axes = new THREE.AxesHelper(0.08);
  axes.name = "DebugAxes";
  axes.visible = false;
  group.add(axes);

  const mixer = new THREE.AnimationMixer(model);
  const clip = gltf.animations.find((item) => item.name === DUO_SLIDER_CLIP);
  const action = clip ? mixer.clipAction(clip) : null;
  if (action) {
    action.play();
    action.paused = true;
    action.enabled = true;
  }

  const bodyInverse = new THREE.Matrix4();

  const setFold = (fold: number) => {
    if (action && clip) {
      action.time = THREE.MathUtils.clamp(fold, 0, 1) * clip.duration;
      mixer.update(0);
    }
    model.updateMatrixWorld(true);
    bodyInverse.copy(model.matrixWorld).invert();
    setHandoffFold([innerScreen, coverScreen], fold, bodyInverse);
  };
  setFold(PHONE_DUO.defaultFold);

  return { group, screens: [innerScreen, coverScreen], setFold };
}
