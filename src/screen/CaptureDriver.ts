import * as THREE from "three";
import { applyScreenTexture, bindScreenPlaceholder, writeContentAspect } from "../scene/ScreenMaterial";
import type { ScreenDriver } from "./types";

export class CaptureDriver implements ScreenDriver {
  private mesh: THREE.Mesh | null = null;
  private texture: THREE.Texture | null = null;
  private videoTexture: THREE.VideoTexture | null = null;
  private readonly video: HTMLVideoElement;
  private readonly stream: MediaStream;
  private readonly onReady: () => void;
  private readonly onError: () => void;
  private readonly onTrackEnded: () => void;
  private readonly endedHandler?: () => void;
  private disposed = false;
  private ended = false;

  static async start(onEnded?: () => void): Promise<CaptureDriver> {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: false,
    });
    return new CaptureDriver(stream, onEnded);
  }

  constructor(stream: MediaStream, onEnded?: () => void) {
    this.stream = stream;
    this.endedHandler = onEnded;
    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    this.video = video;
    this.onReady = () => this.bindVideoTexture();
    this.onError = () => this.ensureBound();
    this.onTrackEnded = () => {
      if (this.disposed || this.ended) return;
      this.ended = true;
      this.endedHandler?.();
    };
    for (const track of stream.getTracks()) {
      track.addEventListener("ended", this.onTrackEnded);
    }
  }

  attach(mesh: THREE.Mesh): void {
    this.detach();
    this.mesh = mesh;
    this.video.addEventListener("loadeddata", this.onReady);
    this.video.addEventListener("loadedmetadata", this.onReady);
    this.video.addEventListener("error", this.onError);
    if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) this.bindVideoTexture();
    else this.bindPlaceholder();
    void this.video.play().catch(() => this.ensureBound());
  }

  detach(): void {
    this.video.removeEventListener("loadeddata", this.onReady);
    this.video.removeEventListener("loadedmetadata", this.onReady);
    this.video.removeEventListener("error", this.onError);
    this.video.pause();
    this.mesh = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detach();
    for (const track of this.stream.getTracks()) {
      track.removeEventListener("ended", this.onTrackEnded);
      track.stop();
    }
    if (this.videoTexture && this.videoTexture !== this.texture) this.videoTexture.dispose();
    this.texture?.dispose();
    this.texture = null;
    this.videoTexture = null;
    this.video.srcObject = null;
    this.video.removeAttribute("src");
    this.video.load();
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
