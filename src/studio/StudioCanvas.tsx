import { Canvas, useFrame } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { PhoneRig } from "../scene/PhoneRig";
import type { PhonePoseStore } from "../scene/phonePoseStore";
import { StudioLights } from "../scene/lights";
import { setScreenCover } from "../scene/ScreenMaterial";
import { CanvasDriver } from "../screen/CanvasDriver";
import { ColorDriver } from "../screen/ColorDriver";
import { createDemoUi } from "../screen/demoUi";
import { ImageDriver } from "../screen/ImageDriver";
import type { ScreenDriver } from "../screen/types";
import { VideoDriver } from "../screen/VideoDriver";
import { StudioCamera } from "./camera/StudioCamera";
import { CAMERA_PRESETS, type CameraPresetName } from "./camera/presets";
import { RecordBar, RecordGlBridge } from "./hud/RecordBar";
import { DrawingBufferHud, DrawingBufferProbe } from "./hud/StatsHud";
import { ScreenSourcePanel } from "./hud/ScreenSourcePanel";

const W = 1920;
const H = 1080;

function stageScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1;
  return Math.min(width / W, height / H);
}

function ScreenTicker({ driverRef }: { driverRef: RefObject<ScreenDriver | null> }) {
  useFrame(() => {
    driverRef.current?.tick?.(performance.now());
  });
  return null;
}

function StudioScene({
  preset,
  onDrawingBuffer,
  poseStore,
  onScreenMesh,
  driverRef,
  onGl,
}: {
  preset: CameraPresetName;
  onDrawingBuffer: (width: number, height: number) => void;
  poseStore: PhonePoseStore;
  onScreenMesh: (mesh: THREE.Mesh) => void;
  driverRef: RefObject<ScreenDriver | null>;
  onGl: (gl: THREE.WebGLRenderer) => void;
}) {
  return (
    <>
      <color attach="background" args={["#12141a"]} />
      <StudioLights />
      <PhoneRig store={poseStore} onScreenMesh={onScreenMesh} />
      <StudioCamera preset={preset} />
      <ScreenTicker driverRef={driverRef} />
      <DrawingBufferProbe onSize={onDrawingBuffer} />
      <RecordGlBridge onGl={onGl} />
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
  const [cover, setCover] = useState(true);
  const [source, setSource] = useState("demo canvas");
  const [gl, setGl] = useState<THREE.WebGLRenderer | null>(null);
  const screenRef = useRef<THREE.Mesh | null>(null);
  const driverRef = useRef<ScreenDriver | null>(null);
  const coverRef = useRef(cover);
  coverRef.current = cover;

  const onDrawingBuffer = useCallback((width: number, height: number) => {
    setBuffer((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  }, []);

  const onGl = useCallback((renderer: THREE.WebGLRenderer) => {
    setGl(renderer);
  }, []);

  const onScreenMesh = useCallback((mesh: THREE.Mesh) => {
    screenRef.current = mesh;
    if (!driverRef.current) {
      driverRef.current = new CanvasDriver(createDemoUi());
    }
    driverRef.current.attach(mesh);
    setScreenCover(mesh, coverRef.current);
  }, []);

  const replaceDriver = useCallback((driver: ScreenDriver, label: string) => {
    const mesh = screenRef.current;
    const prev = driverRef.current;
    prev?.detach();
    driverRef.current = driver;
    if (mesh) {
      driver.attach(mesh);
      setScreenCover(mesh, coverRef.current);
    }
    prev?.dispose();
    setSource(label);
  }, []);

  useEffect(() => {
    const mesh = screenRef.current;
    if (mesh) setScreenCover(mesh, cover);
  }, [cover]);

  useEffect(() => {
    return () => {
      driverRef.current?.dispose();
      driverRef.current = null;
    };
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
          <StudioScene
            preset={preset}
            onDrawingBuffer={onDrawingBuffer}
            poseStore={poseStore}
            onScreenMesh={onScreenMesh}
            driverRef={driverRef}
            onGl={onGl}
          />
        </Canvas>
      </div>
      <DrawingBufferHud width={buffer.width} height={buffer.height} />
      <RecordBar renderer={gl} />
      <ScreenSourcePanel
        cover={cover}
        source={source}
        onCoverChange={setCover}
        onImageFile={(file) => replaceDriver(new ImageDriver(file), file.name)}
        onVideoFile={(file) => replaceDriver(new VideoDriver(file), file.name)}
        onDemoCanvas={() => replaceDriver(new CanvasDriver(createDemoUi()), "demo canvas")}
        onRedTest={() => replaceDriver(new ColorDriver("#ff0000"), "red test")}
      />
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
