import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IOS_SCREEN_PREVIEW_SOURCE, screenPreviewNeedsBuild } from "../src/server/iosScreenPreview.ts";

describe("ios screen preview helper", () => {
  it("Swift source captures muxed USB screen and rejects Continuity Camera", () => {
    const src = readFileSync(IOS_SCREEN_PREVIEW_SOURCE, "utf8");
    expect(src).toMatch(/kCMIOHardwarePropertyAllowScreenCaptureDevices/);
    expect(src).toMatch(/isContinuityCamera/);
    expect(src).toMatch(/\.muxed/);
    expect(src).toMatch(/连续互通相机/);
    expect(src).not.toMatch(/FaceTime HD/);
  });

  it("needs a build when the app bundle is missing", () => {
    expect(
      screenPreviewNeedsBuild(join(process.cwd(), ".iphone-mock", "missing-preview.app"), IOS_SCREEN_PREVIEW_SOURCE),
    ).toBe(true);
  });
});
