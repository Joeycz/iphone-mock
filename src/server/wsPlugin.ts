import fs from "node:fs";
import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Duplex } from "node:stream";
import { fileURLToPath } from "node:url";
import type { Plugin, PreviewServer, ViteDevServer } from "vite";
import { WebSocketServer } from "ws";
import { RoomRegistry } from "../pairing/room.ts";
import { ScreenRoomRegistry } from "../pairing/screenRoom.ts";
import { wsClientAllowed } from "../protocol/messages.ts";
import { iphoneMirrorMiddleware } from "./iphoneMirror.ts";

export const CA_PORT = 5174;

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_CER_PATH = path.join(ROOT_DIR, ".certs", "mkcert-rootCA.cer");
const LAN_JSON_PATH = path.join(ROOT_DIR, ".certs", "lan.json");

// iOS Profile Downloaded needs this page on HTTP — the HTTPS cert is untrusted until the CA is installed.
const CA_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>安装 iphone-mock 开发证书</title>
</head>
<body>
  <h1>安装开发证书</h1>
  <ol>
    <li>点下面的链接，下载 <code>mkcert-rootCA.cer</code>。</li>
    <li>iPhone：设置 → 已下载描述文件 → 安装。</li>
    <li>设置 → 通用 → 关于本机 → 证书信任设置 → 打开<strong>完全信任</strong>。</li>
    <li>回到电脑，扫棚页上的 HTTPS 伴侣二维码（不是本页）。</li>
  </ol>
  <p><a href="/mkcert-rootCA.cer">下载 mkcert-rootCA.cer</a></p>
  <p>仅供本机开发。用完请删除该描述文件。</p>
</body>
</html>
`;

type UpgradeListener = (req: IncomingMessage, socket: Duplex, head: Buffer) => void;

type HttpUpgradeServer = {
  listeners(event: "upgrade"): Function[];
  removeAllListeners(event: "upgrade"): unknown;
  on(event: "upgrade", listener: UpgradeListener): unknown;
  once(event: "close", listener: () => void): unknown;
};

type SignalHost = ViteDevServer | PreviewServer | { httpServer?: HttpUpgradeServer | null };

function header(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function attachUpgrade(httpServer: HttpUpgradeServer, wss: WebSocketServer): void {
  const previous = httpServer.listeners("upgrade").slice() as UpgradeListener[];
  httpServer.removeAllListeners("upgrade");
  httpServer.on("upgrade", (req, socket, head) => {
    const urlPath = req.url?.split("?")[0];
    if (urlPath === "/ws" || urlPath === "/screen") {
      const origin = header(req.headers.origin);
      const host = header(req.headers.host) ?? "";
      if (!wsClientAllowed(origin, host)) {
        socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
      return;
    }
    for (const listener of previous) listener.call(httpServer, req, socket, head);
  });
}

export function makeWss(server?: SignalHost): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new RoomRegistry();
  const screenRooms = new ScreenRoomRegistry();
  wss.on("connection", (ws, req) => {
    if (req.url?.split("?")[0] === "/screen") screenRooms.handleConnection(ws, req);
    else rooms.handleConnection(ws, req);
  });
  const dispose = () => {
    rooms.dispose();
    screenRooms.dispose();
  };
  wss.once("close", dispose);
  server?.httpServer?.once("close", () => {
    wss.close();
  });
  return wss;
}

export function handleCaRequest(
  req: IncomingMessage,
  res: ServerResponse,
  cerPath = DEFAULT_CER_PATH,
): void {
  const urlPath = (req.url ?? "/").split("?")[0] ?? "/";
  if (urlPath === "/mkcert-rootCA.cer") {
    let body: Buffer;
    try {
      body = fs.readFileSync(cerPath);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("mkcert-rootCA.cer missing. Run npm run certs.\n");
      return;
    }
    // CA MIME + .cer URL. `inline` (not attachment): Safari attachment often dumps into Files
    // instead of 「描述文件已下载」. Filename still .cer for the profile installer.
    res.writeHead(200, {
      "Content-Type": "application/x-x509-ca-cert",
      "Content-Disposition": 'inline; filename="mkcert-rootCA.cer"',
      "Content-Length": body.length,
      "Cache-Control": "no-store",
    });
    res.end(body);
    return;
  }
  if (urlPath === "/" || urlPath === "") {
    const body = Buffer.from(CA_HTML, "utf8");
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": body.length,
    });
    res.end(body);
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found\n");
}

let caServer: http.Server | undefined;
let caListenError: string | null = null;

export function sendLanJson(res: ServerResponse): void {
  let ips: unknown[] = [];
  let picked = "";
  try {
    const parsed = JSON.parse(fs.readFileSync(LAN_JSON_PATH, "utf8")) as {
      ips?: unknown;
      picked?: unknown;
    };
    if (Array.isArray(parsed.ips)) ips = parsed.ips;
    if (typeof parsed.picked === "string") picked = parsed.picked;
  } catch {
    /* certs not run; still return caOk so a bind failure is visible */
  }
  const buf = Buffer.from(
    JSON.stringify({
      ips,
      picked,
      caOk: caListenError === null,
      caError: caListenError,
    }),
    "utf8",
  );
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": buf.length,
  });
  res.end(buf);
}

export function lanJsonMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  if (req.url?.split("?")[0] !== "/__iphone-mock/lan.json") {
    next();
    return;
  }
  sendLanJson(res);
}

export function getCaListenError(): string | null {
  return caListenError;
}

export function hasCaServer(): boolean {
  return caServer !== undefined;
}

export function startCaServer(port = CA_PORT, host = "0.0.0.0"): void {
  if (caServer) return;
  caListenError = null;
  const server = http.createServer((req, res) => {
    handleCaRequest(req, res);
  });
  server.on("error", (err) => {
    caListenError = err instanceof Error ? err.message : String(err);
    console.error(`[ca] HTTP ${host}:${port} bind failed`, err);
    if (caServer === server) caServer = undefined;
    server.close();
  });
  caServer = server;
  // HTTP, not HTTPS: iPhone must fetch the CA before it can trust :5173.
  // Assign before listen so a sync EADDRINUSE can nil the singleton in `error`.
  server.listen(port, host, () => {
    caListenError = null;
  });
}

export function stopCaServer(): void {
  const server = caServer;
  caServer = undefined;
  if (!server) return;
  server.close();
}

function hookSignal(server: ViteDevServer | PreviewServer): () => void {
  startCaServer();
  server.middlewares.use(lanJsonMiddleware);
  server.middlewares.use(iphoneMirrorMiddleware);
  const httpServer = server.httpServer as HttpUpgradeServer | null | undefined;
  if (!httpServer) {
    throw new Error("iphone-mock-signal requires a native HTTP server (middlewareMode is unsupported)");
  }
  httpServer.once("close", stopCaServer);
  // Vite registers the HMR upgrade after configureServer returns; snapshot then.
  return () => attachUpgrade(httpServer, makeWss(server));
}

export function iphoneMockSignalPlugin(): Plugin {
  return {
    name: "iphone-mock-signal",
    configureServer(server) {
      return hookSignal(server);
    },
    configurePreviewServer(server) {
      return hookSignal(server);
    },
  };
}
