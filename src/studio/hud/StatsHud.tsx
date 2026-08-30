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
    <div
      className={ok ? "stats-hud" : "stats-hud stats-hud--warn"}
      style={{ pointerEvents: "none" }}
    >
      drawingBuffer {width}×{height}
      {!ok && <div>expected 1920×1080</div>}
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
    <aside
      style={{
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 13,
        lineHeight: 1.45,
        marginTop: 16,
        padding: 12,
        background: "#111",
        color: "#eee",
        maxWidth: 420,
      }}
    >
      <div>status {status === "replaced" ? "被替换" : status}</div>
      <div>studioConnected {String(studioConnected)}</div>
      <div>phoneConnected {String(phoneConnected)}</div>
      <div>
        α {fmt(alpha)}　β {fmt(beta)}　γ {fmt(gamma)}　orient {fmt(orient)}
      </div>
      <div style={{ color: hzWarn ? "#e6b422" : undefined }}>poseHz {poseHz.toFixed(0)}</div>
      <div>
        avDelayMs {Math.round(avDelayMs)} · liveCapture {String(liveCapture)}
      </div>
    </aside>
  );
}
