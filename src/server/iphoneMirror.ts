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

export function iphoneMirrorMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  if (req.url?.split("?")[0] !== "/__iphone-mock/open-iphone-mirror") {
    next();
    return;
  }
  if (req.method !== "POST") {
    res.writeHead(405, { Allow: "POST", "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }
  const origin = header(req.headers.origin);
  const host = header(req.headers.host) ?? "";
  if (!originAllowed(origin, host)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }
  void openIphoneMirror().then((result) => {
    const buf = Buffer.from(JSON.stringify(result), "utf8");
    res.writeHead(result.ok ? 200 : 500, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Length": buf.length,
    });
    res.end(buf);
  });
}
