import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { PhoneRig } from "../scene/PhoneRig";
import { StudioLights } from "../scene/lights";
import { StudioCamera } from "./camera/StudioCamera";
import { CAMERA_PRESETS, type CameraPresetName } from "./camera/presets";
import { DrawingBufferProbe, StatsHud } from "./hud/StatsHud";

const W = 1920;
const H = 1080;

function StudioScene({
  preset,
  onDrawingBuffer,
}: {
  preset: CameraPresetName;
  onDrawingBuffer: (width: number, height: number) => void;
}) {
  return (
    <>
      <color attach="background" args={["#12141a"]} />
      <StudioLights />
      <PhoneRig />
      <StudioCamera preset={preset} />
      <DrawingBufferProbe onSize={onDrawingBuffer} />
    </>
  );
}

export function StudioCanvas() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [preset, setPreset] = useState<CameraPresetName>("front");
  const [buffer, setBuffer] = useState({ width: 0, height: 0 });
  const onDrawingBuffer = useCallback((width: number, height: number) => {
    setBuffer((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  }, []);

  useEffect(() => {
    const fit = () => {
      const el = viewportRef.current;
      if (!el) return;
      setScale(Math.min(el.clientWidth / W, el.clientHeight / H));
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
          <StudioScene preset={preset} onDrawingBuffer={onDrawingBuffer} />
        </Canvas>
      </div>
      <StatsHud width={buffer.width} height={buffer.height} />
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
