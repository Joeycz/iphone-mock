import * as THREE from "three";
import {
  applyScreenOverlay,
  applyScreenTexture,
  asScreenMeshes,
  bindScreenPlaceholder,
  writeContentAspect,
  type ScreenTarget,
} from "../scene/ScreenMaterial";
import { DUO_INNER_UI, DUO_OUTER_UI } from "../scene/duoWallpaper";
import type { ScreenDriver } from "./types";

type LoadedImage = {
  url: string;
  ownsUrl: boolean;
  image: HTMLImageElement | null;
  texture: THREE.Texture | null;
};

function sourceUrl(source: File | string): { url: string; ownsUrl: boolean } {
  const ownsUrl = typeof source !== "string";
  return { url: ownsUrl ? URL.createObjectURL(source) : source, ownsUrl };
}

export class ImageDriver implements ScreenDriver {
  private readonly inner: LoadedImage;
  private readonly cover: LoadedImage | null;
  private readonly lockScreen: boolean;
  private overlay: THREE.Texture | null = null;
  private coverOverlay: THREE.Texture | null = null;
  private meshes: THREE.Mesh[] = [];
  private generation = 0;

  constructor(source: File | string, coverSource?: File | string, lockScreen = false) {
    this.inner = { ...sourceUrl(source), image: null, texture: null };
    this.cover = coverSource === undefined ? null : { ...sourceUrl(coverSource), image: null, texture: null };
    this.lockScreen = lockScreen;
  }

  attach(target: ScreenTarget): void {
    this.detach();
    this.meshes = asScreenMeshes(target);
    const generation = ++this.generation;
    this.bindPlaceholder();
    this.load(this.inner, generation, this.innerMeshes());
    if (this.cover) this.load(this.cover, generation, this.coverMeshes());
    if (this.lockScreen) {
      const innerPlate = this.meshes.length > 1 ? this.meshes.slice(0, 1) : this.meshes;
      this.loadPlate(DUO_INNER_UI, generation, innerPlate, "inner");
      this.loadPlate(DUO_OUTER_UI, generation, this.meshes.slice(1), "cover");
    }
  }

  detach(): void {
    this.generation += 1;
    this.meshes = [];
    this.releaseImage(this.inner);
    if (this.cover) this.releaseImage(this.cover);
  }

  dispose(): void {
    this.detach();
    this.disposeSlot(this.inner);
    if (this.cover) this.disposeSlot(this.cover);
    this.overlay?.dispose();
    this.overlay = null;
    this.coverOverlay?.dispose();
    this.coverOverlay = null;
  }

  private innerMeshes(): THREE.Mesh[] {
    if (this.cover && this.meshes.length > 1) return this.meshes.slice(0, 1);
    return this.meshes;
  }

  private coverMeshes(): THREE.Mesh[] {
    return this.meshes.slice(1);
  }

  private bindPlaceholder(): void {
    if (this.meshes.length === 0) return;
    const prevInner = this.inner.texture;
    const prevCover = this.cover?.texture ?? null;
    const placeholder = bindScreenPlaceholder(this.meshes);
    this.inner.texture = placeholder;
    if (this.cover) this.cover.texture = placeholder;
    if (prevInner && prevInner !== placeholder) prevInner.dispose();
    if (prevCover && prevCover !== placeholder && prevCover !== prevInner) prevCover.dispose();
  }

  private loadPlate(url: string, generation: number, meshes: THREE.Mesh[], which: "inner" | "cover"): void {
    if (meshes.length === 0) return;
    const image = new Image();
    image.onload = () => {
      if (generation !== this.generation || this.meshes.length === 0) return;
      const texture = new THREE.Texture(image);
      const prev = which === "inner" ? this.overlay : this.coverOverlay;
      if (which === "inner") this.overlay = texture;
      else this.coverOverlay = texture;
      applyScreenOverlay(meshes, texture);
      if (prev && prev !== texture) prev.dispose();
    };
    image.src = url;
  }

  private load(slot: LoadedImage, generation: number, meshes: THREE.Mesh[]): void {
    if (meshes.length === 0) return;
    const image = new Image();
    slot.image = image;
    image.onload = () => {
      if (generation !== this.generation || this.meshes.length === 0) return;
      const texture = new THREE.Texture(image);
      const prev = slot.texture;
      slot.texture = texture;
      applyScreenTexture(meshes, texture);
      writeContentAspect(meshes, image.naturalWidth || image.width, image.naturalHeight || image.height);
      texture.needsUpdate = true;
      const coverTex = this.cover?.texture ?? null;
      if (prev && prev !== texture && prev !== this.inner.texture && prev !== coverTex) prev.dispose();
    };
    image.onerror = () => {
      if (generation !== this.generation || this.meshes.length === 0) return;
      const mat = meshes[0]?.material as THREE.ShaderMaterial | undefined;
      if (mat && mat.uniforms.uMap.value !== slot.texture) this.bindPlaceholder();
    };
    image.src = slot.url;
  }

  private releaseImage(slot: LoadedImage): void {
    if (slot.image) {
      slot.image.onload = null;
      slot.image.onerror = null;
      slot.image = null;
    }
  }

  private disposeSlot(slot: LoadedImage): void {
    slot.texture?.dispose();
    slot.texture = null;
    if (slot.ownsUrl) URL.revokeObjectURL(slot.url);
  }
}
