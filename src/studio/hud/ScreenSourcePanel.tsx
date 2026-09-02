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
  onDefaultWallpaper,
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
  onDefaultWallpaper: () => void;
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
  const sourceBadge = capturing ? "LIVE" : source === "demo canvas" ? "DEMO" : "ASSET";

  return (
    <div className="screen-source-panel">
      <div className="screen-source-panel__header">
        <div>
          <div className="eyebrow">02 · SCREEN SOURCE</div>
          <div className="screen-source-panel__title">屏幕画面</div>
        </div>
        <span className={capturing ? "source-badge source-badge--live" : "source-badge"}>
          <span>{sourceBadge}</span>
          <small>{source}</small>
        </span>
      </div>

      <section className="screen-source-panel__section">
        <div className="screen-source-panel__section-head">
          <span>LIVE DEVICE SCREEN</span>
          <span>01</span>
        </div>
        <p className="screen-source-panel__hint">USB 预览把 iPhone 上正在看的页面送进 3D 屏幕。</p>
        <ol className="screen-source-panel__steps">
          <li><span>01</span>连接数据线，点「信任」并解锁 iPhone</li>
          <li><span>02</span>打开屏幕预览，确认窗口里是手机界面</li>
          <li><span>03</span>采集窗口，不要选整屏或 FaceTime</li>
        </ol>
        <div className="screen-source-panel__row">
          <button
            className="button button--secondary"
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
          <button
            className="button button--primary"
            type="button"
            aria-pressed={capturing}
            disabled={captureBusy}
            onClick={onToggleCapture}
          >
            {capturing ? "停止采集" : "采集到 3D 屏幕"}
          </button>
        </div>
        {mirrorOpened && !capturing ? (
          <p className="screen-source-panel__ok">预览已打开。确认窗口里不是你的脸，再点击「采集到 3D」。</p>
        ) : null}
        {!capturing && !mirrorOpened ? (
          <p className="screen-source-panel__hint">打开预览不会自动上屏，还需要选择窗口。</p>
        ) : null}
        <p className="screen-source-panel__hint">QuickTime 里的「iPhone」可能是摄像头；若是你的脸，那是连续互通相机，不是屏幕。窗口标题应为「iphone-mock 屏幕」。</p>
        {mirrorError ? <p className="screen-source-panel__error">{mirrorError}</p> : null}
      </section>

      {poseDead ? <p className="screen-source-panel__warn">姿态已停。回到 Safari 伴侣页，或改用原生伴侣。</p> : null}

      <details className="screen-source-panel__subdetails">
        <summary>姿态通道说明</summary>
        <p className="screen-source-panel__hint">Safari 伴侣需要保持前台；要演示任意 App，请使用 <code>ios/Companion</code>。</p>
      </details>

      <details className="screen-source-panel__subdetails">
        <summary>图片、视频与测试源</summary>
        {captureError ? <p className="screen-source-panel__error">{captureError}</p> : null}
        <input ref={imageRef} type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onImageFile(file); }} />
        <input ref={videoRef} type="file" accept="video/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onVideoFile(file); }} />
        <div className="screen-source-panel__row">
          <button className="button button--secondary" type="button" onClick={onDefaultWallpaper}>Wallpaper</button>
          <button className="button button--secondary" type="button" onClick={() => imageRef.current?.click()}>Image</button>
          <button className="button button--secondary" type="button" onClick={() => videoRef.current?.click()}>Video</button>
          <button className="button button--secondary" type="button" onClick={onDemoCanvas}>Demo</button>
        </div>
        <button className="button-link screen-source-panel__test" type="button" onClick={onRedTest}>显示红色测试图</button>
      </details>

      <details className="screen-source-panel__advanced">
        <summary>画面对齐与裁切</summary>
        <label className="screen-source-panel__range">
          <span>延迟 <strong>{Math.round(avDelayMs)}ms</strong></span>
          <input type="range" min={MIN_AV_DELAY_MS} max={MAX_AV_DELAY_MS} step={1} value={avDelayMs} onChange={(e) => onAvDelayMs(Number(e.target.value))} />
        </label>
        <p className="screen-source-panel__hint">默认 {DEFAULT_AV_DELAY_MS}ms · 采集中才套用</p>
        <p className="screen-source-panel__hint">uvRect 裁窗口；v=0 为纹理底（Island 在 v=1）</p>
        {UV_LABELS.map((label, i) => (
          <label key={label} className="screen-source-panel__range">
            <span>{label} <strong>{uvRect[i]!.toFixed(3)}</strong></span>
            <input type="range" min={0} max={1} step={0.001} value={uvRect[i]} onChange={(e) => { const next: UvRect = [...uvRect]; next[i] = Number(e.target.value); onUvRect(next); }} />
          </label>
        ))}
        <div className="screen-source-panel__row">
          <button className="button button--secondary" type="button" aria-pressed={cover} onClick={() => onCoverChange(true)}>Cover</button>
          <button className="button button--secondary" type="button" aria-pressed={!cover} onClick={() => onCoverChange(false)}>Contain</button>
        </div>
      </details>
    </div>
  );
}
