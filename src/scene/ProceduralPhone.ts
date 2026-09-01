import * as THREE from "three";
import { makeScreenMaterial } from "./ScreenMaterial";
import { PHONE_17_PRO_MAX } from "./phoneSpecs";

export { PHONE_17_PRO_MAX, PHONE_61 } from "./phoneSpecs";

const BODY_FACE_R = 11e-3;
const BODY_EDGE_R = 3.6e-3;
/** Outer glass face sits this far in front of the body (still behind Screen). */
const GLASS_Z_EPS = 0.04e-3;
/** Keep glass XY inside the body's flat front (inside the 3.6 mm edge bevel). */
const GLASS_FLAT_INSET = 0.2e-3;

function roundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w, h);
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h);
  s.lineTo(w - r, -h);
  s.absarc(w - r, -h + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, h - r);
  s.absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w + r, h);
  s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w, -h + r);
  s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

function stadiumShape(width: number, height: number): THREE.Shape {
  const r = Math.min(height, width) / 2;
  const half = Math.max(width / 2 - r, 0);
  const s = new THREE.Shape();
  s.absarc(-half, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
  s.absarc(half, 0, r, (Math.PI * 3) / 2, Math.PI / 2, false);
  return s;
}

function extrudeRoundedBox(
  width: number,
  height: number,
  depth: number,
  faceRadius: number,
  edgeRadius: number,
  curveSegments: number,
  bevelSegments: number,
): THREE.ExtrudeGeometry {
  const edge = Math.min(edgeRadius, depth / 2 - 1e-5, width / 4, height / 4);
  const innerW = width - edge * 2;
  const innerH = height - edge * 2;
  const innerR = Math.max(Math.min(faceRadius - edge, innerW / 2 - 1e-5, innerH / 2 - 1e-5), 1e-5);
  const geo = new THREE.ExtrudeGeometry(roundedRectShape(innerW, innerH, innerR), {
    depth: Math.max(depth - edge * 2, 1e-5),
    bevelEnabled: true,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments,
    curveSegments,
    steps: 1,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function extrudePlate(
  shape: THREE.Shape,
  thickness: number,
  curveSegments: number,
): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments,
    steps: 1,
  });
  geo.computeVertexNormals();
  return geo;
}

function mesh(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

export function countTriangles(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry;
    const index = geo.index;
    n += index ? index.count / 3 : geo.getAttribute("position").count / 3;
  });
  return n;
}

export const ProceduralPhone = {
  build(): THREE.Group {
    const group = new THREE.Group();
    group.name = "Phone";

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xe85b20,
      metalness: 0.72,
      roughness: 0.31,
      clearcoat: 0.25,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.62,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x141518,
      metalness: 0.15,
      roughness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      transmission: 0,
    });
    const islandMat = new THREE.MeshPhysicalMaterial({
      color: 0x050506,
      metalness: 0.7,
      roughness: 0.18,
      clearcoat: 0.8,
      clearcoatRoughness: 0.08,
      transmission: 0,
    });
    const lensRingMat = new THREE.MeshPhysicalMaterial({
      color: 0x2c2e32,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.35,
    });
    const lensGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1020,
      metalness: 0.2,
      roughness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      transmission: 0,
    });
    const flashMat = new THREE.MeshPhysicalMaterial({
      color: 0xf2efe6,
      metalness: 0.1,
      roughness: 0.12,
      emissive: 0x222018,
    });
    const screenMat = makeScreenMaterial();

    const body = mesh(
      "Body",
      extrudeRoundedBox(
        PHONE_17_PRO_MAX.bodyW,
        PHONE_17_PRO_MAX.bodyH,
        PHONE_17_PRO_MAX.bodyD,
        BODY_FACE_R,
        BODY_EDGE_R,
        8,
        2,
      ),
      bodyMat,
    );
    group.add(body);

    const glassInset = BODY_EDGE_R + GLASS_FLAT_INSET;
    const glassT = 0.35e-3;
    const glass = mesh(
      "FrontGlass",
      extrudeRoundedBox(
        PHONE_17_PRO_MAX.bodyW - glassInset * 2,
        PHONE_17_PRO_MAX.bodyH - glassInset * 2,
        glassT,
        BODY_FACE_R - glassInset,
        0.12e-3,
        8,
        1,
      ),
      glassMat,
    );
    glass.position.z = PHONE_17_PRO_MAX.frontGlassZ + GLASS_Z_EPS - glassT / 2;
    group.add(glass);

    const screen = mesh("Screen", new THREE.PlaneGeometry(PHONE_17_PRO_MAX.screenW, PHONE_17_PRO_MAX.screenH), screenMat);
    screen.position.z = PHONE_17_PRO_MAX.screenZ;
    screen.renderOrder = 1;
    group.add(screen);

    const islandT = 0.22e-3;
    const island = mesh(
      "Island",
      extrudePlate(stadiumShape(PHONE_17_PRO_MAX.islandW, PHONE_17_PRO_MAX.islandH), islandT, 10),
      islandMat,
    );
    island.position.set(
      0,
      PHONE_17_PRO_MAX.screenH / 2 - PHONE_17_PRO_MAX.islandTop - PHONE_17_PRO_MAX.islandH / 2,
      PHONE_17_PRO_MAX.islandZ,
    );
    island.renderOrder = 2;
    group.add(island);

    group.add(buildCameraBump(bodyMat, lensRingMat, lensGlassMat, flashMat));
    group.add(buildButtons(bodyMat));

    return group;
  },
};

