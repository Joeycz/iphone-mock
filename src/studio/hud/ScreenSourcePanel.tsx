import { useRef } from "react";
import { DEFAULT_AV_DELAY_MS, MAX_AV_DELAY_MS, MIN_AV_DELAY_MS } from "../../pose/delayBuffer";
import type { UvRect } from "../../scene/ScreenMaterial";

const UV_LABELS = ["u0", "v0", "u1", "v1"] as const;

export function ScreenSourcePanel({
  cover,
  source,
  capturing,
  captureBusy,
  captureError,
  avDelayMs,
  uvRect,
  onCoverChange,
  onImageFile,
  onVideoFile,
  onDemoCanvas,
  onRedTest,
  onToggleCapture,
  onAvDelayMs,
  onUvRect,
}: {
  cover: boolean;
  source: string;
  capturing: boolean;
  captureBusy: boolean;
  captureError: string | null;
  avDelayMs: number;
  uvRect: UvRect;
  onCoverChange: (cover: boolean) => void;
  onImageFile: (file: File) => void;
  onVideoFile: (file: File) => void;
  onDemoCanvas: () => void;
  onRedTest: () => void;
  onToggleCapture: () => void;
  onAvDelayMs: (ms: number) => void;
  onUvRect: (rect: UvRect) => void;
}) {
  const imageRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);

  return (
    <div className="screen-source-panel">
      <div className="screen-source-panel__title">Screen</div>
      <div className="screen-source-panel__source">{source}</div>
      <input
        ref={imageRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onImageFile(file);
        }}
      />
      <input
        ref={videoRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onVideoFile(file);
        }}
      />
      <div className="screen-source-panel__row">
        <button type="button" onClick={() => imageRef.current?.click()}>
          Image
        </button>
        <button type="button" onClick={() => videoRef.current?.click()}>
          Video
        </button>
      </div>
      <div className="screen-source-panel__row">
        <button type="button" onClick={onDemoCanvas}>
          Demo canvas
        </button>
        <button type="button" onClick={onRedTest}>
          Red test
        </button>
      </div>
      <div className="screen-source-panel__row">
        <button
          type="button"
          aria-pressed={capturing}
          disabled={captureBusy}
          onClick={onToggleCapture}
        >
          {capturing ? "Stop capture" : "Start capture"}
        </button>
      </div>
      <p className="screen-source-panel__hint">选 QuickTime / scrcpy 窗口。预览 delay=0。</p>
      {captureError ? <p className="screen-source-panel__error">{captureError}</p> : null}
      <label className="screen-source-panel__row">
        delay {Math.round(avDelayMs)}ms
        <input
          type="range"
          min={MIN_AV_DELAY_MS}
          max={MAX_AV_DELAY_MS}
          step={1}
          value={avDelayMs}
          onChange={(e) => onAvDelayMs(Number(e.target.value))}
        />
      </label>
      <p className="screen-source-panel__hint">默认 {DEFAULT_AV_DELAY_MS}ms · 采集中才套用</p>
      <p className="screen-source-panel__hint">uvRect 裁窗口；v=0 为纹理底（Island 在 v=1）</p>
      {UV_LABELS.map((label, i) => (
        <label key={label} className="screen-source-panel__row">
          {label} {uvRect[i]!.toFixed(3)}
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={uvRect[i]}
            onChange={(e) => {
              const next: UvRect = [...uvRect];
              next[i] = Number(e.target.value);
              onUvRect(next);
            }}
          />
        </label>
      ))}
      <div className="screen-source-panel__row">
        <button type="button" aria-pressed={cover} onClick={() => onCoverChange(true)}>
          Cover
        </button>
        <button type="button" aria-pressed={!cover} onClick={() => onCoverChange(false)}>
          Contain
        </button>
      </div>
    </div>
  );
}
