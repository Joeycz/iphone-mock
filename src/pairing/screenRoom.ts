import type { IncomingMessage } from "node:http";
import type { RawData, WebSocket } from "ws";

const SCREEN_PROTOCOL_VERSION = 1;
const MAX_ROOM_ID_LEN = 64;

type ScreenRole = "phone" | "studio";

type ScreenHello = {
  type: "screen_hello";
  protocolVersion: number;
  role: ScreenRole;
  roomId: string;
  clientId: string;
};

type ScreenConnection = {
  ws: WebSocket;
  role: ScreenRole | null;
  roomId: string | null;
  clientId: string | null;
  force: boolean;
};

type ScreenRoom = {
  phone: ScreenConnection | null;
  studio: ScreenConnection | null;
  meta: unknown | null;
};

function rawToString(data: RawData): string {
  if (typeof data === "string") return data;
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  return Buffer.from(data).toString("utf8");
}

function sendJson(ws: WebSocket, message: unknown): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
}

function parseForce(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url, "http://iphone-mock.local").searchParams.get("force") === "1";
  } catch {
    return false;
  }
}

function isRole(value: unknown): value is ScreenRole {
  return value === "phone" || value === "studio";
}

function isHello(value: unknown): value is ScreenHello {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Record<string, unknown>;
  return (
    message.type === "screen_hello" &&
    message.protocolVersion === SCREEN_PROTOCOL_VERSION &&
    isRole(message.role) &&
    typeof message.roomId === "string" &&
    message.roomId.length > 0 &&
    message.roomId.length <= MAX_ROOM_ID_LEN &&
    typeof message.clientId === "string" &&
    message.clientId.length > 0
  );
}

function roomState(room: ScreenRoom): { type: "screen_room"; studioConnected: boolean; phoneConnected: boolean } {
  return {
    type: "screen_room",
    studioConnected: room.studio !== null,
    phoneConnected: room.phone !== null,
  };
}

/** One binary screen stream per phone/studio pair. Video never shares the pose room slot. */
export class ScreenRoomRegistry {
  private rooms = new Map<string, ScreenRoom>();
  private connections = new Set<ScreenConnection>();
  private disposed = false;

  handleConnection(ws: WebSocket, req: IncomingMessage): void {
    if (this.disposed) {
      ws.close();
      return;
    }
    const connection: ScreenConnection = {
      ws,
      role: null,
      roomId: null,
      clientId: null,
      force: parseForce(req.url),
    };
    this.connections.add(connection);

    ws.on("message", (data, isBinary) => {
      if (isBinary) this.onBinary(connection, data);
      else this.onText(connection, rawToString(data));
    });
    ws.on("close", () => this.onClose(connection));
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
    for (const connection of this.connections) {
      try {
        connection.ws.close();
      } catch {
        /* ignore */
      }
    }
    this.connections.clear();
    this.rooms.clear();
  }

  private onText(connection: ScreenConnection, raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (!connection.role) {
      if (!isHello(parsed)) {
        sendJson(connection.ws, { type: "screen_hello_reject", reason: "bad_hello" });
        connection.ws.close();
        return;
      }
      this.bind(connection, parsed);
      return;
    }

    if (typeof parsed !== "object" || parsed === null || (parsed as Record<string, unknown>).type !== "screen_meta") return;
    if (connection.role !== "phone" || !connection.roomId) return;
    const room = this.rooms.get(connection.roomId);
    if (room?.phone !== connection) return;
    room.meta = parsed;
    if (room.studio) sendJson(room.studio.ws, parsed);
  }

  private bind(connection: ScreenConnection, hello: ScreenHello): void {
    let room = this.rooms.get(hello.roomId);
    if (!room) {
      room = { phone: null, studio: null, meta: null };
      this.rooms.set(hello.roomId, room);
    }
    const existing = room[hello.role];
    if (existing && existing !== connection) {
      if (!connection.force) {
        sendJson(connection.ws, { type: "screen_hello_reject", reason: "role_taken" });
        connection.ws.close();
        return;
      }
      existing.ws.close();
    }
    connection.role = hello.role;
    connection.roomId = hello.roomId;
    connection.clientId = hello.clientId;
    room[hello.role] = connection;
    sendJson(connection.ws, {
      type: "screen_hello_ok",
      roomId: hello.roomId,
      role: hello.role,
      studioConnected: room.studio !== null,
      phoneConnected: room.phone !== null,
    });
    if (hello.role === "studio" && room.meta) sendJson(connection.ws, room.meta);
    this.broadcastState(room);
  }

  private onBinary(connection: ScreenConnection, data: RawData): void {
    if (connection.role !== "phone" || !connection.roomId) return;
    const room = this.rooms.get(connection.roomId);
    if (room?.phone !== connection || !room.studio || room.studio.ws.readyState !== room.studio.ws.OPEN) return;
    room.studio.ws.send(data, { binary: true });
  }

  private onClose(connection: ScreenConnection): void {
    this.connections.delete(connection);
    if (!connection.roomId || !connection.role) return;
    const room = this.rooms.get(connection.roomId);
    if (!room || room[connection.role] !== connection) return;
    room[connection.role] = null;
    if (!room.phone && !room.studio) {
      this.rooms.delete(connection.roomId);
      return;
    }
    this.broadcastState(room);
  }

  private broadcastState(room: ScreenRoom): void {
    const state = roomState(room);
    if (room.phone) sendJson(room.phone.ws, state);
    if (room.studio) sendJson(room.studio.ws, state);
  }
}
