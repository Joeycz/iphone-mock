#!/usr/bin/env node
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const SCRIPT = `
tell application "QuickTime Player"
  activate
  new movie recording
end tell
`;

if (process.platform !== "darwin") {
  console.error("QuickTime iPhone 镜像只在 macOS 上可用");
  process.exit(1);
}

try {
  await execFileAsync("osascript", ["-e", SCRIPT], { timeout: 12_000 });
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

console.log(
  "QuickTime 已打开「新建影片录制」。点红色按钮旁的下拉，选你的 iPhone（不要选 FaceTime 摄像头）。解锁手机后打开任意页面，再回到棚里点「采集到 3D 屏幕」。",
);
