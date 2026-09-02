import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("iOS broadcast extension", () => {
  it("places RPBroadcastProcessMode directly under NSExtension", () => {
    const info = readFileSync(
      join(process.cwd(), "ios/Companion/BroadcastExtension/Info.plist"),
      "utf8",
    );
    expect(info).toMatch(/<key>NSExtension<\/key>[\s\S]*<key>RPBroadcastProcessMode<\/key>\s*<string>RPBroadcastProcessModeSampleBuffer<\/string>/);
    expect(info).not.toContain("NSExtensionAttributes");
  });
});
