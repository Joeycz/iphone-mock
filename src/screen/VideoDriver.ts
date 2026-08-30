import * as THREE from "three";
import { applyScreenTexture, bindScreenPlaceholder, writeContentAspect } from "../scene/ScreenMaterial";
import type { ScreenDriver } from "./types";

export class VideoDriver implements ScreenDriver {
  private readonly url: string;
  private readonly video: HTMLVideoElement;
  private mesh: THREE.Mesh | null = null;
  private texture: THREE.Texture | null = null;
  private videoTexture: THREE.VideoTexture | null = null;
  private readonly onReady: () => void;
  private readonly onError: () => void;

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
    this.onReady = () => this.bindVideoTexture();
    this.onError = () => this.ensureBound();
  }

  attach(mesh: THREE.Mesh): void {
    this.detach();
    this.mesh = mesh;
    this.video.addEventListener("loadeddata", this.onReady);
    this.video.addEventListener("error", this.onError);
    if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) this.bindVideoTexture();
    else this.bindPlaceholder();
    void this.video.play().catch(() => this.ensureBound());
  }

  detach(): void {
    this.video.removeEventListener("loadeddata", this.onReady);
    this.video.removeEventListener("error", this.onError);
    this.video.pause();
    this.mesh = null;
  }

  dispose(): void {
    this.detach();
    if (this.videoTexture && this.videoTexture !== this.texture) this.videoTexture.dispose();
    this.texture?.dispose();
    this.texture = null;
    this.videoTexture = null;
    this.video.removeAttribute("src");
    this.video.load();
    URL.revokeObjectURL(this.url);
  }

  private ensureBound(): void {
    const mesh = this.mesh;
    if (!mesh) return;
    const mat = mesh.material as THREE.ShaderMaterial;
    if (mat.uniforms.uMap.value === this.texture && this.texture) return;
    this.bindPlaceholder();
  }

  private bindPlaceholder(): void {
    const mesh = this.mesh;
    if (!mesh) return;
    const prev = this.texture;
    this.texture = bindScreenPlaceholder(mesh);
    if (prev && prev !== this.texture && prev !== this.videoTexture) prev.dispose();
  }

  private bindVideoTexture(): void {
    const mesh = this.mesh;
    if (!mesh) return;
    const texture = this.videoTexture ?? new THREE.VideoTexture(this.video);
    this.videoTexture = texture;
    const prev = this.texture;
    this.texture = texture;
    applyScreenTexture(mesh, texture);
    writeContentAspect(mesh, this.video.videoWidth, this.video.videoHeight);
    if (prev && prev !== texture) prev.dispose();
  }
}