function buildCameraBump(
  bodyMat: THREE.Material,
  ringMat: THREE.Material,
  glassMat: THREE.Material,
  flashMat: THREE.Material,
): THREE.Group {
  const bump = new THREE.Group();
  bump.name = "CameraBump";

  const plateW = 70.5e-3;
  const plateH = 40e-3;
  const plateD = 1.9e-3;
  const plate = mesh(
    "BumpPlate",
    extrudeRoundedBox(plateW, plateH, plateD, 8.5e-3, 0.7e-3, 8, 2),
    bodyMat,
  );
  const backZ = -PHONE_17_PRO_MAX.bodyD / 2;
  plate.position.z = backZ - plateD / 2;
  bump.add(plate);

  const glassPlate = mesh(
    "CameraPlateGlass",
    extrudeRoundedBox(63e-3, 33.5e-3, 0.35e-3, 7.3e-3, 0.2e-3, 8, 1),
    new THREE.MeshPhysicalMaterial({
      color: 0x15171c,
      metalness: 0.35,
      roughness: 0.12,
      clearcoat: 0.8,
      clearcoatRoughness: 0.08,
    }),
  );
  glassPlate.position.z = backZ - plateD - 0.18e-3;
  bump.add(glassPlate);

  const lensZ = backZ - plateD - 0.48e-3;
  const addLens = (name: string, x: number, y: number, radius: number) => {
    const ring = mesh(name, new THREE.CylinderGeometry(radius, radius, 0.55e-3, 18), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y, lensZ);
    bump.add(ring);
    const glass = mesh(
      `${name}Glass`,
      new THREE.CircleGeometry(radius * 0.78, 16),
      glassMat,
    );
    glass.position.set(x, y, lensZ - 0.32e-3);
    glass.rotation.y = Math.PI;
    bump.add(glass);
  };

  const cx = 0;
  const cy = PHONE_17_PRO_MAX.bodyH / 2 - plateH / 2 - 3.2e-3;
  bump.position.set(cx, cy, 0);

  addLens("LensWide", -17e-3, 8.8e-3, 6.6e-3);
  addLens("LensUltraWide", 0.5e-3, 8.8e-3, 6.1e-3);
  addLens("LensTele", -17e-3, -8.8e-3, 5.8e-3);

  const flash = mesh("Flash", new THREE.CircleGeometry(2.2e-3, 16), flashMat);
  flash.position.set(16.5e-3, 7.8e-3, lensZ);
  flash.rotation.y = Math.PI;
  bump.add(flash);

  const lidar = mesh("LiDAR", new THREE.CircleGeometry(2.9e-3, 16), glassMat);
  lidar.position.set(16.5e-3, -7.8e-3, lensZ);
  lidar.rotation.y = Math.PI;
  bump.add(lidar);

  return bump;
}

function buildButtons(bodyMat: THREE.Material): THREE.Group {
  const buttons = new THREE.Group();
  buttons.name = "Buttons";

  const makeBtn = (name: string, xSign: 1 | -1, y: number, length: number) => {
    const thick = 0.65e-3;
    const depth = 2.6e-3;
    const btn = mesh(name, new THREE.BoxGeometry(thick, length, depth), bodyMat);
    btn.position.set(xSign * (PHONE_17_PRO_MAX.bodyW / 2 + thick / 2 - 0.12e-3), y, 0);
    buttons.add(btn);
  };

  makeBtn("Power", 1, 22e-3, 16e-3);
  makeBtn("CameraControl", 1, -25e-3, 15e-3);
  makeBtn("VolumeUp", -1, 28e-3, 10e-3);
  makeBtn("VolumeDown", -1, 15e-3, 10e-3);
  makeBtn("Action", -1, 48e-3, 6.5e-3);

  return buttons;
}
