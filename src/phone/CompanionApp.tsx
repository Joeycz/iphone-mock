import { useEffect, useRef, useState } from "react";
import { connectPhoneSocket, type PhoneConnection } from "../net/phoneSocket";
import { ThemeToggle } from "../theme/ThemeToggle";
import { useTheme } from "../theme/theme";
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
  const { theme, setTheme } = useTheme();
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
  const linked = status === "hello_ok" && studioConnected;
  const connectionLabel = status === "replaced" ? "被替换" : linked ? "已连接" : "等待摄影棚";

  return (
    <main className="companion-shell">
      <div className="companion-grid" aria-hidden="true" />
      <header className="companion-header">
        <div className="companion-brand">
          <span className="companion-brand__mark">IM</span>
          <span className="companion-brand__type">iphone-mock</span>
        </div>
        <div className="companion-header__actions">
          <span className="companion-header__label">MOTION COMPANION</span>
          <ThemeToggle theme={theme} onThemeChange={setTheme} />
        </div>
      </header>

      <section className="companion-intro">
        <div className="companion-kicker"><span>01</span> DEVICE LINK</div>
        <h1>让 iPhone<br /><em>成为姿态遥控器</em></h1>
        <p>连接摄影棚后，手机的方向会实时驱动 Mac 上的 3D 机模。</p>
        <div className="companion-session">
          <span>ROOM</span>
          <code>{roomId || "MISSING"}</code>
        </div>
      </section>

      {!roomId ? <p className="companion-alert companion-alert--warn">缺少 room 参数，请从棚页二维码重新打开。</p> : null}

      {!secure ? (
        <p className="companion-alert companion-alert--warn">
          当前页不是受信任的 HTTPS。请先用 iPhone 打开棚页上的 HTTP CA
          码（:5174），安装并<strong>完全信任</strong> <code>mkcert-rootCA.cer</code>
          ，然后重新扫 HTTPS 伴侣二维码。仅点证书警告里的「继续访问」不够，运动传感器不会授权。
        </p>
      ) : null}

      {perm === "idle" || perm === "denied" || perm === "unsupported" ? (
        <section className="companion-card companion-connect">
          <div className="companion-card__head">
            <div>
              <div className="companion-kicker"><span>02</span> PERMISSION</div>
              <h2>启用运动传感器</h2>
            </div>
            <span className="companion-card__badge">ONE TAP</span>
          </div>
          <p className="companion-card__copy">需要一次点击来获得方向访问权限。拿好手机的起始角度，授权后回到 Mac 点校准。</p>
          <button
            className="companion-button companion-button--primary"
            type="button"
            onClick={() => void enableMotion()}
            disabled={!roomId || enabling}
          >
            {enabling ? "正在请求权限…" : "启用运动传感器"}
          </button>
          <div className="companion-card__foot"><span className="status-dot" />权限只在本页使用，不会上传传感器原始数据</div>
        </section>
      ) : null}

      {perm === "denied" && secure ? <p className="companion-alert companion-alert--warn">权限被拒。请到「设置 → Safari → 运动与方向访问」打开，或重装描述文件后再试。系统不会再次弹窗。</p> : null}
      {perm === "denied" && !secure ? (
        <p className="companion-alert companion-alert--warn">权限失败多半是证书未完全信任，而不是运动开关。装好 CA 后重新扫码。</p>
      ) : null}
      {perm === "unsupported" ? <p className="companion-alert companion-alert--warn">此浏览器不支持 DeviceOrientationEvent。</p> : null}

      <section className="companion-card companion-signal" aria-live="polite">
        <div className="companion-card__head">
          <div>
            <div className="companion-kicker"><span>03</span> CONNECTION</div>
            <h2>{connectionLabel}</h2>
          </div>
          <span className={linked ? "status-dot status-dot--live" : "status-dot"} />
        </div>
        <div className="companion-signal__grid">
          <div><span>STUDIO</span><strong>{studioConnected ? "ONLINE" : "OFFLINE"}</strong></div>
          <div><span>THIS PHONE</span><strong>{phoneConnected ? "ONLINE" : "WAITING"}</strong></div>
          <div><span>STATUS</span><strong>{statusLabel(status).toUpperCase()}</strong></div>
        </div>
        <p className="companion-card__copy">{linked ? "姿态正在发送。保持本页在前台，或改用原生伴侣来演示任意 App。" : "等待摄影棚确认连接。请确认 Mac 页面仍在运行，并使用同一个二维码。"}</p>
        {status === "replaced" ? <p className="companion-alert companion-alert--warn">当前连接被另一个伴侣替换了。</p> : null}
        {granted && status !== "hello_ok" ? (
          <button className="companion-button companion-button--secondary" type="button" onClick={() => reconnectRef.current()}>
            重新连接
          </button>
        ) : null}
      </section>

      {granted ? (
        <section className="companion-card companion-live-card">
          <div className="companion-card__head">
            <div>
              <div className="companion-kicker"><span>04</span> LIVE TELEMETRY</div>
              <h2>姿态数据</h2>
            </div>
            <span className="companion-card__badge">{hud.poseHz.toFixed(0)} HZ</span>
          </div>
          <div className="companion-live-card__notice">
            本页必须留在前台。一切走别的 App、回主屏或锁屏，iOS 会停掉运动传感器，3D
            机模就不再跟手。要演示微信等任意页面：用 Xcode 把 <code>ios/Companion</code>{" "}
            装到这台 iPhone，粘贴本页地址，连上后再切走。
          </div>
          {holdPortrait ? <p className="companion-alert companion-alert--warn">请竖持手机。横屏时 orient 只显示在 HUD，不进入姿态。</p> : null}
          <canvas
            className="companion-pose-glyph"
            ref={canvasRef}
            width={POSE_GLYPH_CSS}
            height={POSE_GLYPH_CSS}
            aria-label="手机姿态示意"
          />
          {aligned ? <p className="companion-aligned"><span className="status-dot status-dot--live" />已对齐 · 可以开始录制</p> : null}
          <div className="companion-telemetry">
            <div><span>ALPHA</span><strong>{fmt(hud.alpha)}°</strong></div>
            <div><span>BETA</span><strong>{fmt(hud.beta)}°</strong></div>
            <div><span>GAMMA</span><strong>{fmt(hud.gamma)}°</strong></div>
            <div><span>ORIENT</span><strong>{fmt(hud.orient)}°</strong></div>
          </div>
          <p className="companion-card__foot"><span className="status-dot status-dot--live" />保持手机解锁并停留在此页，然后回到电脑点「校准」。</p>
        </section>
      ) : null}
    </main>
  );
}
