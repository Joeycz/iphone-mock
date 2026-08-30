import { execFile } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { promisify } from "node:util";
import { originAllowed } from "../protocol/messages.ts";
import { openIosScreenPreviewApp } from "./iosScreenPreview.ts";

const execFileAsync = promisify(execFile);

/** One AppleScript statement per `-e`; a single multiline `-e` is flattened and fails. */
export const OSASCRIPT_MIRROR_ARGS = [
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

export type MirrorResult = { ok: true } | { ok: false; error: string };

export function formatOsascriptError(err: unknown): string {
  const e = err as { stderr?: string | Buffer; message?: string };
  const stderr = (typeof e.stderr === "string" ? e.stderr : e.stderr?.toString?.() ?? "").trim();
  const text = `${stderr}\n${e.message ?? ""}`;
  if (/-1743/.test(text) || /not authorised|not authorized/i.test(text)) {
    return "系统拦截了自动化。打开「系统设置 → 隐私与安全性 → 自动化」，允许终端（或 Cursor）控制 QuickTime Player，然后重试。";
  }
  if (stderr) return stderr.replace(/\s+/g, " ");
  if (typeof e.message === "string" && e.message) return e.message;
  return String(err);
}

async function defaultOpenIphoneMirror(): Promise<MirrorResult> {
  if (process.platform !== "darwin") {
    return { ok: false, error: "iPhone USB 屏幕预览只在 macOS 上可用" };
  }
  try {
    await openIosScreenPreviewApp();
    return { ok: true };
  } catch (helperErr) {
    const helperDetail = helperErr instanceof Error ? helperErr.message : String(helperErr);
    try {
      await execFileAsync("osascript", OSASCRIPT_MIRROR_ARGS, { timeout: 12_000 });
      return { ok: true };
    } catch (err) {
      try {
        await execFileAsync("open", ["-a", "QuickTime Player"], { timeout: 8_000 });
      } catch {
        /* still report below */
      }
      const detail = formatOsascriptError(err);
      return {
        ok: false,
        error: `${helperDetail} ${detail} 看到的是脸不是屏幕：那是连续互通相机。关掉 iPhone「设置 → 通用 → 隔空播放与连续互通 → 连续互通相机」，拔掉再插 USB。也可手动：QuickTime → 文件 → 新建影片录制，下拉选 iPhone 屏幕而不是摄像头。`,
      };
    }
  }
}

let openImpl: () => Promise<MirrorResult> = defaultOpenIphoneMirror;

export function setOpenIphoneMirrorForTests(fn: (() => Promise<MirrorResult>) | null): void {
  openImpl = fn ?? defaultOpenIphoneMirror;
}

export function openIphoneMirror(): Promise<MirrorResult> {
  return openImpl();
}

function header(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);

function parseHostPort(hostHeader: string): { hostname: string; port: string } {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    const hostname = trimmed.slice(1, end);
    const port = trimmed.startsWith("]:", end) || trimmed[end + 1] === ":" ? trimmed.slice(end + 2) : "";
    return { hostname, port };
  }
  const i = trimmed.lastIndexOf(":");
  if (i === -1) return { hostname: trimmed, port: "" };
  return { hostname: trimmed.slice(0, i), port: trimmed.slice(i + 1) };
}

function loopbackEquivalent(a: string, b: string): boolean {
  return LOOPBACK.has(a) && LOOPBACK.has(b);
}

/** Local helper CSRF: same-origin fetch, or loopback alias (localhost vs 127.0.0.1). */
export function studioHelperAllowed(req: IncomingMessage): boolean {
  const origin = header(req.headers.origin);
  const host = (header(req.headers.host) ?? "").trim();
  const site = (header(req.headers["sec-fetch-site"]) ?? "").toLowerCase();
  if (site === "same-origin") return true;
  if (originAllowed(origin, host)) return true;
  if (origin) {
    try {
      const u = new URL(origin);
      const oh = parseHostPort(u.host);
      const hh = parseHostPort(host);
      const originPort = oh.port || (u.protocol === "https:" ? "443" : "80");
      const hostPort = hh.port || (u.protocol === "https:" ? "443" : "80");
      if (originPort === hostPort && loopbackEquivalent(oh.hostname, hh.hostname)) return true;
    } catch {
      /* ignore */
    }
  }
  const referer = header(req.headers.referer);
  if (referer) {
    try {
      return originAllowed(new URL(referer).origin, host);
    } catch {
      return false;
    }
  }
  return false;
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const buf = Buffer.from(JSON.stringify(body), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": buf.length,
  });
  res.end(buf);
}

export function iphoneMirrorMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  const urlPath = req.url?.split("?")[0];
  if (urlPath !== "/__iphone-mock/open-iphone-mirror") {
    next();
    return;
  }
  if (req.method !== "POST") {
    res.writeHead(405, { Allow: "POST", "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }
  if (!studioHelperAllowed(req)) {
    json(res, 403, {
      ok: false,
      error: "棚页请求被拒绝。请用 Chrome 打开 npm run dev 打印的 LAN 地址后再试。",
    });
    return;
  }
  void openIphoneMirror().then((result) => {
    json(res, result.ok ? 200 : 500, result);
  });
}
