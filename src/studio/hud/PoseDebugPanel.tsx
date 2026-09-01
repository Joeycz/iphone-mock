import { useEffect, useState } from "react";
import { DEFAULT_SMOOTHER } from "../../pose/smoother";
import {
  LAMBDA_PRESETS,
  calibrateToCurrent,
  clearCalib,
  drivingSliders,
  noteSliderSample,
  worldQuat,
  type PhonePoseStore,
} from "../../scene/phonePoseStore";

function fmt(n: number, digits = 1): string {
  return n.toFixed(digits);
}

export function PoseDebugPanel({
  store,
  onCalibrate,
}: {
  store: PhonePoseStore;
  onCalibrate?: () => void;
}) {
  const [, setRev] = useState(0);
  const bump = () => setRev((n) => n + 1);

  useEffect(() => {
    const id = window.setInterval(() => bump(), 250);
    return () => window.clearInterval(id);
  }, []);

  const snapSource = () => {
    store.sliderGapMs = DEFAULT_SMOOTHER.snapGapMs + 1;
    store.receiveGapMs = DEFAULT_SMOOTHER.snapGapMs + 1;
  };

  const setSlider = (axis: "alpha" | "beta" | "gamma", value: number) => {
    if (axis === "alpha") store.sliderAlpha = value;
    else if (axis === "beta") store.sliderBeta = value;
    else store.sliderGamma = value;
    const takingOver = !store.useSliders && store.hasLive;
    if (takingOver) store.useSliders = true;
    noteSliderSample(store);
    // After first takeover lastSliderAt was 0, so noteSliderSample would write gap=0
    // and wipe the snap. Stamp lastSliderAt first, then force snapGap for one frame.
    if (takingOver) snapSource();
    bump();
  };

  const calibrate = () => {
    calibrateToCurrent(store);
    onCalibrate?.();
    bump();
  };

  const q = store.qDisplay;
  const calibOn = store.calib !== null;
  const sliderDrive = drivingSliders(store);

  return (
    <aside className="pose-debug">
      <div className="pose-debug__header">
        <div>
          <div className="eyebrow">03 · POSE CONTROL</div>
          <div className="pose-debug__title">姿态校准</div>
        </div>
        <span className={store.hasLive ? "status-dot status-dot--live" : "status-dot"} />
      </div>
      <div className="pose-debug__state">
        <span className={store.hasLive ? "status-dot status-dot--live" : "status-dot"} />
        <span>{calibOn ? "已校准 · 实时姿态" : "未校准 · 等待起始姿态"}</span>
        <span className="pose-debug__state-mode">{store.mode}</span>
      </div>
      <div className="pose-debug__actions">
        <button className="button button--primary" type="button" onClick={calibrate}>
          校准
        </button>
        <button className="button button--secondary" type="button" onClick={calibrate}>
          重置姿态
        </button>
      </div>
      <p className="pose-debug__hint">拿好手机到起始角度，再点校准。校准只影响相对姿态，不会移动镜头。</p>
      <details className="pose-debug__advanced">
        <summary>高级姿态参数 {sliderDrive ? "· 滑条预览中" : ""}</summary>
        <label className="pose-debug__row pose-debug__toggle">
          <input
            type="checkbox"
            checked={store.useSliders || !store.hasLive}
            disabled={!store.hasLive}
            onChange={(e) => {
              store.useSliders = e.target.checked;
              snapSource();
              bump();
            }}
          />
          滑条驱动{store.hasLive ? "" : "（无真机）"}
        </label>
        <label className="pose-debug__row">
          <span>α {fmt(store.sliderAlpha)}</span>
          <input type="range" min={0} max={360} step={0.1} value={store.sliderAlpha} onChange={(e) => setSlider("alpha", Number(e.target.value))} />
        </label>
        <label className="pose-debug__row">
          <span>β {fmt(store.sliderBeta)}</span>
          <input type="range" min={-180} max={180} step={0.1} value={store.sliderBeta} onChange={(e) => setSlider("beta", Number(e.target.value))} />
        </label>
        <label className="pose-debug__row">
          <span>γ {fmt(store.sliderGamma)}</span>
          <input type="range" min={-90} max={90} step={0.1} value={store.sliderGamma} onChange={(e) => setSlider("gamma", Number(e.target.value))} />
        </label>
        <label className="pose-debug__row pose-debug__toggle">
          <input
            type="checkbox"
            checked={store.invertGamma}
            onChange={(e) => {
              store.invertGamma = e.target.checked;
              bump();
            }}
          />
          invertGamma
        </label>
        <div className="pose-debug__row pose-debug__btns">
          <span>RELATIVE</span>
          <button type="button" aria-pressed={store.mode === "world"} onClick={() => { store.mode = "world"; bump(); }}>
            world
          </button>
          <button type="button" aria-pressed={store.mode === "body"} onClick={() => { store.mode = "body"; bump(); }}>
            body
          </button>
        </div>
        <div className="pose-debug__row pose-debug__btns">
          <span>SMOOTH</span>
          {LAMBDA_PRESETS.map((lam) => (
            <button
              key={lam}
              type="button"
              aria-pressed={store.lambda === lam}
              onClick={() => {
                store.lambda = lam;
                bump();
              }}
            >
              {lam === 32 ? "跟手" : lam === 18 ? "默认" : "丝滑"}
            </button>
          ))}
        </div>
        <label className="pose-debug__row pose-debug__toggle">
          <input
            type="checkbox"
            checked={store.showGizmo}
            onChange={(e) => {
              store.showGizmo = e.target.checked;
              bump();
            }}
          />
          显示轴向辅助线
        </label>
        <div className="pose-debug__readout">
          <span>Q</span> {fmt(q.x, 4)} {fmt(q.y, 4)} {fmt(q.z, 4)} {fmt(q.w, 4)}
        </div>
        <div className="pose-debug__readout">
          <span>WORLD</span> {(() => {
            const w = worldQuat(store);
            return `${fmt(w.x, 3)} ${fmt(w.y, 3)} ${fmt(w.z, 3)} ${fmt(w.w, 3)}`;
          })()}
        </div>
        <button className="button-link pose-debug__clear" type="button" onClick={() => { clearCalib(store); bump(); }}>
          清除校准并返回绝对姿态
        </button>
      </details>
    </aside>
  );
}
