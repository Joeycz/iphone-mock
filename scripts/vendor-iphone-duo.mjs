#!/usr/bin/env node
/**
 * Vendors the Apple iPhone Duo L-size glTF (geometry, slider clip, AVIF textures)
 * used by the studio's optional `?device=duo` hero. Assets remain Apple's;
 * see public/models/iphone-duo/ATTRIBUTION.txt.
 */
import { mkdir, readFile, access } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const outDir = path.join(rootDir, "public/models/iphone-duo");
const BASE =
  "https://iphone-duo-pink.vercel.app/v/iphone-duo/a/static/uploads/FUTzWlfMznEZMGX/MszYeqEKDgnBqxc/gVFBvbhWgzeMQqC/megyEIopJyvbcOt/kifhkaVQkSALvmb";
const SOURCE_GLTF = "vroIlOhiWPzmavg.gltf";
const LOCAL_GLTF = "iphone-duo.gltf";
const FORCE = process.argv.includes("--force");

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function curl(url, dest) {
  return new Promise((resolve, reject) => {
    const child = spawn("curl", ["-fsSL", "--retry", "3", "--retry-delay", "1", "-o", dest, url], {
      stdio: ["ignore", "inherit", "inherit"],
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`curl ${url} exited ${code}`));
    });
  });
}

async function download(urlPath, destName = urlPath) {
  const dest = path.join(outDir, destName);
  if (!FORCE && (await exists(dest))) {
    console.log(`skip ${destName}`);
    return dest;
  }
  await curl(`${BASE}/${urlPath}`, dest);
  console.log(`wrote ${destName}`);
  return dest;
}

await mkdir(outDir, { recursive: true });
const gltfPath = await download(SOURCE_GLTF, LOCAL_GLTF);
const gltf = JSON.parse(await readFile(gltfPath, "utf8"));
const extras = new Set();
for (const image of gltf.images ?? []) {
  if (typeof image.uri === "string" && !image.uri.startsWith("data:")) extras.add(image.uri);
}
if (typeof gltf.buffers?.[0]?.uri === "string") extras.add(gltf.buffers[0].uri);
for (const name of extras) await download(name);

const wallpaperDir = path.join(outDir, "wallpapers");
await mkdir(wallpaperDir, { recursive: true });
const wallpapers = {
  "apple-desert.avif": "https://raw.githubusercontent.com/jal-co/iphone-duo/main/public/wallpapers/apple-desert.avif",
  "apple-desert-cover.avif": "https://raw.githubusercontent.com/jal-co/iphone-duo/main/public/wallpapers/apple-desert-cover.avif",
};
for (const [name, url] of Object.entries(wallpapers)) {
  const dest = path.join(wallpaperDir, name);
  if (!FORCE && (await exists(dest))) {
    console.log(`skip wallpapers/${name}`);
    continue;
  }
  await curl(url, dest);
  console.log(`wrote wallpapers/${name}`);
}

const uiDir = path.join(outDir, "ui");
await mkdir(uiDir, { recursive: true });
const uiBase =
  "https://www.apple.com/v/iphone-duo/a/static/uploads/dIFKSKvliUSYOBw/MszYeqEKDgnBqxc/CRqwzvoYesuhNwK";
const uiPlates = {
  "lockscreen-inner.avif": `${uiBase}/lockscreen_ui_inner-wallpaper_png.avif`,
  "lockscreen-outer.avif": `${uiBase}/lockscreen_ui_outer-wallpaper_png.avif`,
};
for (const [name, url] of Object.entries(uiPlates)) {
  const dest = path.join(uiDir, name);
  if (!FORCE && (await exists(dest))) {
    console.log(`skip ui/${name}`);
    continue;
  }
  await curl(url, dest);
  console.log(`wrote ui/${name}`);
}
