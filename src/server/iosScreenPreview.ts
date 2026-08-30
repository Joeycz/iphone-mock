import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const IOS_SCREEN_PREVIEW_SOURCE = path.join(ROOT_DIR, "macos", "IosScreenPreview.swift");
export const IOS_SCREEN_PREVIEW_APP = path.join(ROOT_DIR, ".iphone-mock", "IosScreenPreview.app");

const INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key>
	<string>zh-Hans</string>
	<key>CFBundleDisplayName</key>
	<string>iphone-mock 屏幕</string>
	<key>CFBundleExecutable</key>
	<string>IosScreenPreview</string>
	<key>CFBundleIdentifier</key>
	<string>dev.iphonemock.screenpreview</string>
	<key>CFBundleInfoDictionaryVersion</key>
	<string>6.0</string>
	<key>CFBundleName</key>
	<string>IosScreenPreview</string>
	<key>CFBundlePackageType</key>
	<string>APPL</string>
	<key>CFBundleShortVersionString</key>
	<string>1.0</string>
	<key>CFBundleVersion</key>
	<string>1</string>
	<key>LSMinimumSystemVersion</key>
	<string>14.0</string>
	<key>NSCameraUsageDescription</key>
	<string>通过 USB 显示 iPhone 屏幕（不是连续互通相机），供摄影棚采集到 3D 机模。</string>
	<key>NSHighResolutionCapable</key>
	<true/>
</dict>
</plist>
`;

function binaryPath(appPath: string): string {
  return path.join(appPath, "Contents", "MacOS", "IosScreenPreview");
}

function plistPath(appPath: string): string {
  return path.join(appPath, "Contents", "Info.plist");
}

export function screenPreviewNeedsBuild(appPath = IOS_SCREEN_PREVIEW_APP, source = IOS_SCREEN_PREVIEW_SOURCE): boolean {
  const bin = binaryPath(appPath);
  if (!fs.existsSync(bin) || !fs.existsSync(plistPath(appPath))) return true;
  if (!fs.existsSync(source)) return true;
  const binTime = fs.statSync(bin).mtimeMs;
  return fs.statSync(source).mtimeMs > binTime;
}

export async function ensureIosScreenPreviewApp(
  appPath = IOS_SCREEN_PREVIEW_APP,
  source = IOS_SCREEN_PREVIEW_SOURCE,
): Promise<string> {
  if (process.platform !== "darwin") {
    throw new Error("iPhone USB 屏幕预览只在 macOS 上可用");
  }
  if (!fs.existsSync(source)) {
    throw new Error(`缺少 ${source}`);
  }
  if (!screenPreviewNeedsBuild(appPath, source)) return appPath;

  const macOSDir = path.join(appPath, "Contents", "MacOS");
  fs.mkdirSync(macOSDir, { recursive: true });
  fs.writeFileSync(plistPath(appPath), INFO_PLIST);
  const bin = binaryPath(appPath);
  try {
    await execFileAsync(
      "xcrun",
      ["swiftc", "-O", "-o", bin, source, "-framework", "AppKit", "-framework", "AVFoundation", "-framework", "CoreMediaIO"],
      { timeout: 120_000 },
    );
  } catch (err) {
    const e = err as { stderr?: string | Buffer; message?: string };
    const stderr = (typeof e.stderr === "string" ? e.stderr : e.stderr?.toString?.() ?? "").trim();
    throw new Error(stderr || e.message || "编译 iPhone 屏幕预览失败");
  }
  fs.chmodSync(bin, 0o755);
  return appPath;
}

export async function openIosScreenPreviewApp(appPath = IOS_SCREEN_PREVIEW_APP): Promise<void> {
  const ensured = await ensureIosScreenPreviewApp(appPath);
  await execFileAsync("open", [ensured], { timeout: 15_000 });
}
