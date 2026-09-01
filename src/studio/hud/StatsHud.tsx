import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

const _drawingBuffer = new THREE.Vector2();

export function DrawingBufferProbe({ onSize }: { onSize: (width: number, height: number) => void }) {
  const gl = useThree((s) => s.gl);
  const last = useRef(0);
  const onSizeRef = useRef(onSize);
  onSizeRef.current = onSize;

  useFrame(() => {
    const now = performance.now();
    if (now - last.current < 250) return;
    last.current = now;
    gl.getDrawingBufferSize(_drawingBuffer);
    onSizeRef.current(_drawingBuffer.x, _drawingBuffer.y);
  });

  return null;
}

export function DrawingBufferHud({ width, height }: { width: number; height: number }) {
  const ok = width === 1920 && height === 1080;
  return (
    <div className={ok ? "drawing-buffer-hud" : "drawing-buffer-hud drawing-buffer-hud--warn"}>
      <span>RENDER TARGET</span>
      <strong>{width ? `${width} × ${height}` : "CHECKING…"}</strong>
      {!ok && width > 0 && <small>expected 1920 × 1080</small>}
    </div>
  );
}

export type StatsHudProps = {
  studioConnected: boolean;
  phoneConnected: boolean;
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  orient: number | null;
  poseHz: number;
  status: string;
  avDelayMs: number;
  liveCapture: boolean;
};

function fmt(n: number | null): string {
  return n === null ? "—" : n.toFixed(1);
}

export function StatsHud({
  studioConnected,
  phoneConnected,
  alpha,
  beta,
  gamma,
  orient,
  poseHz,
  status,
  avDelayMs,
  liveCapture,
}: StatsHudProps) {
  const hzWarn = phoneConnected && poseHz < 15;
  return (
    <aside className="stats-hud">
      <div className="stats-hud__header">
        <div>
          <div className="eyebrow">LIVE SIGNAL</div>
          <strong>{phoneConnected ? "PHONE LINKED" : "WAITING FOR PHONE"}</strong>
        </div>
        <span className={phoneConnected ? "status-dot status-dot--live" : "status-dot"} />
      </div>
      <div className="stats-hud__metrics">
        <div>
          <span>POSE RATE</span>
          <strong className={hzWarn ? "stats-hud__value stats-hud__value--warn" : "stats-hud__value"}>
            {phoneConnected ? `${poseHz.toFixed(0)} Hz` : "—"}
          </strong>
        </div>
        <div>
          <span>SCREEN</span>
          <strong>{liveCapture ? "LIVE" : "DEMO"}</strong>
        </div>
        <div>
          <span>LATENCY</span>
          <strong>{Math.round(avDelayMs)} ms</strong>
        </div>
      </div>
      <div className="stats-hud__telemetry">
        <span>α {fmt(alpha)}</span>
        <span>β {fmt(beta)}</span>
        <span>γ {fmt(gamma)}</span>
        <span>ORIENT {fmt(orient)}</span>
      </div>
      <div className="stats-hud__footer">
        <span className={studioConnected ? "status-dot status-dot--live" : "status-dot"} />
        <span>{status === "replaced" ? "连接被替换" : status === "hello_ok" ? "STUDIO ONLINE" : "CONNECTING…"}</span>
      </div>
    </aside>
  );
}
