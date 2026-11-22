import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { PhoneRig } from "../scene/PhoneRig";
import { DUO_INNER_WALLPAPER } from "../scene/duoPhone";
import { setAvDelayMs, type PhonePoseStore } from "../scene/phonePoseStore";
import { type HeroDevice } from "../scene/phoneSpecs";
import { StudioLights } from "../scene/lights";
import { DEFAULT_UV_RECT, setScreenCover, setUvRect, type UvRect } from "../scene/ScreenMaterial";
import { CanvasDriver } from "../screen/CanvasDriver";
import { CaptureDriver } from "../screen/CaptureDriver";
import { ColorDriver } from "../screen/ColorDriver";
import { createDemoUi } from "../screen/demoUi";
import { ImageDriver } from "../screen/ImageDriver";
import { RemoteScreenDriver } from "../screen/RemoteScreenDriver";
import type { ScreenDriver } from "../screen/types";
import type { AppTheme } from "../theme/theme";
import { VideoDriver } from "../screen/VideoDriver";
import { DEFAULT_AV_DELAY_MS } from "../pose/delayBuffer";
import { StudioCamera } from "./camera/StudioCamera";
import { CAMERA_PRESETS, type CameraPresetName } from "./camera/presets";
import { RecordBar, RecordGlBridge } from "./hud/RecordBar";
import { DrawingBufferHud, DrawingBufferProbe } from "./hud/StatsHud";
import { ScreenSourcePanel } from "./hud/ScreenSourcePanel";

const W = 1920;
const H = 1080;
const PRO_MAX_WALLPAPER_URL = "/models/iphone-17-pro-max/textures/wallpaper%20orange_5.jpeg";
const PRO_MAX_WALLPAPER_LABEL = "wallpaper orange";
const DUO_WALLPAPER_LABEL = "duo desert";

function defaultWallpaper(device: HeroDevice): { inner: string; label: string; lockScreen: boolean } {
  if (device === "iphone-duo") {
    return { inner: DUO_INNER_WALLPAPER, label: DUO_WALLPAPER_LABEL, lockScreen: true };
  }
  return { inner: PRO_MAX_WALLPAPER_URL, label: PRO_MAX_WALLPAPER_LABEL, lockScreen: false };
}

function makeDefaultWallpaperDriver(device: HeroDevice): ImageDriver {
  const wallpaper = defaultWallpaper(device);
  return new ImageDriver(wallpaper.inner, undefined, wallpaper.lockScreen);
}
const CAMERA_LABELS: Record<CameraPresetName, string> = {
  front: "Front",
  threeQuarter: "3/4",
  lowAngle: "Low",
};

function stageScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1;
  return Math.max(width / W, height / H);
}

function ScreenTicker({ driverRef }: { driverRef: RefObject<ScreenDriver | null> }) {
  useFrame(() => {
    driverRef.current?.tick?.(performance.now());
  });
  return null;
}

function StageBackground({ theme }: { theme: AppTheme }) {
  const scene = useThree((state) => state.scene);
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2d context unavailable");

    ctx.fillStyle = theme === "dark" ? "#0b0f12" : "#d5d6d2";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (theme === "light") {
      const vignette = ctx.createRadialGradient(
        canvas.width / 2,
        canvas.height / 2,
        0,
        canvas.width / 2,
        canvas.height / 2,
        canvas.width * 0.42,
      );
      vignette.addColorStop(0, "rgba(64, 75, 79, 0.14)");
      vignette.addColorStop(0.55, "rgba(64, 75, 79, 0.045)");
      vignette.addColorStop(1, "rgba(64, 75, 79, 0)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.strokeStyle = theme === "dark" ? "rgba(182, 203, 207, 0.035)" : "rgba(46, 57, 60, 0.04)";
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let x = 0.25; x < canvas.width; x += 44) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
    }
    for (let y = 0.25; y < canvas.height; y += 44) {
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
    }
    ctx.stroke();

    const background = new THREE.CanvasTexture(canvas);
    background.colorSpace = THREE.SRGBColorSpace;
    background.generateMipmaps = false;
    background.minFilter = THREE.LinearFilter;
    background.magFilter = THREE.LinearFilter;
    background.needsUpdate = true;
    return background;
  }, [theme]);

  useEffect(() => {
    scene.background = texture;
    return () => {
      if (scene.background === texture) scene.background = null;
      texture.dispose();
    };
  }, [scene, texture]);

  return null;
}

