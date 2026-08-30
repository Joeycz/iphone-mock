#!/usr/bin/env node
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const ARGS = [
  "-e",
  'tell application "QuickTime Player"',
  "-e",
  "activate",
  "-e",
  "try",
  "-e",
  "new movie recording",
  "-e",
  "end try",
  "-e",
  "end tell",
];

if (process.platform !== "darwin") {
  console.error("QuickTime iPhone 镜像只在 macOS 上可用");
  process.exit(1);
}

try {
  await execFileAsync("osascript", ARGS, { timeout: 12_000 });
} catch (err) {
  const stderr = typeof err?.stderr === "string" ? err.stderr.trim() : "";
  const text = `${stderr}\n${err instanceof Error ? err.message : String(err)}`;
  if (/-1743/.test(text) || /not authorised|not authorized/i.test(text)) {
    console.error(
      "系统拦截了自动化。打开「系统设置 → 隐私与安全性 → 自动化」，允许终端（或 Cursor）控制 QuickTime Player，然后重试。",
    );
  } else {
    console.error(stderr || (err instanceof Error ? err.message : err));
  }
  console.error("也可手动：打开 QuickTime Player → 文件 → 新建影片录制，点红色按钮旁下拉选 iPhone。");
  try {
    await execFileAsync("open", ["-a", "QuickTime Player"], { timeout: 8_000 });
  } catch {
    /* ignore */
  }
  process.exit(1);
}

console.log(
  "QuickTime 已打开「新建影片录制」。点红色按钮旁的下拉，选你的 iPhone（不要选 FaceTime 摄像头）。解锁手机后打开任意页面，再回到棚里点「采集到 3D 屏幕」。",
);
