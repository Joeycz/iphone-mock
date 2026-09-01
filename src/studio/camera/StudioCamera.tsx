import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type ComponentRef } from "react";
import * as THREE from "three";
import { CAMERA_PRESET_MS, getCameraPreset, type CameraPresetName } from "./presets";

type Controls = ComponentRef<typeof OrbitControls>;

const _from = new THREE.Spherical();
const _to = new THREE.Spherical();

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

function lerpTheta(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

export function StudioCamera({ preset, framingScale = 1 }: { preset: CameraPresetName; framingScale?: number }) {
  const controlsRef = useRef<Controls>(null);
  const camera = useThree((s) => s.camera);
  const spherical = useRef(new THREE.Spherical());
  const tween = useRef<{ t0: number; fov0: number; fov1: number } | null>(null);
  const booted = useRef(false);

  useEffect(() => {
    const dest = getCameraPreset(preset);
    const cam = camera as THREE.PerspectiveCamera;
    _to.set(dest.radius * framingScale, dest.phi, dest.theta);

    const alreadyThere =
      booted.current &&
      Math.abs(spherical.current.radius - _to.radius) < 1e-6 &&
      Math.abs(spherical.current.phi - _to.phi) < 1e-6 &&
      Math.abs(spherical.current.theta - _to.theta) < 1e-6 &&
      Math.abs(cam.fov - dest.fov) < 1e-6;

    if (!booted.current || alreadyThere) {
      booted.current = true;
      spherical.current.copy(_to);
      cam.position.setFromSpherical(spherical.current);
      cam.lookAt(0, 0, 0);
      cam.fov = dest.fov;
      cam.aspect = 16 / 9;
      cam.updateProjectionMatrix();
      const controls = controlsRef.current;
      if (controls) {
        controls.target.set(0, 0, 0);
        controls.update();
      }
      tween.current = null;
      return;
    }

    _from.copy(spherical.current);
    tween.current = { t0: performance.now(), fov0: cam.fov, fov1: dest.fov };
    const controls = controlsRef.current;
    if (controls) {
      const df = controls.dampingFactor;
      controls.enabled = false;
      controls.dampingFactor = 1;
      controls.update();
      controls.dampingFactor = df;
      cam.position.setFromSpherical(spherical.current);
      cam.lookAt(0, 0, 0);
    }
  }, [preset, framingScale, camera]);

  useFrame(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const controls = controlsRef.current;
    const tw = tween.current;

    if (tw) {
      if (controls) controls.enabled = false;
      const u = Math.min(1, (performance.now() - tw.t0) / CAMERA_PRESET_MS);
      const e = easeOutCubic(u);
      const s = spherical.current;
      s.radius = THREE.MathUtils.lerp(_from.radius, _to.radius, e);
      s.phi = THREE.MathUtils.lerp(_from.phi, _to.phi, e);
      s.theta = lerpTheta(_from.theta, _to.theta, e);
      cam.position.setFromSpherical(s);
      cam.lookAt(0, 0, 0);
      cam.fov = THREE.MathUtils.lerp(tw.fov0, tw.fov1, e);
      cam.aspect = 16 / 9;
      cam.updateProjectionMatrix();
      controls?.target.set(0, 0, 0);
      controls?.update();
      cam.position.setFromSpherical(s);
      cam.lookAt(0, 0, 0);
      if (u >= 1) {
        tween.current = null;
        if (controls) controls.enabled = true;
      }
      return;
    }

    spherical.current.setFromVector3(cam.position);
    if (controls) controls.target.set(0, 0, 0);
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      enablePan={false}
      target={[0, 0, 0]}
      minDistance={0.14}
      maxDistance={2.4}
    />
  );
}
