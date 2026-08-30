import type { IncomingMessage } from "node:http";
import type { RawData, WebSocket } from "ws";
import {
  decodeClientMessage,
  originAllowed,
  type CalibrateNotify,
  type ClientHello,
  type PoseMessage,
  type Role,
  type RoomState,
  type ServerEvent,
} from "../protocol/messages.ts";

const IDLE_MS = 5_000;
const SWEEP_MS = 1_000;

type Slot = { ws: WebSocket; clientId: string };

type Room = {
  id: string;
  studio: Slot | null;
  phone: Slot | null;
};

type Conn = {
  ws: WebSocket;
  lastSeen: number;
  force: boolean;
  roomId: string | null;
  role: Role | null;
};

function header(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function parseForce(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url, "http://n").searchParams.get("force") === "1";
  } catch {
    return false;
  }
}

function rawToString(data: RawData): string {
  if (typeof data === "string") return data;
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  return Buffer.from(data).toString("utf8");
}

function send(ws: WebSocket, msg: ServerEvent): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function sendReject(ws: WebSocket, reason: "bad_version" | "room_full" | "role_taken" | "bad_room"): void {
  const payload = JSON.stringify({ type: "hello_reject", reason });
  if (ws.readyState !== ws.OPEN) {
    ws.close();
    return;
  }
  ws.send(payload, () => ws.close());
}

export class RoomRegistry {
  private rooms = new Map<string, Room>();
  private conns = new Map<WebSocket, Conn>();
  private timer: ReturnType<typeof setInterval>;
  private disposed = false;
  private idleMs: number;

  constructor(idleMs = IDLE_MS, sweepMs = SWEEP_MS) {
    this.idleMs = idleMs;
    this.timer = setInterval(() => this.sweep(), sweepMs);
    this.timer.unref?.();
  }

  handleConnection(ws: WebSocket, req: IncomingMessage): void {
    const origin = header(req.headers.origin);
    const host = header(req.headers.host) ?? "";
    if (!originAllowed(origin, host)) {
      ws.close();
      return;
    }

    const conn: Conn = {
      ws,
      lastSeen: Date.now(),
      force: parseForce(req.url),
      roomId: null,
      role: null,
    };
    this.conns.set(ws, conn);

    ws.on("message", (data, isBinary) => {
      if (isBinary) return;
      this.onMessage(conn, rawToString(data));
    });
    ws.on("close", () => this.onClose(conn));
    ws.on("error", () => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.timer);
    for (const conn of this.conns.values()) {
      try {
        conn.ws.close();
      } catch {
        /* ignore */
      }
    }
    this.conns.clear();
    this.rooms.clear();
  }

  private sweep(): void {
    const now = Date.now();
    for (const conn of [...this.conns.values()]) {
      if (now - conn.lastSeen > this.idleMs) conn.ws.close();
    }
  }

  private onMessage(conn: Conn, raw: string): void {
    conn.lastSeen = Date.now();
    const decoded = decodeClientMessage(raw);
    if (decoded.kind === "ignore") return;
    if (decoded.kind === "hello_reject") {
      sendReject(conn.ws, decoded.reason);
      return;
    }
    switch (decoded.event.type) {
      case "hello":
        this.onHello(conn, decoded.event);
        return;
      case "pose":
        this.onPose(conn, decoded.event);
        return;
      case "ping":
        send(conn.ws, { type: "pong", t: decoded.event.t, serverT: performance.now() });
        return;
      case "calibrate":
        this.onCalibrate(conn, decoded.event);
        return;
    }
  }

  private onHello(conn: Conn, event: ClientHello): void {
    if (conn.role) return;

    let room = this.rooms.get(event.roomId);
    if (!room) {
      room = { id: event.roomId, studio: null, phone: null };
      this.rooms.set(event.roomId, room);
    }

    const existing = room[event.role];
    if (existing && existing.ws !== conn.ws) {
      if (!conn.force) {
        sendReject(conn.ws, "role_taken");
        return;
      }
      const old = existing.ws;
      room[event.role] = { ws: conn.ws, clientId: event.clientId };
      conn.role = event.role;
      conn.roomId = event.roomId;
      old.close();
    } else {
      room[event.role] = { ws: conn.ws, clientId: event.clientId };
      conn.role = event.role;
      conn.roomId = event.roomId;
    }

    send(conn.ws, {
      type: "hello_ok",
      roomId: event.roomId,
      role: event.role,
      studioConnected: room.studio !== null,
      phoneConnected: room.phone !== null,
    });
    this.broadcastRoom(room, conn.ws);
  }

  private onPose(conn: Conn, event: PoseMessage): void {
    // Phone pose is forwarded only to studio and never echoed. No studio → accept and drop.
    if (conn.role !== "phone" || !conn.roomId) return;
    const room = this.rooms.get(conn.roomId);
    if (!room?.studio) return;
    send(room.studio.ws, event);
  }

  private onCalibrate(conn: Conn, event: CalibrateNotify): void {
    if (!conn.role || !conn.roomId) return;
    const room = this.rooms.get(conn.roomId);
    if (!room) return;
    const dest = conn.role === "studio" ? room.phone : room.studio;
    if (dest) send(dest.ws, event);
  }

  private onClose(conn: Conn): void {
    this.conns.delete(conn.ws);
    if (!conn.roomId || !conn.role) return;
    const room = this.rooms.get(conn.roomId);
    if (!room) return;
    if (room[conn.role]?.ws !== conn.ws) return;
    room[conn.role] = null;
    if (!room.studio && !room.phone) this.rooms.delete(conn.roomId);
    else this.broadcastRoom(room);
  }

  private broadcastRoom(room: Room, except?: WebSocket): void {
    const state: RoomState = {
      type: "room",
      studioConnected: room.studio !== null,
      phoneConnected: room.phone !== null,
    };
    if (room.studio && room.studio.ws !== except) send(room.studio.ws, state);
    if (room.phone && room.phone.ws !== except) send(room.phone.ws, state);
  }
}
