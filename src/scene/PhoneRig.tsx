import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { Component, Suspense, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import type { Mesh } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createDuoComposer } from "./duoCompose";
import { buildDuoRig, IPHONE_DUO_MODEL } from "./duoPhone";
import { ProceduralPhone } from "./ProceduralPhone";
import { makeScreenMaterial } from "./ScreenMaterial";
import { PHONE_17_PRO_MAX, type HeroDevice } from "./phoneSpecs";
import type { PhonePoseStore } from "./phonePoseStore";
import { usePhonePose } from "./usePhonePose";

export const IPHONE_17_PRO_MAX_MODEL = "/models/iphone-17-pro-max/iphone-17-pro-max.glb";

function buildProceduralRig(): THREE.Group {
  const rig = new THREE.Group();
  rig.name = "PhoneRig";
  rig.add(ProceduralPhone.build());
  const axes = new THREE.AxesHelper(0.08); // 8 cm RGB at the body origin for coord debug
  axes.name = "DebugAxes";
  axes.visible = false;
  rig.add(axes);
  return rig;
}

function materialList(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

type GeometryGroup = THREE.BufferGeometry["groups"][number];

function isDisplayGroup(mesh: THREE.Mesh, geometryGroup: GeometryGroup): boolean {
  return materialList(mesh)[geometryGroup.materialIndex ?? 0]?.name === "OLED";
}

function displayGroups(mesh: THREE.Mesh): GeometryGroup[] {
  const groups = mesh.geometry.groups.filter((geometryGroup) => isDisplayGroup(mesh, geometryGroup));
  if (groups.length > 0) return groups;
  if (mesh.geometry.groups.length === 0 && materialList(mesh)[0]?.name === "OLED") {
    return [{
      start: 0,
      count: mesh.geometry.index?.count ?? mesh.geometry.getAttribute("position").count,
      materialIndex: 0,
    }];
  }
  return [];
}

function buildImportedRig(gltf: GLTF): { group: THREE.Group; screen: THREE.Mesh } {
  const group = new THREE.Group();
  group.name = "PhoneRig";

  const model = gltf.scene.clone(true);
  // The downloaded model faces -Z; iphone-mock keeps the screen on +Z.
  model.rotation.y = Math.PI;

  const displayMeshes: THREE.Mesh[] = [];
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    const clonedMaterials = materialList(mesh).map((material) => {
      const clone = material.clone();
      const pbr = clone as THREE.MeshStandardMaterial;
      if (pbr.isMeshStandardMaterial) {
        pbr.envMapIntensity = Math.min(pbr.envMapIntensity || 1, 0.46);
        const finishColors: Record<string, number> = {
          "Anodized aluminum": 0xd94b16,
          "Frosted glass": 0xb43b13,
          "Tinted glass": 0x8f2e12,
          "Metal tint": 0xc34415,
          "Plastic antena": 0xb94217,
        };
        const finishColor = finishColors[clone.name];
        if (finishColor !== undefined) pbr.color.setHex(finishColor);
        if (clone.name === "Anodized aluminum" || clone.name === "Frosted glass") {
          pbr.roughness = Math.max(pbr.roughness, 0.32);
        }
      }
      return clone;
    });
    mesh.material = Array.isArray(mesh.material) ? clonedMaterials : clonedMaterials[0]!;

    const oledGroups = displayGroups(mesh);
    if (oledGroups.length > 0) {
      displayMeshes.push(mesh);
      for (const group of oledGroups) {
        const material = materialList(mesh)[group.materialIndex ?? 0];
        if (!material) continue;
        material.transparent = true;
        material.opacity = 0;
        material.colorWrite = false;
        material.depthWrite = false;
      }
    }
  });

  group.add(model);

  // Keep the GLB's high-detail shell, but use a stable proxy for the dynamic screen.
  // The GLB's display is 72.9 × 158.3 mm and faces -Z before the rig's Y half-turn.
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(PHONE_17_PRO_MAX.screenW, PHONE_17_PRO_MAX.screenH),
    makeScreenMaterial(),
  );
  screen.name = "Screen";
  screen.renderOrder = 3;
  screen.position.z = PHONE_17_PRO_MAX.assetScreenZ;
  screen.rotation.y = Math.PI;
  model.add(screen);

  return { group, screen };
}

function ImportedPhone({
  store,
  onScreenMeshes,
}: {
  store: PhonePoseStore;
  onScreenMeshes?: (meshes: Mesh[]) => void;
}) {
  const gltf = useLoader(GLTFLoader, IPHONE_17_PRO_MAX_MODEL);
  const rig = useMemo(() => buildImportedRig(gltf), [gltf]);
  const onScreenMeshesRef = useRef(onScreenMeshes);
  onScreenMeshesRef.current = onScreenMeshes;
  usePhonePose(rig.group, store);

  useLayoutEffect(() => {
    onScreenMeshesRef.current?.([rig.screen]);
  }, [rig.screen]);

  return <primitive object={rig.group} />;
}

function ImportedDuo({
  store,
  onScreenMeshes,
}: {
  store: PhonePoseStore;
  onScreenMeshes?: (meshes: Mesh[]) => void;
}) {
  const gltf = useLoader(GLTFLoader, IPHONE_DUO_MODEL);
  const gl = useThree((state) => state.gl);
  const rig = useMemo(() => buildDuoRig(gltf), [gltf]);
  const composer = useMemo(() => createDuoComposer(), []);
  const onScreenMeshesRef = useRef(onScreenMeshes);
  onScreenMeshesRef.current = onScreenMeshes;
  usePhonePose(rig.group, store);
  useFrame(() => {
    rig.setFold(store.fold);
    composer.update(gl, rig.screens);
  });
  useLayoutEffect(() => () => composer.dispose(), [composer]);

  useLayoutEffect(() => {
    onScreenMeshesRef.current?.(rig.screens);
  }, [rig.screens]);

  return <primitive object={rig.group} />;
}

class ModelErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function PhoneRig({
  store,
  device = "iphone-17-pro-max",
  onScreenMeshes,
}: {
  store: PhonePoseStore;
  device?: HeroDevice;
  onScreenMeshes?: (meshes: Mesh[]) => void;
}) {
  const fallback = useMemo(() => buildProceduralRig(), []);
  return (
    <ModelErrorBoundary fallback={<primitive object={fallback} />}>
      <Suspense fallback={null}>
        {device === "iphone-duo" ? (
          <ImportedDuo store={store} onScreenMeshes={onScreenMeshes} />
        ) : (
          <ImportedPhone store={store} onScreenMeshes={onScreenMeshes} />
        )}
      </Suspense>
    </ModelErrorBoundary>
  );
}
