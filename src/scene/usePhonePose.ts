import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Object3D } from "three";
import { applyCalib } from "../pose/calibrate";
import { stepSlerp } from "../pose/smoother";
import { drivingSliders, smootherCfg, worldQuat, type PhonePoseStore } from "./phonePoseStore";

export type { PhonePoseFlags, PhonePoseStore } from "./phonePoseStore";
export {
  LAMBDA_PRESETS,
  calibrateToCurrent,
  clearCalib,
  createPhonePoseStore,
  drivingSliders,
  ingestPose,
  noteSliderSample,
  smootherCfg,
  worldQuat,
} from "./phonePoseStore";

export function usePhonePose(target: Object3D, store: PhonePoseStore): void {
  const frame = useRef(0);
  useFrame((_, dtSec) => {
    const qTarget = applyCalib(worldQuat(store), store.calib, store.mode);
    // Read the last receive interval; do not recompute age here or a jump's gap is wiped.
    const gapMs = drivingSliders(store) ? store.sliderGapMs : store.receiveGapMs;
    const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    store.qDisplay = stepSlerp(store.qDisplay, qTarget, dt, gapMs, smootherCfg(store));
    target.quaternion.set(store.qDisplay.x, store.qDisplay.y, store.qDisplay.z, store.qDisplay.w);
    const axes = target.getObjectByName("DebugAxes");
    if (axes) axes.visible = store.showGizmo;
    if (store.debugLog) {
      frame.current += 1;
      if (frame.current % 30 === 0) {
        const slider = drivingSliders(store);
        console.debug(
          "[pose]",
          slider ? "slider" : "live",
          slider ? store.sliderAlpha : store.liveAlpha,
          slider ? store.sliderBeta : store.liveBeta,
          slider ? store.sliderGamma : store.liveGamma,
        );
      }
    }
  });
}
