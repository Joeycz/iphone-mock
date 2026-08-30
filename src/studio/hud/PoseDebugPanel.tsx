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
      <div className="pose-debug__title">PoseDebug</div>
      <div>
        calib {calibOn ? "on · Live" : "off · LiveUncalibrated"} · {store.mode}
        {sliderDrive ? " · sliders" : " · live"}
      </div>
      <label className="pose-debug__row">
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
        α {fmt(store.sliderAlpha)}
        <input
          type="range"
          min={0}
          max={360}
          step={0.1}
          value={store.sliderAlpha}
          onChange={(e) => setSlider("alpha", Number(e.target.value))}
        />
      </label>
      <label className="pose-debug__row">
        β {fmt(store.sliderBeta)}
        <input
          type="range"
          min={-180}
          max={180}
          step={0.1}
          value={store.sliderBeta}
          onChange={(e) => setSlider("beta", Number(e.target.value))}
        />
      </label>
      <label className="pose-debug__row">
        γ {fmt(store.sliderGamma)}
        <input
          type="range"
          min={-90}
          max={90}
          step={0.1}
          value={store.sliderGamma}
          onChange={(e) => setSlider("gamma", Number(e.target.value))}
        />
      </label>
      <label className="pose-debug__row">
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
        <button type="button" onClick={calibrate}>
          校准
        </button>
        <button type="button" onClick={calibrate}>
          重置姿态
        </button>
        <button
          type="button"
          onClick={() => {
            clearCalib(store);
            bump();
          }}
        >
          清除校准
        </button>
      </div>
      <div className="pose-debug__row">
        relative
        <button
          type="button"
          aria-pressed={store.mode === "world"}
          onClick={() => {
            store.mode = "world";
            bump();
          }}
        >
          world
        </button>
        <button
          type="button"
          aria-pressed={store.mode === "body"}
          onClick={() => {
            store.mode = "body";
            bump();
          }}
        >
          body
        </button>
      </div>
      <div className="pose-debug__row">
        λ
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
            {lam === 32 ? "跟手 32" : lam === 18 ? "默认 18" : "丝滑 10"}
          </button>
        ))}
      </div>
      <label className="pose-debug__row">
        <input
          type="checkbox"
          checked={store.showGizmo}
          onChange={(e) => {
            store.showGizmo = e.target.checked;
            bump();
          }}
        />
        axes gizmo
      </label>
      <div>
        q {fmt(q.x, 4)} {fmt(q.y, 4)} {fmt(q.z, 4)} {fmt(q.w, 4)}
      </div>
      <div>
        world {(() => {
          const w = worldQuat(store);
          return `${fmt(w.x, 3)} ${fmt(w.y, 3)} ${fmt(w.z, 3)} ${fmt(w.w, 3)}`;
        })()}
      </div>
      <p className="pose-debug__hint">
        滑条 calib=off + (0,90,0) → 英雄姿。真机竖持不是英雄姿，必须点校准。
      </p>
    </aside>
  );
}
