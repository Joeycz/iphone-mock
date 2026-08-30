import type { Mesh } from "three";

export type ScreenDriver = {
  attach(mesh: Mesh): void;
  detach(): void;
  dispose(): void;
  tick?(nowMs: number): void;
};
