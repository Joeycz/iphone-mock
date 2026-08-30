#!/usr/bin/env node
import { openIphoneMirror } from "../src/server/iphoneMirror.ts";

if (process.platform !== "darwin") {
  console.error("iPhone USB 屏幕预览只在 macOS 上可用");
  process.exit(1);
}

const result = await openIphoneMirror();
if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}

console.log(
  "已打开 iPhone 屏幕预览。窗口里应是手机桌面或 App，不是摄像头。再到棚里点「采集到 3D 屏幕」，选这个窗口。",
);
