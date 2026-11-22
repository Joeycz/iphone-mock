import type { ScreenTarget } from "../scene/ScreenMaterial";

export type ScreenDriver = {
  attach(target: ScreenTarget): void;
  detach(): void;
  dispose(): void;
  tick?(nowMs: number): void;
};
