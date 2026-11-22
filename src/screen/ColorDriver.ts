import * as THREE from "three";
import { applyScreenTexture, writeContentAspect, type ScreenTarget } from "../scene/ScreenMaterial";
import { PHONE_17_PRO_MAX } from "../scene/phoneSpecs";
import type { ScreenDriver } from "./types";

/** Solid fill matching the 17 Pro Max screen aspect so cover/contain both fill the active area. */
export class ColorDriver implements ScreenDriver {
  private texture: THREE.CanvasTexture | null = null;
  private readonly canvas: HTMLCanvasElement;

  constructor(color = "#ff0000") {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(PHONE_17_PRO_MAX.screenW * 10_000);
    canvas.height = Math.round(PHONE_17_PRO_MAX.screenH * 10_000);
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2d context unavailable");
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.canvas = canvas;
  }

  attach(target: ScreenTarget): void {
    const texture = this.texture ?? new THREE.CanvasTexture(this.canvas);
    this.texture = texture;
    applyScreenTexture(target, texture);
    writeContentAspect(target, this.canvas.width, this.canvas.height);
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
