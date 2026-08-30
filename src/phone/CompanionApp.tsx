import { useEffect, useRef, useState } from "react";
import { connectPhoneSocket, type PhoneConnection } from "../net/phoneSocket";
import { drawPoseGlyph, POSE_GLYPH_CSS, sizePoseGlyphCanvas } from "./PoseGlyph";
import {
  createEulerGate,
  isFiniteEuler,
  markEulerSent,
  shouldSendEuler,
  startOrientationPump,
  type EulerGate,
} from "./orientationPump";
import { requestOrientationPermission } from "./permission";

function readPhoneRoomId(): string {
  return new URLSearchParams(location.search).get("room") ?? "";
}

type Perm = "idle" | "granted" | "denied" | "unsupported";

function statusLabel(status: string): string {
  if (status === "replaced") return "被替换";
  return status;
}

export function CompanionApp() {
  const roomId = readPhoneRoomId();
  const [perm, setPerm] = useState<Perm>("idle");
  const [enabling, setEnabling] = useState(false);
  const [status, setStatus] = useState("disconnected");
  const [studioConnected, setStudioConnected] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const [aligned, setAligned] = useState(false);
  const [hud, setHud] = useState({
    alpha: null as number | null,
    beta: null as number | null,
    gamma: null as number | null,
    orient: null as number | null,
    poseHz: 0,
  });
  const [holdPortrait, setHoldPortrait] = useState(false);
  const secure = typeof window === "undefined" || window.isSecureContext;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gateRef = useRef<EulerGate | null>(null);
  const connRef = useRef<PhoneConnection | null>(null);
  const reconnectRef = useRef<() => void>(() => {});
  const permRef = useRef<Perm>("idle");
  const enableInFlight = useRef(false);
  const poseRef = useRef({
    alpha: 0,
    beta: 0,
    gamma: 0,
    orient: 0,
    has: false,
    times: [] as number[],
  });
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const alignedTimer = useRef<number | undefined>(undefined);

  const enableMotion = async () => {
    if (enableInFlight.current) return;
    enableInFlight.current = true;
    setEnabling(true);
    try {
      const result = await requestOrientationPermission();
      // Ignore a late denied/throw if an earlier call already granted.
      if (permRef.current === "granted") return;
      permRef.current = result;
      setPerm(result);
      if (result === "granted") {
        try {
          const orientation = screen.orientation as
            | (ScreenOrientation & { lock?: (type: string) => Promise<void> })
            | null
            | undefined;
          await orientation?.lock?.("portrait");
        } catch {
          setHoldPortrait(true);
        }
      }
    } finally {
      enableInFlight.current = false;
      setEnabling(false);
    }
  };

  useEffect(() => {
    if (perm !== "granted") return;
    gateRef.current = createEulerGate(performance.now());
    const canvas = canvasRef.current;
    if (canvas) sizePoseGlyphCanvas(canvas);

    const stopPump = startOrientationPump((event, orient) => {
      const alpha = event.alpha;
      const beta = event.beta;
      const gamma = event.gamma;
      if (alpha === null || beta === null || gamma === null) return;
      if (!isFiniteEuler(alpha, beta, gamma)) return;

      const ctx = canvasRef.current?.getContext("2d");
      if (ctx) drawPoseGlyph(ctx, { beta, gamma });

      const p = poseRef.current;
      p.alpha = alpha;
      p.beta = beta;
      p.gamma = gamma;
      p.orient = orient;
      p.has = true;

      const gate = gateRef.current;
      const now = performance.now();
      if (!gate) return;
      const absolute = event.absolute === true;
      if (!shouldSendEuler(gate, now, alpha, beta, gamma, absolute)) return;
      if (!connRef.current?.sendPose({ alpha, beta, gamma, orient, absolute })) return;
      markEulerSent(gate, now, alpha, beta, gamma);
      p.times.push(now);
      while (p.times.length && p.times[0]! < now - 1000) p.times.shift();
    });

    return () => {
      stopPump();
      if (alignedTimer.current !== undefined) window.clearTimeout(alignedTimer.current);
    };
  }, [perm]);

  useEffect(() => {
    if (perm !== "granted" || !roomId) return;
    let cancelled = false;
    let gen = 0;
    let timer: number | undefined;
    let liveStatus = "disconnected";
    let allowIdleRetry = true;

    const connect = (force: boolean) => {
      if (cancelled) return;
      // Don't tear down a live pose stream (Control Center / app-switcher peek).
      if (liveStatus === "hello_ok") return;
      gen += 1;
      const my = gen;
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
      connRef.current?.close();
      connRef.current = connectPhoneSocket(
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
            setPhoneConnected(false);
          },
          onRoom: (msg) => {
            if (cancelled || my !== gen) return;
            setStudioConnected(msg.studioConnected);
            setPhoneConnected(msg.phoneConnected);
          },
          onCalibrate: () => {
            if (cancelled || my !== gen) return;
            setAligned(true);
            if (alignedTimer.current !== undefined) window.clearTimeout(alignedTimer.current);
            alignedTimer.current = window.setTimeout(() => setAligned(false), 1200);
          },
          onClose: () => {
            if (cancelled || my !== gen) return;
            if (liveStatus === "hello_ok" || liveStatus === "replaced") liveStatus = "replaced";
            else if (!liveStatus.startsWith("reject:")) liveStatus = "disconnected";
            setStatus(liveStatus);
            setStudioConnected(false);
            setPhoneConnected(false);
            // Idle retry without force: a live occupant answers role_taken instead of a kick fight.
            if (allowIdleRetry) timer = window.setTimeout(() => connect(false), 500);
          },
        },
        force,
      );
    };

    reconnectRef.current = () => {
      allowIdleRetry = true;
      liveStatus = liveStatus === "hello_ok" ? "disconnected" : liveStatus;
      connect(true);
    };
    connect(true);

    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      if (liveStatus === "hello_ok") return;
      connect(false);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      connRef.current?.close();
      connRef.current = null;
    };
  }, [perm, roomId]);

  useEffect(() => {
    if (perm !== "granted") return;
    let cancelled = false;

    const requestLock = async () => {
      try {
        const sentinel = await navigator.wakeLock?.request("screen");
        if (!sentinel) return;
        if (cancelled) {
          void sentinel.release();
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        /* unsupported / not allowed */
      }
    };

    void requestLock();
    const onVis = () => {
      if (document.visibilityState === "visible") void requestLock();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      const lock = wakeLockRef.current;
      wakeLockRef.current = null;
      if (lock) void lock.release();
    };
  }, [perm]);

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
      });
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  const fmt = (n: number | null) => (n === null ? "—" : n.toFixed(1));
  const granted = perm === "granted";

  return (
    <main style={{ padding: 16, maxWidth: 480, boxSizing: "border-box" }}>
      <h1 style={{ fontSize: 20 }}>iphone-mock 伴侣</h1>
      {!roomId ? <p>缺少 room 参数，请从棚页扫码。</p> : null}

      {!secure ? (
        <p>
          当前页不是受信任的 HTTPS。请先用 iPhone 打开棚页上的 HTTP CA
          码（:5174），安装并<strong>完全信任</strong> <code>mkcert-rootCA.cer</code>
          ，然后重新扫 HTTPS 伴侣二维码。仅点证书警告里的「继续访问」不够，运动传感器不会授权。
        </p>
      ) : null}

      {perm === "idle" || perm === "denied" || perm === "unsupported" ? (
        <p>
          <button
            type="button"
            onClick={() => void enableMotion()}
            disabled={!roomId || enabling}
            style={{
              fontSize: 20,
              padding: "16px 18px",
              width: "100%",
              borderRadius: 12,
              border: "none",
              background: "#f2f2f7",
              color: "#111",
              fontWeight: 600,
            }}
          >
            {enabling ? "正在请求权限…" : "启用运动传感器"}
          </button>
        </p>
      ) : null}

      {perm === "denied" && secure ? (
        <p>权限被拒。请到「设置 → Safari → 运动与方向访问」打开，或重装描述文件后再试。系统不会再次弹窗。</p>
      ) : null}
      {perm === "denied" && !secure ? (
        <p>权限失败多半是证书未完全信任，而不是运动开关。装好 CA 后重新扫码。</p>
      ) : null}
      {perm === "unsupported" ? <p>此浏览器不支持 DeviceOrientationEvent。</p> : null}

      <p>studioConnected {String(studioConnected)}</p>
      <p>phoneConnected {String(phoneConnected)}</p>
      <p>{studioConnected ? "正在发送" : "棚未连接"}</p>
      <p>status {statusLabel(status)}</p>
      {status === "replaced" ? <p>被替换</p> : null}

      {granted && status !== "hello_ok" ? (
        <p>
          <button type="button" onClick={() => reconnectRef.current()}>
            重新连接
          </button>
        </p>
      ) : null}

      {granted ? (
        <>
          <p style={{ background: "#fff3cd", color: "#3b2f00", padding: 12, borderRadius: 10, fontSize: 14 }}>
            本页必须留在前台。一切走别的 App、回主屏或锁屏，iOS 会停掉运动传感器，3D
            机模就不再跟手。要演示微信等任意页面：用 Xcode 把 <code>ios/Companion</code>{" "}
            装到这台 iPhone，粘贴本页地址，连上后再切走。
          </p>
          {holdPortrait ? <p>请竖持手机。横屏时 orient 只显示在 HUD，不进入姿态。</p> : null}
          <canvas
            ref={canvasRef}
            width={POSE_GLYPH_CSS}
            height={POSE_GLYPH_CSS}
            style={{ width: POSE_GLYPH_CSS, height: POSE_GLYPH_CSS, display: "block", margin: "12px 0" }}
          />
          {aligned ? <p>已对齐</p> : null}
          <p>
            α {fmt(hud.alpha)}　β {fmt(hud.beta)}　γ {fmt(hud.gamma)}　orient {fmt(hud.orient)}　Hz{" "}
            {hud.poseHz.toFixed(0)}
          </p>
          <p>请按你想要的起始握持拿好，回到电脑点校准。</p>
        </>
      ) : null}
    </main>
  );
}
