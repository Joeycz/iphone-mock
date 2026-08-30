import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { iphoneMockSignalPlugin } from "./src/server/wsPlugin.ts";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

function readDevHttps(): { cert: Buffer; key: Buffer } | undefined {
  const cert = path.join(rootDir, ".certs", "dev-cert.pem");
  const key = path.join(rootDir, ".certs", "dev-key.pem");
  if (!fs.existsSync(cert) || !fs.existsSync(key)) return undefined;
  return { cert: fs.readFileSync(cert), key: fs.readFileSync(key) };
}

const https = readDevHttps();

export default defineConfig({
  plugins: [react(), iphoneMockSignalPlugin()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    https,
  },
  preview: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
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
