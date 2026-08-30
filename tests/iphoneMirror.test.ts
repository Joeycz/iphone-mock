import http from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { iphoneMirrorMiddleware, setOpenIphoneMirrorForTests } from "../src/server/iphoneMirror.ts";

type TestServer = { origin: string; close: () => Promise<void> };
const servers: http.Server[] = [];

async function listen(): Promise<TestServer> {
  const server = http.createServer((req, res) => {
    iphoneMirrorMiddleware(req, res, () => {
      res.writeHead(404);
      res.end("skip");
    });
  });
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
  setOpenIphoneMirrorForTests(null);
  vi.restoreAllMocks();
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
});

describe("iphoneMirrorMiddleware", () => {
  it("rejects missing Origin", async () => {
    const srv = await listen();
    const res = await fetch(`${srv.origin}/__iphone-mock/open-iphone-mirror`, { method: "POST" });
    expect(res.status).toBe(403);
    await srv.close();
  });

  it("rejects GET", async () => {
    const srv = await listen();
    const res = await fetch(`${srv.origin}/__iphone-mock/open-iphone-mirror`, {
      method: "GET",
      headers: { Origin: srv.origin },
    });
    expect(res.status).toBe(405);
    await srv.close();
  });

  it("POST with matching Origin returns JSON from openIphoneMirror", async () => {
    setOpenIphoneMirrorForTests(async () => ({ ok: true }));
    const srv = await listen();
    const host = new URL(srv.origin).host;
    const res = await fetch(`${srv.origin}/__iphone-mock/open-iphone-mirror`, {
      method: "POST",
      headers: { Origin: srv.origin, Host: host },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    await srv.close();
  });
});
