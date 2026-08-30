import http from "node:http";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { Plugin, PreviewServer, ViteDevServer } from "vite";
import { WebSocketServer } from "ws";
import { RoomRegistry } from "../pairing/room.ts";
import { originAllowed } from "../protocol/messages.ts";

const CA_PORT = 5174;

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
    const path = req.url?.split("?")[0];
    if (path === "/ws") {
      const origin = header(req.headers.origin);
      const host = header(req.headers.host) ?? "";
      if (!originAllowed(origin, host)) {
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
  wss.on("connection", (ws, req) => {
    rooms.handleConnection(ws, req);
  });
  const dispose = () => rooms.dispose();
  wss.once("close", dispose);
  server?.httpServer?.once("close", () => {
    wss.close();
  });
  return wss;
}

let caServer: http.Server | undefined;

export function startCaServer(): void {
  if (caServer) return;
  const server = http.createServer((_req, res) => {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("CA certificate download is not implemented yet.\n");
  });
  server.on("error", (err) => {
    console.error("[ca-placeholder]", err);
  });
  server.listen(CA_PORT);
  caServer = server;
}

export function stopCaServer(): void {
  const server = caServer;
  caServer = undefined;
  if (server?.listening) server.close();
}

function hookSignal(server: SignalHost): () => void {
  startCaServer();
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
