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
  screenStatus,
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
  onRemoteScreen,
  onDemoCanvas,
  onRedTest,
  onToggleCapture,
  onAvDelayMs,
  onUvRect,
}: {
  cover: boolean;
  source: string;
  screenStatus: string;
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
  onRemoteScreen: () => void;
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
  const remoteLive = source === "native screen" && screenStatus === "LIVE";
  const sourceBadge = capturing || remoteLive ? "LIVE" : source === "demo canvas" ? "DEMO" : source === "native screen" ? "REMOTE" : "ASSET";

  return (
    <div className="screen-source-panel">
      <div className="screen-source-panel__header">
        <div>
          <div className="eyebrow">02 · SCREEN SOURCE</div>
          <div className="screen-source-panel__title">屏幕画面</div>
        </div>
        <span className={capturing || remoteLive ? "source-badge source-badge--live" : "source-badge"}>
          <span>{sourceBadge}</span>
          <small>{source === "native screen" && screenStatus ? screenStatus : source}</small>
        </span>
      </div>

      <section className="screen-source-panel__section">
        <div className="screen-source-panel__section-head">
          <span>LIVE DEVICE SCREEN</span>
          <span>01</span>
        </div>
        <p className="screen-source-panel__hint">原生 App 会把 iPhone 屏幕通过局域网直接送进 3D 屏幕，不需要 Safari、USB 或 QuickTime。</p>
        <ol className="screen-source-panel__steps">
          <li><span>01</span>原生 App 扫描左侧二维码并连接摄影棚</li>
          <li><span>02</span>在 App 内点击屏幕广播，选择 iphone-mock</li>
          <li><span>03</span>回到这里点击「连接原生屏幕」</li>
        </ol>
        <div className="screen-source-panel__row">
          <button
            className="button button--primary"
            type="button"
            onClick={onRemoteScreen}
          >
            连接原生屏幕
          </button>
          <button
            className="button button--secondary"
            type="button"
            aria-pressed={capturing}
            disabled={captureBusy}
            onClick={onToggleCapture}
          >
            {capturing ? "停止 USB 采集" : "USB 兼容采集"}
          </button>
        </div>
        {screenStatus && source === "native screen" ? <p className="screen-source-panel__ok">{screenStatus === "LIVE" ? "原生屏幕正在实时传输。" : screenStatus}</p> : null}
        <details className="screen-source-panel__subdetails">
          <summary>USB 兼容采集说明</summary>
          <p className="screen-source-panel__hint">没有使用原生 App 时，可用 USB 屏幕预览作为兼容方案。打开预览后，在 Chrome 选择「iphone-mock 屏幕」窗口。</p>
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
            {mirrorBusy ? "正在打开…" : "打开 USB 屏幕预览"}
          </button>
          {mirrorOpened && !capturing ? <p className="screen-source-panel__ok">预览已打开，请再点击「USB 兼容采集」。</p> : null}
          {mirrorError ? <p className="screen-source-panel__error">{mirrorError}</p> : null}
        </details>
      </section>

      {poseDead ? <p className="screen-source-panel__warn">姿态已停。请检查原生 App 是否仍在运行，或重新连接。</p> : null}

      <details className="screen-source-panel__subdetails">
        <summary>姿态通道说明</summary>
        <p className="screen-source-panel__hint">原生 App 会在后台继续发送姿态；Safari 伴侣仅作为兼容方式，离开前台后姿态可能暂停。</p>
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
