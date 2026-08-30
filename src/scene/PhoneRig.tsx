import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Mesh } from "three";
import { ProceduralPhone } from "./ProceduralPhone";
import type { PhonePoseStore } from "./phonePoseStore";
import { usePhonePose } from "./usePhonePose";

function buildRig(): THREE.Group {
  const rig = new THREE.Group();
  rig.name = "PhoneRig";
  rig.add(ProceduralPhone.build());
  const axes = new THREE.AxesHelper(0.08); // 8 cm RGB at the body origin for coord debug
  axes.name = "DebugAxes";
  axes.visible = false;
  rig.add(axes);
  return rig;
}

export function PhoneRig({
  store,
  onScreenMesh,
}: {
  store: PhonePoseStore;
  onScreenMesh?: (mesh: Mesh) => void;
}) {
  const group = useMemo(() => buildRig(), []);
  const onScreenMeshRef = useRef(onScreenMesh);
  onScreenMeshRef.current = onScreenMesh;
  usePhonePose(group, store);

  useLayoutEffect(() => {
    const screen = group.getObjectByName("Screen") as Mesh;
    onScreenMeshRef.current?.(screen);
  }, [group]);

  return <primitive object={group} />;
}
