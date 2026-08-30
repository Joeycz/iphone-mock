import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { handleCaRequest } from "../src/server/wsPlugin.ts";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIBfake\n-----END CERTIFICATE-----\n";

type TestServer = { origin: string; close: () => Promise<void> };

const servers: http.Server[] = [];

async function listen(cerPath: string): Promise<TestServer> {
  const server = http.createServer((req, res) => handleCaRequest(req, res, cerPath));
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("expected TCP address");
  return {
    origin: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
});

describe("CA :5174 handler", () => {
  it("serves Chinese HTML with a .cer download link on GET /", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ca-"));
    const cer = path.join(dir, "mkcert-rootCA.cer");
    fs.writeFileSync(cer, PEM);
    const srv = await listen(cer);
    try {
      const res = await fetch(`${srv.origin}/`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toMatch(/text\/html/);
      const html = await res.text();
      expect(html).toContain("mkcert-rootCA.cer");
      expect(html).toContain("完全信任");
      expect(html).toContain('href="/mkcert-rootCA.cer"');
    } finally {
      await srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("serves the PEM with iOS profile MIME and attachment filename", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ca-"));
    const cer = path.join(dir, "mkcert-rootCA.cer");
    fs.writeFileSync(cer, PEM);
    const srv = await listen(cer);
    try {
      const res = await fetch(`${srv.origin}/mkcert-rootCA.cer`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/x-x509-ca-cert");
      expect(res.headers.get("content-disposition")).toBe('attachment; filename="mkcert-rootCA.cer"');
      expect(await res.text()).toBe(PEM);
    } finally {
      await srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("404s other paths and a missing cer file", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ca-"));
    const cer = path.join(dir, "missing.cer");
    const srv = await listen(cer);
    try {
      const missing = await fetch(`${srv.origin}/mkcert-rootCA.cer`);
      expect(missing.status).toBe(404);
      const other = await fetch(`${srv.origin}/secret`);
      expect(other.status).toBe(404);
    } finally {
      await srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
