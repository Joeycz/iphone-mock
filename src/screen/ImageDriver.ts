import * as THREE from "three";
import { applyScreenTexture, bindScreenPlaceholder, writeContentAspect } from "../scene/ScreenMaterial";
import type { ScreenDriver } from "./types";

export class ImageDriver implements ScreenDriver {
  private readonly url: string;
  private readonly ownsUrl: boolean;
  private mesh: THREE.Mesh | null = null;
  private texture: THREE.Texture | null = null;
  private image: HTMLImageElement | null = null;
  private generation = 0;

  constructor(source: File | string) {
    this.ownsUrl = typeof source !== "string";
    this.url = typeof source === "string" ? source : URL.createObjectURL(source);
  }

  attach(mesh: THREE.Mesh): void {
    this.detach();
    this.mesh = mesh;
    const generation = ++this.generation;
    this.bindPlaceholder(mesh);
    const image = new Image();
    this.image = image;
    image.onload = () => {
      if (generation !== this.generation || this.mesh !== mesh) return;
      const texture = new THREE.Texture(image);
      this.swapTexture(mesh, texture, image.naturalWidth || image.width, image.naturalHeight || image.height);
      texture.needsUpdate = true;
    };
    image.onerror = () => {
      if (generation !== this.generation || this.mesh !== mesh) return;
      const mat = mesh.material as THREE.ShaderMaterial;
      if (mat.uniforms.uMap.value !== this.texture) this.bindPlaceholder(mesh);
    };
    image.src = this.url;
  }

  detach(): void {
    this.generation += 1;
    this.mesh = null;
    if (this.image) {
      this.image.onload = null;
      this.image.onerror = null;
      this.image = null;
    }
  }

  dispose(): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
    if (this.ownsUrl) URL.revokeObjectURL(this.url);
  }

  private bindPlaceholder(mesh: THREE.Mesh): void {
    const prev = this.texture;
    this.texture = bindScreenPlaceholder(mesh);
    if (prev && prev !== this.texture) prev.dispose();
  }

  private swapTexture(mesh: THREE.Mesh, texture: THREE.Texture, width: number, height: number): void {
    const prev = this.texture;
    this.texture = texture;
    applyScreenTexture(mesh, texture);
    writeContentAspect(mesh, width, height);
    if (prev && prev !== texture) prev.dispose();
  }
}
