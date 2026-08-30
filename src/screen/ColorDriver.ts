import * as THREE from "three";
import { applyScreenTexture, writeContentAspect } from "../scene/ScreenMaterial";
import type { ScreenDriver } from "./types";

/** Solid fill matching the 61-size screen aspect so cover/contain both fill the active area. */
export class ColorDriver implements ScreenDriver {
  private texture: THREE.CanvasTexture | null = null;
  private readonly canvas: HTMLCanvasElement;

  constructor(color = "#ff0000") {
    const canvas = document.createElement("canvas");
    canvas.width = 623;
    canvas.height = 1349;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2d context unavailable");
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.canvas = canvas;
  }

  attach(mesh: THREE.Mesh): void {
    const texture = this.texture ?? new THREE.CanvasTexture(this.canvas);
    this.texture = texture;
    applyScreenTexture(mesh, texture);
    writeContentAspect(mesh, this.canvas.width, this.canvas.height);
    texture.needsUpdate = true;
  }

  detach(): void {
    /* color fill is static */
  }

  dispose(): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
  }
}
