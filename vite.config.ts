import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const CA_PORT = 5174;

function readDevHttps(): { cert: Buffer; key: Buffer } | undefined {
  const cert = path.join(rootDir, ".certs", "dev-cert.pem");
  const key = path.join(rootDir, ".certs", "dev-key.pem");
  if (!fs.existsSync(cert) || !fs.existsSync(key)) return undefined;
  return { cert: fs.readFileSync(cert), key: fs.readFileSync(key) };
}

function caPlaceholderPlugin(): Plugin {
  let caServer: http.Server | undefined;

  const stop = () => {
    const server = caServer;
    caServer = undefined;
    if (server?.listening) server.close();
  };

  const start = () => {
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
  };

  const attach = (
    viteHttp: {
      listening: boolean;
      once(event: "listening" | "close", listener: () => void): unknown;
      off(event: "listening" | "close", listener: () => void): unknown;
    } | null,
  ) => {
    const onListening = () => start();
    if (!viteHttp) {
      onListening();
      return;
    }
    if (viteHttp.listening) onListening();
    else viteHttp.once("listening", onListening);
    viteHttp.once("close", () => {
      viteHttp.off("listening", onListening);
      stop();
    });
  };

  return {
    name: "iphone-mock-ca-placeholder",
    configureServer(server) {
      attach(server.httpServer);
    },
    configurePreviewServer(server) {
      attach(server.httpServer);
    },
  };
}

const https = readDevHttps();

export default defineConfig({
  plugins: [react(), caPlaceholderPlugin()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    https,
  },
  preview: {
    host: true,
    port: 5173,
    strictPort: true,
    https,
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        phone: fileURLToPath(new URL("./phone.html", import.meta.url)),
      },
    },
  },
});
