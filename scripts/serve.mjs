import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attachUpgrade, makeWss, sendLanJson, startCaServer } from "../src/server/wsPlugin.ts";
import { iphoneMirrorMiddleware } from "../src/server/iphoneMirror.ts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(rootDir, "dist");
const certPath = path.join(rootDir, ".certs", "dev-cert.pem");
const keyPath = path.join(rootDir, ".certs", "dev-key.pem");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".map": "application/json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".hdr": "application/octet-stream",
};

if (!fs.existsSync(distDir)) {
  console.error("dist/ missing. Run npm run build first.");
  process.exit(1);
}
if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
  console.error("Missing .certs/dev-*.pem. Run npm run certs first.");
  process.exit(1);
}

function resolveSafe(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent((urlPath.split("?")[0] || "/").replace(/\0/g, ""));
  } catch {
    return null;
  }
  const resolved = path.normalize(path.join(distDir, decoded));
  const root = distDir.endsWith(path.sep) ? distDir : `${distDir}${path.sep}`;
  if (resolved !== distDir && !resolved.startsWith(root)) return null;
  return resolved;
}

const server = https.createServer(
  { cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) },
  (req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    if (urlPath === "/__iphone-mock/lan.json") {
      sendLanJson(res);
      return;
    }
    if (urlPath === "/__iphone-mock/open-iphone-mirror") {
      iphoneMirrorMiddleware(req, res, () => {});
      return;
    }
    const filePath = resolveSafe(req.url || "/");
    if (!filePath) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad request");
      return;
    }
    fs.stat(filePath, (statErr, st) => {
      const target = !statErr && st.isDirectory() ? path.join(filePath, "index.html") : filePath;
      const root = distDir.endsWith(path.sep) ? distDir : `${distDir}${path.sep}`;
      if (target !== distDir && !target.startsWith(root)) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Bad request");
        return;
      }
      fs.readFile(target, (readErr, data) => {
        if (readErr) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Not found");
          return;
        }
        const ext = path.extname(target);
        res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
        res.end(data);
      });
    });
  },
);

startCaServer();
const wss = makeWss({ httpServer: server });
attachUpgrade(server, wss);

server.on("error", (err) => {
  console.error(err);
  process.exit(1);
});

server.listen(5173, "0.0.0.0", () => {
  console.log("https://0.0.0.0:5173  (signaling /ws)");
  console.log("http://0.0.0.0:5174   (CA .cer)");
});
