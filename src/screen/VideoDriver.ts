import * as THREE from "three";
import { applyScreenTexture, writeContentAspect } from "../scene/ScreenMaterial";
import type { ScreenDriver } from "./types";

export class VideoDriver implements ScreenDriver {
  private readonly url: string;
  private readonly video: HTMLVideoElement;
  private mesh: THREE.Mesh | null = null;
  private texture: THREE.VideoTexture | null = null;
  private generation = 0;
  private readonly onReady: () => void;

  constructor(file: File) {
    this.url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.src = this.url;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.preload = "auto";
    this.video = video;
    this.onReady = () => this.bindTexture();
  }

  attach(mesh: THREE.Mesh): void {
    this.detach();
    this.mesh = mesh;
    this.generation += 1;
    const generation = this.generation;
    this.video.addEventListener("loadeddata", this.onReady);
    if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      if (generation === this.generation) this.bindTexture();
    }
    void this.video.play();
  }

  detach(): void {
    this.generation += 1;
    this.video.removeEventListener("loadeddata", this.onReady);
    this.video.pause();
    this.mesh = null;
  }

  dispose(): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
    this.video.removeAttribute("src");
    this.video.load();
    URL.revokeObjectURL(this.url);
  }

  private bindTexture(): void {
    const mesh = this.mesh;
    if (!mesh) return;
    const texture = this.texture ?? new THREE.VideoTexture(this.video);
    this.texture = texture;
    applyScreenTexture(mesh, texture);
    writeContentAspect(mesh, this.video.videoWidth, this.video.videoHeight);
  }
}
