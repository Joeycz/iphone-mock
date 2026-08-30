import { useLayoutEffect, useMemo, useRef } from "react";
import type { Mesh } from "three";
import { ProceduralPhone } from "./ProceduralPhone";

export function PhoneRig({ onScreenMesh }: { onScreenMesh?: (mesh: Mesh) => void }) {
  const group = useMemo(() => ProceduralPhone.build(), []);
  const onScreenMeshRef = useRef(onScreenMesh);
  onScreenMeshRef.current = onScreenMesh;

  useLayoutEffect(() => {
    const screen = group.getObjectByName("Screen") as Mesh;
    onScreenMeshRef.current?.(screen);
  }, [group]);

  return <primitive object={group} />;
}
