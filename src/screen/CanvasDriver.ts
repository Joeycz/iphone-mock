import * as THREE from "three";
import { applyScreenTexture, writeContentAspect, type ScreenTarget } from "../scene/ScreenMaterial";
import type { DemoUi } from "./demoUi";
import type { ScreenDriver } from "./types";

const SOURCE_INTERVAL_MS = 1000 / 30;

export class CanvasDriver implements ScreenDriver {
  private texture: THREE.CanvasTexture | null = null;
  private attached = false;
  private lastUpload = Number.NEGATIVE_INFINITY;
  private readonly ui: DemoUi;

  constructor(ui: DemoUi) {
    this.ui = ui;
  }

  attach(target: ScreenTarget): void {
    this.attached = true;
    const texture = this.texture ?? new THREE.CanvasTexture(this.ui.canvas);
    this.texture = texture;
    this.ui.tick(performance.now());
    applyScreenTexture(target, texture);
    writeContentAspect(target, this.ui.canvas.width, this.ui.canvas.height);
    texture.needsUpdate = true;
    this.lastUpload = performance.now();
  }

  tick(nowMs: number): void {
    if (!this.attached || !this.texture) return;
    if (nowMs - this.lastUpload < SOURCE_INTERVAL_MS) return;
    this.lastUpload = nowMs;
    this.ui.tick(nowMs);
    this.texture.needsUpdate = true;
  }

  detach(): void {
    this.attached = false;
  }

  dispose(): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
  }
}
