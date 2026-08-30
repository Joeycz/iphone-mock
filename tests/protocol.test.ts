import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  PROTOCOL_VERSION,
  Q_IDENTITY,
  decodeClientMessage,
  originAllowed,
  wsClientAllowed,
  type Role,
} from "../src/protocol/messages.ts";
import { attachUpgrade, makeWss } from "../src/server/wsPlugin.ts";

type TestServer = {
  url: string;
  origin: string;
  close: () => Promise<void>;
};

const sockets: WebSocket[] = [];

async function listen(): Promise<TestServer> {
  const httpServer = http.createServer();
  const wss = makeWss();
  attachUpgrade(httpServer, wss);
  await new Promise<void>((resolve) => {
    httpServer.listen(0, "127.0.0.1", resolve);
  });
  const addr = httpServer.address();
  if (!addr || typeof addr === "string") throw new Error("expected TCP address");
  const origin = `http://127.0.0.1:${addr.port}`;
  return {
    url: `ws://127.0.0.1:${addr.port}/ws`,
    origin,
    close: () =>
      new Promise<void>((resolve) => {
        for (const ws of sockets.splice(0)) {
          try {
            ws.terminate();
          } catch {
            /* ignore */
          }
        }
        wss.close();
        httpServer.close(() => resolve());
      }),
  };
}

function openClient(url: string, origin: string | null): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {};
    if (origin !== null) headers.Origin = origin;
    const ws = new WebSocket(url, { headers });
    sockets.push(ws);
    const onUnexpected = (_req: unknown, res: http.IncomingMessage) => {
      res.resume();
      reject(Object.assign(new Error(`unexpected-response ${res.statusCode}`), { statusCode: res.statusCode }));
    };
    ws.once("open", () => {
      ws.off("error", reject);
      ws.off("unexpected-response", onUnexpected);
      resolve(ws);
    });
    ws.once("error", reject);
    ws.once("unexpected-response", onUnexpected);
  });
}

function onceJson(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("timed out waiting for message"));
    }, 2000);
    const onMessage = (data: WebSocket.RawData) => {
      cleanup();
      try {
        resolve(JSON.parse(String(data)) as Record<string, unknown>);
      } catch (err) {
        reject(err);
      }
    };
    const onClose = (code: number, reason: Buffer) => {
      cleanup();
      reject(new Error(`socket closed ${code} ${String(reason)}`));
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      clearTimeout(timer);
      ws.off("message", onMessage);
      ws.off("close", onClose);
      ws.off("error", onError);
    };
    ws.on("message", onMessage);
    ws.on("close", onClose);
    ws.on("error", onError);
  });
}

function collectJson(ws: WebSocket, ms: number): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  const onMessage = (data: WebSocket.RawData) => {
    out.push(JSON.parse(String(data)) as Record<string, unknown>);
  };
  ws.on("message", onMessage);
  return new Promise((resolve) => {
    setTimeout(() => {
      ws.off("message", onMessage);
      resolve(out);
    }, ms);
  });
}

function sendHello(
  ws: WebSocket,
  role: Role,
  roomId: string,
  overrides: Record<string, unknown> = {},
): void {
  ws.send(
    JSON.stringify({
      type: "hello",
      protocolVersion: PROTOCOL_VERSION,
      role,
      roomId,
      clientId: crypto.randomUUID(),
      ...overrides,
    }),
  );
}

function sendPose(ws: WebSocket, seq = 1): void {
  ws.send(
    JSON.stringify({
      type: "pose",
      seq,
      t: 1,
      alpha: 10,
      beta: 20,
      gamma: 30,
      orient: 0,
      absolute: false,
      q: { ...Q_IDENTITY },
    }),
  );
}

afterEach(() => {
  for (const ws of sockets.splice(0)) {
    try {
      ws.terminate();
    } catch {
      /* ignore */
    }
  }
});

describe("originAllowed", () => {
  it("rejects missing Origin (fail closed)", () => {
    expect(originAllowed(undefined, "127.0.0.1:5173")).toBe(false);
    expect(originAllowed("", "127.0.0.1:5173")).toBe(false);
  });

  it("allows https://<lan-ip>:5173 when Host matches", () => {
    expect(originAllowed("https://192.168.1.10:5173", "192.168.1.10:5173")).toBe(true);
    expect(originAllowed("https://evil.example", "192.168.1.10:5173")).toBe(false);
  });
});

