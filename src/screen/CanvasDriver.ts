import * as THREE from "three";
import { applyScreenTexture, writeContentAspect } from "../scene/ScreenMaterial";
import type { DemoUi } from "./demoUi";
import type { ScreenDriver } from "./types";

export class CanvasDriver implements ScreenDriver {
  private texture: THREE.CanvasTexture | null = null;
  private raf = 0;
  private readonly ui: DemoUi;

  constructor(ui: DemoUi) {
    this.ui = ui;
  }

  attach(mesh: THREE.Mesh): void {
    this.detach();
    const texture = this.texture ?? new THREE.CanvasTexture(this.ui.canvas);
    this.texture = texture;
    applyScreenTexture(mesh, texture);
    writeContentAspect(mesh, this.ui.canvas.width, this.ui.canvas.height);
    texture.needsUpdate = true;
    const loop = (now: number) => {
      this.ui.tick(now);
      texture.needsUpdate = true;
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  detach(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  dispose(): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
  }
}