function StudioScene({
  preset,
  onDrawingBuffer,
  poseStore,
  device,
  onScreenMeshes,
  driverRef,
  onGl,
  theme,
  cameraFramingScale,
}: {
  preset: CameraPresetName;
  onDrawingBuffer: (width: number, height: number) => void;
  poseStore: PhonePoseStore;
  device: HeroDevice;
  onScreenMeshes: (meshes: THREE.Mesh[]) => void;
  driverRef: RefObject<ScreenDriver | null>;
  onGl: (gl: THREE.WebGLRenderer) => void;
  theme: AppTheme;
  cameraFramingScale: number;
}) {
  return (
    <>
      <StageBackground theme={theme} />
      <StudioLights />
      <PhoneRig key={device} store={poseStore} device={device} onScreenMeshes={onScreenMeshes} />
      <StudioCamera preset={preset} framingScale={cameraFramingScale} />
      <ScreenTicker driverRef={driverRef} />
      <DrawingBufferProbe onSize={onDrawingBuffer} />
      <RecordGlBridge onGl={onGl} />
    </>
  );
}

export function StudioCanvas({
  theme,
  roomId,
  poseStore,
  phoneConnected,
  poseHz,
  device,
  onDeviceChange,
}: {
  theme: AppTheme;
  roomId: string;
  poseStore: PhonePoseStore;
  phoneConnected: boolean;
  poseHz: number;
  device: HeroDevice;
  onDeviceChange: (device: HeroDevice) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(() =>
    typeof window === "undefined" ? 1 : stageScale(window.innerWidth, window.innerHeight),
  );
  const [preset, setPreset] = useState<CameraPresetName>("front");
  const [cameraFramingScale, setCameraFramingScale] = useState(1);
  const [buffer, setBuffer] = useState({ width: 0, height: 0 });
  const [cover, setCover] = useState(true);
  const [source, setSource] = useState(() => defaultWallpaper(device).label);
  const [screenStatus, setScreenStatus] = useState("");
  const [gl, setGl] = useState<THREE.WebGLRenderer | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [avDelayMs, setAvDelayMsUi] = useState(DEFAULT_AV_DELAY_MS);
  const [uvRect, setUvRectUi] = useState<UvRect>(DEFAULT_UV_RECT);
  const screenRef = useRef<THREE.Mesh[]>([]);
  const [, setFoldRev] = useState(0);
  const driverRef = useRef<ScreenDriver | null>(null);
  const coverRef = useRef(cover);
  coverRef.current = cover;
  const uvRectRef = useRef(uvRect);
  uvRectRef.current = uvRect;
  const poseStoreRef = useRef(poseStore);
  poseStoreRef.current = poseStore;

  useEffect(() => {
    screenRef.current = [];
    const previous = driverRef.current;
    driverRef.current = null;
    previous?.dispose();
    setSource(defaultWallpaper(device).label);
  }, [device]);

  const onDrawingBuffer = useCallback((width: number, height: number) => {
    setBuffer((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  }, []);

  const onGl = useCallback((renderer: THREE.WebGLRenderer) => {
    setGl(renderer);
  }, []);

  const applyScreenSettings = (meshes: THREE.Mesh[]) => {
    if (meshes.length === 0) return;
    setScreenCover(meshes, coverRef.current);
    setUvRect(meshes, uvRectRef.current);
  };

  const onScreenMeshes = useCallback((meshes: THREE.Mesh[]) => {
    screenRef.current = meshes;
    if (!driverRef.current) {
      const wallpaper = defaultWallpaper(device);
      driverRef.current = makeDefaultWallpaperDriver(device);
      setSource(wallpaper.label);
    }
    driverRef.current.attach(meshes);
    applyScreenSettings(meshes);
  }, [device]);

  const replaceDriver = useCallback((driver: ScreenDriver, label: string) => {
    const meshes = screenRef.current;
    const prev = driverRef.current;
    prev?.detach();
    driverRef.current = driver;
    if (meshes.length > 0) {
      driver.attach(meshes);
      applyScreenSettings(meshes);
    }
    prev?.dispose();
    const capturingUsb = driver instanceof CaptureDriver;
    const live = capturingUsb || driver instanceof RemoteScreenDriver;
    poseStoreRef.current.liveCapture = live;
    setCapturing(capturingUsb);
    setSource(label);
  }, []);

  const startCapture = useCallback(async () => {
    if (captureBusy || driverRef.current instanceof CaptureDriver) return;
    setCaptureBusy(true);
    setCaptureError(null);
    try {
      const driver = await CaptureDriver.start(() => {
        if (!(driverRef.current instanceof CaptureDriver)) return;
        const wallpaper = defaultWallpaper(device);
        replaceDriver(makeDefaultWallpaperDriver(device), wallpaper.label);
      });
      replaceDriver(driver, "live capture");
    } catch (err) {
      poseStoreRef.current.liveCapture = false;
      setCapturing(false);
      setCaptureError(err instanceof Error ? err.message : String(err));
    } finally {
      setCaptureBusy(false);
    }
  }, [captureBusy, replaceDriver, device]);

  useEffect(() => {
    const meshes = screenRef.current;
    if (meshes.length > 0) setScreenCover(meshes, cover);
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
      const aspect = el.clientHeight > 0 ? el.clientWidth / el.clientHeight : 16 / 9;
      setCameraFramingScale(Math.max(1, aspect / (16 / 9)));
    };
    fit();
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={viewportRef} className="studio-canvas">
      <div
        className="stage"
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          width: W,
          height: H,
          transform: `translate(-50%, -50%) scale(${scale})`,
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
            gl.toneMappingExposure = 0.76;
            const cam = camera as THREE.PerspectiveCamera;
            cam.aspect = 16 / 9;
            cam.updateProjectionMatrix();
          }}
        >
          <StudioScene
            preset={preset}
            onDrawingBuffer={onDrawingBuffer}
            poseStore={poseStore}
            device={device}
            onScreenMeshes={onScreenMeshes}
            driverRef={driverRef}
            onGl={onGl}
            theme={theme}
            cameraFramingScale={cameraFramingScale * (device === "iphone-duo" ? 1.18 : 1)}
          />
        </Canvas>
      </div>
      <DrawingBufferHud width={buffer.width} height={buffer.height} />
      <RecordBar renderer={gl} />
      <ScreenSourcePanel
        cover={cover}
        source={source}
        screenStatus={screenStatus}
        capturing={capturing}
        captureBusy={captureBusy}
        captureError={captureError}
        avDelayMs={avDelayMs}
        uvRect={uvRect}
        phoneConnected={phoneConnected}
        poseHz={poseHz}
        onCoverChange={setCover}
        onImageFile={(file) => replaceDriver(new ImageDriver(file), file.name)}
        onVideoFile={(file) => replaceDriver(new VideoDriver(file), file.name)}
        onDefaultWallpaper={() => {
          const wallpaper = defaultWallpaper(device);
          replaceDriver(makeDefaultWallpaperDriver(device), wallpaper.label);
        }}
        onRemoteScreen={() => {
          setScreenStatus("连接中…");
          replaceDriver(new RemoteScreenDriver(roomId, setScreenStatus, defaultWallpaper(device).inner), "native screen");
        }}
        onDemoCanvas={() => replaceDriver(new CanvasDriver(createDemoUi()), "demo canvas")}
        onRedTest={() => replaceDriver(new ColorDriver("#ff0000"), "red test")}
        onToggleCapture={() => {
          if (driverRef.current instanceof CaptureDriver) {
            const wallpaper = defaultWallpaper(device);
            replaceDriver(makeDefaultWallpaperDriver(device), wallpaper.label);
          } else {
            void startCapture();
          }
        }}
        onAvDelayMs={(ms) => {
          setAvDelayMs(poseStore, ms);
          setAvDelayMsUi(poseStore.avDelayMs);
        }}
        onUvRect={(rect) => {
          setUvRectUi(rect);
          uvRectRef.current = rect;
          const meshes = screenRef.current;
          if (meshes.length > 0) setUvRect(meshes, rect);
        }}
      />
      <div className="preset-bar">
        <span className="preset-bar__label">DEVICE</span>
        <button type="button" aria-pressed={device === "iphone-17-pro-max"} onClick={() => onDeviceChange("iphone-17-pro-max")}>
          17 Pro Max
        </button>
        <button type="button" aria-pressed={device === "iphone-duo"} onClick={() => onDeviceChange("iphone-duo")}>
          Duo
        </button>
        <span className="preset-bar__label">VIEW</span>
        {CAMERA_PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            aria-pressed={preset === p.name}
            onClick={() => setPreset(p.name)}
          >
            {CAMERA_LABELS[p.name]}
          </button>
        ))}
        {device === "iphone-duo" ? (
          <label className="preset-bar__fold">
            <span className="preset-bar__label">FOLD</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.001}
              value={poseStore.fold}
              aria-label="Open or fold iPhone Duo"
              onChange={(e) => {
                poseStore.fold = Number(e.target.value);
                setFoldRev((n) => n + 1);
              }}
            />
            <span className="preset-bar__fold-value">{Math.round(poseStore.fold * 180)}°</span>
          </label>
        ) : null}
      </div>
    </div>
  );
}
