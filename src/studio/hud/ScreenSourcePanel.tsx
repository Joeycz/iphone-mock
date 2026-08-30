import { useRef, useState } from "react";
import { DEFAULT_AV_DELAY_MS, MAX_AV_DELAY_MS, MIN_AV_DELAY_MS } from "../../pose/delayBuffer";
import type { UvRect } from "../../scene/ScreenMaterial";

const UV_LABELS = ["u0", "v0", "u1", "v1"] as const;

async function openIphoneMirror(): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch("/__iphone-mock/open-iphone-mirror", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
  } catch (err) {
    return err instanceof Error ? err.message : "无法连接棚服务";
  }
  const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  if (!res.ok || !body?.ok) return body?.error || `无法打开 QuickTime (${res.status})`;
  return null;
}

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
  const [mirrorBusy, setMirrorBusy] = useState(false);
  const [mirrorError, setMirrorError] = useState<string | null>(null);

  return (
    <div className="screen-source-panel">
      <div className="screen-source-panel__title">真机任意页面</div>
      <div className="screen-source-panel__source">{source}</div>
      <ol className="screen-source-panel__steps">
        <li>数据线连接 iPhone，点「信任」</li>
        <li>打开 QuickTime 镜像，点红色按钮旁下拉，选 iPhone（不要选 FaceTime）</li>
        <li>解锁手机，打开任意 App 或网页</li>
        <li>采集到 3D 屏幕，Chrome 里选 QuickTime 窗口（不要整屏）</li>
        <li>伴侣页开着传姿态，点校准</li>
      </ol>
      <div className="screen-source-panel__row">
        <button
          type="button"
          disabled={mirrorBusy}
          onClick={() => {
            setMirrorBusy(true);
            setMirrorError(null);
            void openIphoneMirror()
              .then((err) => setMirrorError(err))
              .finally(() => setMirrorBusy(false));
          }}
        >
          {mirrorBusy ? "正在打开…" : "打开 QuickTime 镜像"}
        </button>
      </div>
      <div className="screen-source-panel__row">
        <button
          type="button"
          aria-pressed={capturing}
          disabled={captureBusy}
          onClick={onToggleCapture}
        >
          {capturing ? "停止采集" : "采集到 3D 屏幕"}
        </button>
      </div>
      <p className="screen-source-panel__hint">
        伴侣页采不到整机屏幕，任意页面必须走 USB + QuickTime。选窗口后延迟默认 {DEFAULT_AV_DELAY_MS}ms。
      </p>
      {mirrorError ? <p className="screen-source-panel__error">{mirrorError}</p> : null}
      <div className="screen-source-panel__title">贴图</div>
      {captureError ? <p className="screen-source-panel__error">{captureError}</p> : null}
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