describe("wsClientAllowed", () => {
  it("allows missing Origin for native iOS / CLI", () => {
    expect(wsClientAllowed(undefined, "192.168.1.10:5173")).toBe(true);
    expect(wsClientAllowed("", "192.168.1.10:5173")).toBe(true);
  });

  it("still rejects a cross-site browser Origin", () => {
    expect(wsClientAllowed("https://evil.example", "192.168.1.10:5173")).toBe(false);
  });
});

describe("decodeClientMessage", () => {
  it("ignores unknown type", () => {
    expect(decodeClientMessage(JSON.stringify({ type: "nope" }))).toEqual({ kind: "ignore" });
  });

  it("rejects hello with a bad protocol version", () => {
    expect(
      decodeClientMessage(
        JSON.stringify({
          type: "hello",
          protocolVersion: 2,
          role: "studio",
          roomId: "abcdefghijkl",
          clientId: "c",
        }),
      ),
    ).toEqual({ kind: "hello_reject", reason: "bad_version" });
  });

  it("rejects hello with an empty roomId", () => {
    expect(
      decodeClientMessage(
        JSON.stringify({
          type: "hello",
          protocolVersion: PROTOCOL_VERSION,
          role: "studio",
          roomId: "",
          clientId: "c",
        }),
      ),
    ).toEqual({ kind: "hello_reject", reason: "bad_room" });
  });
});

