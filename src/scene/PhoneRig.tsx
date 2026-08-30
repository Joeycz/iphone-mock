import { useMemo } from "react";
import * as THREE from "three";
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

export function PhoneRig({ store }: { store: PhonePoseStore }) {
  const group = useMemo(() => buildRig(), []);
  usePhonePose(group, store);
  return <primitive object={group} />;
}
