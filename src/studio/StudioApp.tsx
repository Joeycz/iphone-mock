import { useEffect, useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { connectStudioSocket, type StudioConnection } from "../net/studioSocket";
import type { RelativeMode } from "../pose/calibrate";
import { DEFAULT_AV_DELAY_MS } from "../pose/delayBuffer";
import { createPhonePoseStore, ingestPose } from "../scene/phonePoseStore";
import { parseHeroDevice, type HeroDevice } from "../scene/phoneSpecs";
import { ThemeToggle } from "../theme/ThemeToggle";
import { useTheme } from "../theme/theme";
import { StudioCanvas } from "./StudioCanvas";
import { PairingPanel } from "./hud/PairingPanel";
import { PoseDebugPanel } from "./hud/PoseDebugPanel";
import { StatsHud } from "./hud/StatsHud";

function readStudioFlags(): { debug: boolean; relative: RelativeMode; invertGamma: boolean } {
  if (typeof window === "undefined") {
    return { debug: false, relative: "world", invertGamma: false };
  }
  const sp = new URLSearchParams(window.location.search);
  return {
    debug: sp.get("debug") === "1",
    relative: sp.get("relative") === "body" ? "body" : "world",
    invertGamma: sp.get("invertGamma") === "1",
  };
}

function readStudioRoomId(): string {
  try {
    const existing = sessionStorage.getItem("roomId");
    if (existing) return existing;
    const id = nanoid(12);
    sessionStorage.setItem("roomId", id);
    return id;
  } catch {
    return nanoid(12);
  }
}

type PoseHud = {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  orient: number | null;
  poseHz: number;
  avDelayMs: number;
  liveCapture: boolean;
};

const EMPTY_HUD: PoseHud = {
  alpha: null,
  beta: null,
  gamma: null,
  orient: null,
  poseHz: 0,
  avDelayMs: DEFAULT_AV_DELAY_MS,
  liveCapture: false,
};

export function StudioApp() {
  const { theme, setTheme } = useTheme();
  const [roomId] = useState(readStudioRoomId);
  const [status, setStatus] = useState("connecting");
  const [studioConnected, setStudioConnected] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const [hud, setHud] = useState<PoseHud>(EMPTY_HUD);
  const [device, setDevice] = useState<HeroDevice>(() =>
    typeof window === "undefined" ? "iphone-17-pro-max" : parseHeroDevice(new URLSearchParams(window.location.search).get("device")),
  );
  const flags = useMemo(() => readStudioFlags(), []);
  const poseStore = useMemo(() => createPhonePoseStore(flags), [flags]);

  const onDeviceChange = (next: HeroDevice) => {
    setDevice(next);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next === "iphone-duo") url.searchParams.set("device", "duo");
    else url.searchParams.delete("device");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  };

  const poseRef = useRef({
    alpha: 0,
    beta: 0,
    gamma: 0,
    orient: 0,
    has: false,
    times: [] as number[],
  });

  useEffect(() => {
    try {
      sessionStorage.setItem("roomId", roomId);
    } catch {
      /* ignore */
    }
  }, [roomId]);

  const reconnectRef = useRef<() => void>(() => {});
  const connRef = useRef<StudioConnection | null>(null);

  useEffect(() => {
    let cancelled = false;
    let gen = 0;
    let timer: number | undefined;
    let conn: StudioConnection | null = null;
    let liveStatus = "disconnected";
    let allowIdleRetry = true;

    const connect = (force: boolean) => {
      if (cancelled) return;
      if (liveStatus === "hello_ok") return;
      gen += 1;
      const my = gen;
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
      conn?.close();
      conn = connectStudioSocket(
        roomId,
        {
          onHelloOk: (msg) => {
            if (cancelled || my !== gen) return;
            allowIdleRetry = true;
            liveStatus = "hello_ok";
            setStatus("hello_ok");
            setStudioConnected(msg.studioConnected);
            setPhoneConnected(msg.phoneConnected);
          },
          onHelloReject: (msg) => {
            if (cancelled || my !== gen) return;
            allowIdleRetry = false;
            liveStatus = msg.reason === "role_taken" ? "replaced" : `reject:${msg.reason}`;
            setStatus(liveStatus);
            setStudioConnected(false);
          },
          onRoom: (msg) => {
            if (cancelled || my !== gen) return;
            setStudioConnected(msg.studioConnected);
            setPhoneConnected(msg.phoneConnected);
          },
          onPose: (msg) => {
            const now = performance.now();
            ingestPose(poseStore, msg, now);
            const p = poseRef.current;
            p.alpha = msg.alpha;
            p.beta = msg.beta;
            p.gamma = msg.gamma;
            p.orient = msg.orient;
            p.has = true;
            p.times.push(now);
            while (p.times.length && p.times[0]! < now - 1000) p.times.shift();
          },
          onClose: () => {
            if (cancelled || my !== gen) return;
            if (liveStatus === "hello_ok" || liveStatus === "replaced") liveStatus = "replaced";
            else if (!liveStatus.startsWith("reject:")) liveStatus = "disconnected";
            setStatus(liveStatus);
            setStudioConnected(false);
            setPhoneConnected(false);
            if (allowIdleRetry) timer = window.setTimeout(() => connect(false), 500);
          },
        },
        force,
      );
      connRef.current = conn;
    };

    reconnectRef.current = () => {
      allowIdleRetry = true;
      liveStatus = liveStatus === "hello_ok" ? "disconnected" : liveStatus;
      connect(true);
    };
    connect(true);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      connRef.current = null;
      conn?.close();
    };
  }, [poseStore, roomId]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const p = poseRef.current;
      const now = performance.now();
      while (p.times.length && p.times[0]! < now - 1000) p.times.shift();
      setHud({
        alpha: p.has ? p.alpha : null,
        beta: p.has ? p.beta : null,
        gamma: p.has ? p.gamma : null,
        orient: p.has ? p.orient : null,
        poseHz: p.times.length,
        avDelayMs: poseStore.avDelayMs,
        liveCapture: poseStore.liveCapture,
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [poseStore]);

  return (
    <main className="studio-shell">
      <div className="studio-grid" aria-hidden="true" />
      <StudioCanvas
        theme={theme}
        roomId={roomId}
        poseStore={poseStore}
        phoneConnected={phoneConnected}
        poseHz={hud.poseHz}
        device={device}
        onDeviceChange={onDeviceChange}
      />
      <div className="studio-ui">
        <header className="studio-header">
          <div className="brand-lockup">
            <span className="brand-lockup__mark">IM</span>
            <div>
              <div className="eyebrow">LOCAL DEVICE STUDIO</div>
              <h1>iphone-mock</h1>
              <div className="brand-lockup__model">
                {device === "iphone-duo" ? (
                  <>iPhone Duo <span>· Foldable</span></>
                ) : (
                  <>iPhone 17 Pro Max <span>· Cosmic Orange</span></>
                )}
              </div>
            </div>
          </div>
          <div className="studio-header__mode">
            <span className="status-dot status-dot--live" />
            <span>LIVE CAPTURE</span>
            <span className="studio-header__divider" />
            <span>1920 × 1080</span>
          </div>
          <ThemeToggle theme={theme} onThemeChange={setTheme} className="studio-theme-toggle" />
        </header>

        <div className="studio-panel studio-panel--pairing">
          <div className="studio-panel__index">01</div>
          <div className="studio-panel__label">CONNECT DEVICE</div>
          <PairingPanel roomId={roomId} />
        </div>

        <StatsHud
          studioConnected={studioConnected}
          phoneConnected={phoneConnected}
          alpha={hud.alpha}
          beta={hud.beta}
          gamma={hud.gamma}
          orient={hud.orient}
          poseHz={hud.poseHz}
          status={status}
          avDelayMs={hud.avDelayMs}
          liveCapture={hud.liveCapture}
        />

        <PoseDebugPanel store={poseStore} onCalibrate={() => connRef.current?.sendCalibrate()} />

        {status !== "hello_ok" ? (
          <button className="studio-reconnect" type="button" onClick={() => reconnectRef.current()}>
            重新连接
          </button>
        ) : null}
      </div>
      <div className="studio-footer-note">
        <span>拖动旋转</span>
        <span className="studio-footer-note__line" />
        <span>滚轮缩放</span>
      </div>
    </main>
  );
}