describe("websocket rooms", () => {
  it("hello_ok for a first studio", async () => {
    const srv = await listen();
    try {
      const ws = await openClient(`${srv.url}?role=studio&room=roomA`, srv.origin);
      sendHello(ws, "studio", "roomA");
      const msg = await onceJson(ws);
      expect(msg).toMatchObject({
        type: "hello_ok",
        roomId: "roomA",
        role: "studio",
        studioConnected: true,
        phoneConnected: false,
      });
    } finally {
      await srv.close();
    }
  });

  it("hello_reject bad_version", async () => {
    const srv = await listen();
    try {
      const ws = await openClient(`${srv.url}?role=studio&room=roomA`, srv.origin);
      sendHello(ws, "studio", "roomA", { protocolVersion: 99 });
      const msg = await onceJson(ws);
      expect(msg).toEqual({ type: "hello_reject", reason: "bad_version" });
    } finally {
      await srv.close();
    }
  });

  it("hello_reject bad_room", async () => {
    const srv = await listen();
    try {
      const ws = await openClient(`${srv.url}?role=studio&room=`, srv.origin);
      sendHello(ws, "studio", "");
      const msg = await onceJson(ws);
      expect(msg).toEqual({ type: "hello_reject", reason: "bad_room" });
    } finally {
      await srv.close();
    }
  });

  it("second studio without force gets role_taken", async () => {
    const srv = await listen();
    try {
      const a = await openClient(`${srv.url}?role=studio&room=roomA`, srv.origin);
      sendHello(a, "studio", "roomA");
      expect((await onceJson(a)).type).toBe("hello_ok");

      const b = await openClient(`${srv.url}?role=studio&room=roomA`, srv.origin);
      sendHello(b, "studio", "roomA");
      expect(await onceJson(b)).toEqual({ type: "hello_reject", reason: "role_taken" });
      expect(a.readyState).toBe(WebSocket.OPEN);
    } finally {
      await srv.close();
    }
  });

  it("force=1 kicks the old same-role socket", async () => {
    const srv = await listen();
    try {
      const a = await openClient(`${srv.url}?role=studio&room=roomA`, srv.origin);
      sendHello(a, "studio", "roomA");
      expect((await onceJson(a)).type).toBe("hello_ok");

      const closed = new Promise<void>((resolve) => a.once("close", () => resolve()));
      const b = await openClient(`${srv.url}?role=studio&room=roomA&force=1`, srv.origin);
      sendHello(b, "studio", "roomA");
      expect((await onceJson(b)).type).toBe("hello_ok");
      await closed;
      expect(a.readyState).toBe(WebSocket.CLOSED);
      expect(b.readyState).toBe(WebSocket.OPEN);
    } finally {
      await srv.close();
    }
  });

  it("forwards pose from phone to studio only and never echoes", async () => {
    const srv = await listen();
    try {
      const studio = await openClient(`${srv.url}?role=studio&room=roomA`, srv.origin);
      sendHello(studio, "studio", "roomA");
      expect((await onceJson(studio)).type).toBe("hello_ok");

      const phone = await openClient(`${srv.url}?role=phone&room=roomA`, srv.origin);
      sendHello(phone, "phone", "roomA");
      expect((await onceJson(phone)).type).toBe("hello_ok");
      const joined = await onceJson(studio);
      expect(joined).toMatchObject({ type: "room", studioConnected: true, phoneConnected: true });

      sendPose(phone, 7);
      const pose = await onceJson(studio);
      expect(pose).toMatchObject({ type: "pose", seq: 7, alpha: 10, beta: 20, gamma: 30 });

      const extraPhone = await collectJson(phone, 80);
      expect(extraPhone.some((m) => m.type === "pose")).toBe(false);

      sendPose(studio, 8);
      const extraBoth = await Promise.all([collectJson(studio, 80), collectJson(phone, 80)]);
      expect(extraBoth.flat().some((m) => m.type === "pose" && m.seq === 8)).toBe(false);
    } finally {
      await srv.close();
    }
  });

  it("accepts pose with no studio and drops it", async () => {
    const srv = await listen();
    try {
      const phone = await openClient(`${srv.url}?role=phone&room=roomA`, srv.origin);
      sendHello(phone, "phone", "roomA");
      expect((await onceJson(phone)).type).toBe("hello_ok");
      sendPose(phone, 1);
      const leaked = await collectJson(phone, 80);
      expect(leaked.some((m) => m.type === "pose")).toBe(false);

      const studio = await openClient(`${srv.url}?role=studio&room=roomA`, srv.origin);
      sendHello(studio, "studio", "roomA");
      expect((await onceJson(studio)).type).toBe("hello_ok");
      const late = await collectJson(studio, 80);
      expect(late.some((m) => m.type === "pose")).toBe(false);
    } finally {
      await srv.close();
    }
  });

  it("allows a missing Origin header at upgrade (native iOS)", async () => {
    const srv = await listen();
    try {
      const ws = await openClient(`${srv.url}?role=phone&room=roomA`, null);
      sendHello(ws, "phone", "roomA");
      expect((await onceJson(ws)).type).toBe("hello_ok");
    } finally {
      await srv.close();
    }
  });

  it("rejects Origin whose host does not match Host", async () => {
    const srv = await listen();
    try {
      await expect(openClient(`${srv.url}?role=studio&room=roomA`, "https://evil.example")).rejects.toMatchObject({
        statusCode: 403,
      });
    } finally {
      await srv.close();
    }
  });

  it("allows https Origin when the host matches the request Host", async () => {
    const srv = await listen();
    try {
      const httpsOrigin = srv.origin.replace("http://", "https://");
      const ws = await openClient(`${srv.url}?role=studio&room=roomA`, httpsOrigin);
      sendHello(ws, "studio", "roomA");
      expect((await onceJson(ws)).type).toBe("hello_ok");
    } finally {
      await srv.close();
    }
  });

  it("forwards non-/ws upgrades to the previous listener", async () => {
    const httpServer = http.createServer();
    const forwarded: string[] = [];
    httpServer.on("upgrade", (req, socket) => {
      forwarded.push(req.url?.split("?")[0] ?? "");
      socket.write("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
      socket.destroy();
    });
    const wss = makeWss();
    attachUpgrade(httpServer, wss);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", resolve);
    });
    const addr = httpServer.address();
    if (!addr || typeof addr === "string") throw new Error("expected TCP address");
    const origin = `http://127.0.0.1:${addr.port}`;
    try {
      await expect(openClient(`ws://127.0.0.1:${addr.port}/vite-hmr`, origin)).rejects.toBeTruthy();
      expect(forwarded).toEqual(["/vite-hmr"]);

      forwarded.length = 0;
      const ws = await openClient(`ws://127.0.0.1:${addr.port}/ws?role=studio&room=roomA`, origin);
      expect(forwarded).toEqual([]);
      sendHello(ws, "studio", "roomA");
      expect((await onceJson(ws)).type).toBe("hello_ok");
    } finally {
      for (const ws of sockets.splice(0)) {
        try {
          ws.terminate();
        } catch {
          /* ignore */
        }
      }
      wss.close();
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
  });
});
