import * as THREE from "three";

/** v1 is locked to `61`. 63 / 67 mm-class sizes are documented only. */
export const PHONE_61 = {
  bodyW: 71.5e-3,
  bodyH: 147.6e-3,
  bodyD: 8.25e-3,
  screenW: 62.3e-3,
  screenH: 134.9e-3,
  islandW: 19.97e-3,
  islandH: 5.86e-3,
  islandTop: 1.74e-3,
  frontGlassZ: 4.125e-3,
  screenZ: 4.275e-3,
  islandZ: 4.325e-3,
} as const;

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
      color: 0x8b8e92,
      metalness: 0.9,
      roughness: 0.28,
      clearcoat: 0.4,
      clearcoatRoughness: 0.22,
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
    const screenMat = new THREE.MeshBasicMaterial({
      color: 0x050506,
      toneMapped: false,
    });

    const body = mesh(
      "Body",
      extrudeRoundedBox(
        PHONE_61.bodyW,
        PHONE_61.bodyH,
        PHONE_61.bodyD,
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
        PHONE_61.bodyW - glassInset * 2,
        PHONE_61.bodyH - glassInset * 2,
        glassT,
        BODY_FACE_R - glassInset,
        0.12e-3,
        8,
        1,
      ),
      glassMat,
    );
    glass.position.z = PHONE_61.frontGlassZ + GLASS_Z_EPS - glassT / 2;
    group.add(glass);

    const screen = mesh("Screen", new THREE.PlaneGeometry(PHONE_61.screenW, PHONE_61.screenH), screenMat);
    screen.position.z = PHONE_61.screenZ;
    screen.renderOrder = 1;
    group.add(screen);

    const islandT = 0.22e-3;
    const island = mesh(
      "Island",
      extrudePlate(stadiumShape(PHONE_61.islandW, PHONE_61.islandH), islandT, 10),
      islandMat,
    );
    island.position.set(
      0,
      PHONE_61.screenH / 2 - PHONE_61.islandTop - PHONE_61.islandH / 2,
      PHONE_61.islandZ,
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

  const plateW = 38.5e-3;
  const plateH = 38.5e-3;
  const plateD = 2.3e-3;
  const plate = mesh(
    "BumpPlate",
    extrudeRoundedBox(plateW, plateH, plateD, 8.5e-3, 0.7e-3, 6, 1),
    bodyMat,
  );
  const backZ = -PHONE_61.bodyD / 2;
  plate.position.z = backZ - plateD / 2;
  bump.add(plate);

  const lensZ = backZ - plateD - 0.18e-3;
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

  const cx = PHONE_61.bodyW / 2 - plateW / 2 - 2.4e-3;
  const cy = PHONE_61.bodyH / 2 - plateH / 2 - 2.6e-3;
  bump.position.set(cx, cy, 0);

  addLens("LensWide", -7.2e-3, 7.2e-3, 6.2e-3);
  addLens("LensTele", 7.2e-3, -7.2e-3, 5.4e-3);

  const flash = mesh("Flash", new THREE.CircleGeometry(1.7e-3, 12), flashMat);
  flash.position.set(7.2e-3, 7.4e-3, lensZ);
  flash.rotation.y = Math.PI;
  bump.add(flash);

  return bump;
}

function buildButtons(bodyMat: THREE.Material): THREE.Group {
  const buttons = new THREE.Group();
  buttons.name = "Buttons";

  const makeBtn = (name: string, xSign: 1 | -1, y: number, length: number) => {
    const thick = 0.65e-3;
    const depth = 2.6e-3;
    const btn = mesh(name, new THREE.BoxGeometry(thick, length, depth), bodyMat);
    btn.position.set(xSign * (PHONE_61.bodyW / 2 + thick / 2 - 0.12e-3), y, 0);
    buttons.add(btn);
  };

  makeBtn("Power", 1, 22e-3, 16e-3);
  makeBtn("VolumeUp", -1, 28e-3, 10e-3);
  makeBtn("VolumeDown", -1, 15e-3, 10e-3);
  makeBtn("Action", -1, 48e-3, 6.5e-3);

  return buttons;
}
