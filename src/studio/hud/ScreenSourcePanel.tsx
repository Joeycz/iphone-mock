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
  if (!res.ok || !body?.ok) return body?.error || `无法打开 iPhone 屏幕预览 (${res.status})`;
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
  phoneConnected,
  poseHz,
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
  phoneConnected: boolean;
  poseHz: number;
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
  const [mirrorOpened, setMirrorOpened] = useState(false);
  const poseDead = phoneConnected && poseHz < 5;

  return (
    <div className="screen-source-panel">
      <div className="screen-source-panel__title">真机任意页面</div>
      <div className="screen-source-panel__source">{source}</div>
      <ul className="screen-source-panel__check">
        <li className={capturing ? "is-ok" : "is-wait"}>
          画面 {capturing ? "已采集到 3D" : "未上屏"}
        </li>
        <li className={poseDead ? "is-warn" : phoneConnected ? "is-ok" : "is-wait"}>
          姿态 {phoneConnected ? `${Math.round(poseHz)} Hz` : "未连接"}
        </li>
      </ul>
      <div className="screen-source-panel__title">画面 · USB</div>
      <ol className="screen-source-panel__steps">
        <li>数据线连接 iPhone，点「信任」，解锁手机</li>
        <li>打开 iPhone 屏幕预览（USB 屏幕，不是摄像头）</li>
        <li>窗口里应是桌面/App。若是你的脸：那是连续互通相机，关掉「设置 → 通用 → 隔空播放与连续互通 → 连续互通相机」后拔掉再插</li>
        <li>点「采集到 3D 屏幕」，Chrome 里选「iphone-mock 屏幕」窗口（不要整屏、不要 FaceTime）</li>
      </ol>
      <div className="screen-source-panel__row">
        <button
          type="button"
          disabled={mirrorBusy}
          onClick={() => {
            setMirrorBusy(true);
            setMirrorError(null);
            setMirrorOpened(false);
            void openIphoneMirror()
              .then((err) => {
                setMirrorError(err);
                setMirrorOpened(!err);
              })
              .finally(() => setMirrorBusy(false));
          }}
        >
          {mirrorBusy ? "正在打开…" : "打开 iPhone 屏幕预览"}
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
      {mirrorOpened && !capturing ? (
        <p className="screen-source-panel__ok">
          预览已打开。窗口必须是手机界面，不是脸。再点「采集到 3D 屏幕」选这个窗口——打开预览不会自动上屏。
        </p>
      ) : null}
      {!capturing && !mirrorOpened ? (
        <p className="screen-source-panel__hint">打开预览不会自动上屏，还要点「采集到 3D 屏幕」。</p>
      ) : null}
      <p className="screen-source-panel__hint">
        QuickTime 下拉里的「iPhone」经常是前置摄像头。选窗口后延迟默认 {DEFAULT_AV_DELAY_MS}ms。
      </p>
      {mirrorError ? <p className="screen-source-panel__error">{mirrorError}</p> : null}
      <div className="screen-source-panel__title">姿态</div>
      <p className="screen-source-panel__hint">
        Safari 伴侣必须留在前台，一切走别的 App 传感器就会停。要演示任意 App，用 Xcode 安装{" "}
        <code>ios/Companion</code>，粘贴伴侣 URL，连上后再切走。
      </p>
      {poseDead ? (
        <p className="screen-source-panel__warn">
          姿态已停。回到 Safari 伴侣页，或改用原生伴侣后台传姿态。
        </p>
      ) : null}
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
