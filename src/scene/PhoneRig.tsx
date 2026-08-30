import { useMemo } from "react";
import { ProceduralPhone } from "./ProceduralPhone";

export function PhoneRig() {
  const group = useMemo(() => ProceduralPhone.build(), []);
  return <primitive object={group} />;
}
