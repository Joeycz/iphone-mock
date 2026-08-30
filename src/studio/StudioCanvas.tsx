import { Canvas } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import * as THREE from "three";
import { PhoneRig } from "../scene/PhoneRig";
import type { PhonePoseStore } from "../scene/phonePoseStore";
import { StudioLights } from "../scene/lights";
import { StudioCamera } from "./camera/StudioCamera";
import { CAMERA_PRESETS, type CameraPresetName } from "./camera/presets";
import { DrawingBufferHud, DrawingBufferProbe } from "./hud/StatsHud";

const W = 1920;
const H = 1080;

function stageScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1;
  return Math.min(width / W, height / H);
}

function StudioScene({
  preset,
  onDrawingBuffer,
  poseStore,
}: {
  preset: CameraPresetName;
  onDrawingBuffer: (width: number, height: number) => void;
  poseStore: PhonePoseStore;
}) {
  return (
    <>
      <color attach="background" args={["#12141a"]} />
      <StudioLights />
      <PhoneRig store={poseStore} />
      <StudioCamera preset={preset} />
      <DrawingBufferProbe onSize={onDrawingBuffer} />
    </>
  );
}

export function StudioCanvas({ poseStore }: { poseStore: PhonePoseStore }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(() =>
    typeof window === "undefined" ? 1 : stageScale(window.innerWidth, window.innerHeight),
  );
  const [preset, setPreset] = useState<CameraPresetName>("front");
  const [buffer, setBuffer] = useState({ width: 0, height: 0 });
  const onDrawingBuffer = useCallback((width: number, height: number) => {
    setBuffer((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  }, []);

  useLayoutEffect(() => {
    const fit = () => {
      const el = viewportRef.current;
      if (!el) return;
      setScale(stageScale(el.clientWidth, el.clientHeight));
    };
    fit();
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={viewportRef}
      style={{ position: "absolute", inset: 0, overflow: "hidden", display: "grid", placeItems: "center" }}
    >
      <div
        className="stage"
        style={{
          width: W,
          height: H,
          transform: `scale(${scale})`,
          transformOrigin: "center center",
        }}
      >
        <Canvas
          dpr={1}
          resize={{ offsetSize: true }}
          gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
          camera={{ fov: 32, near: 0.05, far: 5, position: [0, 0, 0.32], aspect: 16 / 9 }}
          style={{ width: W, height: H, display: "block" }}
          onCreated={({ gl, camera }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1;
            const cam = camera as THREE.PerspectiveCamera;
            cam.aspect = 16 / 9;
            cam.updateProjectionMatrix();
          }}
        >
          <StudioScene preset={preset} onDrawingBuffer={onDrawingBuffer} poseStore={poseStore} />
        </Canvas>
      </div>
      <DrawingBufferHud width={buffer.width} height={buffer.height} />
      <div className="preset-bar">
        {CAMERA_PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            aria-pressed={preset === p.name}
            onClick={() => setPreset(p.name)}
          >
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}
