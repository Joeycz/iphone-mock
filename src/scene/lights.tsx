import { ContactShadows, Environment } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { Component, Suspense, useLayoutEffect, useState, type ReactNode } from "react";
import { PHONE_61 } from "./ProceduralPhone";

class EnvErrorBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

export function StudioLights() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const [hdrFailed, setHdrFailed] = useState(false);

  useLayoutEffect(() => {
    gl.toneMappingExposure = 1;
  }, [gl]);

  useLayoutEffect(() => {
    if (!hdrFailed) return;
    scene.environment = null;
  }, [hdrFailed, scene]);

  return (
    <>
      {!hdrFailed && (
        <EnvErrorBoundary onError={() => setHdrFailed(true)}>
          <Suspense fallback={null}>
            <Environment files="/hdri/studio_small_03_1k.hdr" />
          </Suspense>
        </EnvErrorBoundary>
      )}
      <directionalLight intensity={hdrFailed ? 1.6 : 1.2} position={[0.45, 0.7, 0.55]} castShadow={false} />
      {hdrFailed ? <hemisphereLight color="#f3f6ff" groundColor="#3a3a40" intensity={0.4} /> : null}
      <ContactShadows
        position={[0, -PHONE_61.bodyH / 2 - 0.0005, 0]}
        opacity={0.35}
        blur={2.2}
        scale={0.4}
        resolution={512}
        far={0.2}
      />
    </>
  );
}
