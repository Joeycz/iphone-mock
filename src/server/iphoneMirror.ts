import { execFile } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { promisify } from "node:util";
import { originAllowed } from "../protocol/messages.ts";

const execFileAsync = promisify(execFile);

const SCRIPT = `
tell application "QuickTime Player"
  activate
  new movie recording
end tell
`;

export type MirrorResult = { ok: true } | { ok: false; error: string };

async function defaultOpenIphoneMirror(): Promise<MirrorResult> {
  if (process.platform !== "darwin") {
    return { ok: false, error: "QuickTime iPhone 镜像只在 macOS 上可用" };
  }
  try {
    await execFileAsync("osascript", ["-e", SCRIPT], { timeout: 12_000 });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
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
