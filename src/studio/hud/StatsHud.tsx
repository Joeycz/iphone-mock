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

export function StatsHud({ width, height }: { width: number; height: number }) {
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
