import * as THREE from "three";
import {
  applyScreenTexture,
  asScreenMeshes,
  bindScreenPlaceholder,
  writeContentAspect,
  type ScreenTarget,
} from "../scene/ScreenMaterial";
import type { ScreenDriver } from "./types";

type CaptureFocusBehavior = "focus-captured-surface" | "no-focus-change";
type CaptureControllerLike = { setFocusBehavior(behavior: CaptureFocusBehavior): void };
type CaptureControllerCtor = new () => CaptureControllerLike;

export class CaptureDriver implements ScreenDriver {
  private meshes: THREE.Mesh[] = [];
  private texture: THREE.Texture | null = null;
  private videoTexture: THREE.VideoTexture | null = null;
  private readonly video: HTMLVideoElement;
  private readonly stream: MediaStream;
  private readonly onReady: () => void;
  private readonly onError: () => void;
  private readonly onResize: () => void;
  private readonly onTrackEnded: () => void;
  private readonly endedHandler?: () => void;
  private disposed = false;
  private ended = false;

  static async start(onEnded?: () => void): Promise<CaptureDriver> {
    const CaptureController = (globalThis as typeof globalThis & {
      CaptureController?: CaptureControllerCtor;
    }).CaptureController;
    const constraints: DisplayMediaStreamOptions & {
      controller?: CaptureControllerLike;
      preferCurrentTab?: boolean;
      selfBrowserSurface?: "include" | "exclude";
    } = {
      video: { frameRate: 30, displaySurface: "window" },
      audio: false,
      preferCurrentTab: false,
      selfBrowserSurface: "exclude",
    };
    if (typeof CaptureController === "function") {
      const controller = new CaptureController();
      constraints.controller = controller;
      // setFocusBehavior must run after getDisplayMedia is invoked and before it resolves.
      const pending = navigator.mediaDevices.getDisplayMedia(constraints);
      try {
        controller.setFocusBehavior("no-focus-change");
      } catch {
        /* monitor surfaces / older Chrome reject this */
      }
      return new CaptureDriver(await pending, onEnded);
    }
    return new CaptureDriver(await navigator.mediaDevices.getDisplayMedia(constraints), onEnded);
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
    this.onResize = () => this.syncContentAspect();
    this.onTrackEnded = () => {
      if (this.disposed || this.ended) return;
      this.ended = true;
      this.endedHandler?.();
    };
    for (const track of stream.getTracks()) {
      track.addEventListener("ended", this.onTrackEnded);
    }
  }

  attach(target: ScreenTarget): void {
    this.detach();
    this.meshes = asScreenMeshes(target);
    this.video.addEventListener("loadeddata", this.onReady);
    this.video.addEventListener("loadedmetadata", this.onReady);
    this.video.addEventListener("resize", this.onResize);
    this.video.addEventListener("error", this.onError);
    if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) this.bindVideoTexture();
    else this.bindPlaceholder();
    void this.video.play().catch(() => this.ensureBound());
  }

  detach(): void {
    this.video.removeEventListener("loadeddata", this.onReady);
    this.video.removeEventListener("loadedmetadata", this.onReady);
    this.video.removeEventListener("resize", this.onResize);
    this.video.removeEventListener("error", this.onError);
    this.video.pause();
    this.meshes = [];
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
    const mesh = this.meshes[0];
    if (!mesh) return;
    const mat = mesh.material as THREE.ShaderMaterial;
    if (mat.uniforms.uMap.value === this.texture && this.texture) return;
    this.bindPlaceholder();
  }

  private bindPlaceholder(): void {
    if (this.meshes.length === 0) return;
    const prev = this.texture;
    this.texture = bindScreenPlaceholder(this.meshes);
    if (prev && prev !== this.texture && prev !== this.videoTexture) prev.dispose();
  }

  private bindVideoTexture(): void {
    if (this.meshes.length === 0) return;
    const texture = this.videoTexture ?? new THREE.VideoTexture(this.video);
    this.videoTexture = texture;
    const prev = this.texture;
    this.texture = texture;
    applyScreenTexture(this.meshes, texture);
    this.syncContentAspect();
    if (prev && prev !== texture) prev.dispose();
  }

  private syncContentAspect(): void {
    if (this.meshes.length === 0) return;
    writeContentAspect(this.meshes, this.video.videoWidth, this.video.videoHeight);
  }
}
