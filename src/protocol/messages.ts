export const PROTOCOL_VERSION = 1 as const;

export type Role = "studio" | "phone";

export type QuatXYZW = { x: number; y: number; z: number; w: number };

export const Q_IDENTITY: QuatXYZW = { x: 0, y: 0, z: 0, w: 1 };

export type ClientHello = {
  type: "hello";
  protocolVersion: typeof PROTOCOL_VERSION;
  role: Role;
  roomId: string;
  clientId: string; // crypto.randomUUID()
};

export type HelloOk = {
  type: "hello_ok";
  roomId: string;
  role: Role;
  studioConnected: boolean;
  phoneConnected: boolean;
};

export type HelloReject = {
  type: "hello_reject";
  reason: "bad_version" | "room_full" | "role_taken" | "bad_room";
};

export type PoseMessage = {
  type: "pose";
  seq: number; // uint32, monotonic per phone session
  t: number; // phone performance.now() — HUD / 可选后续 NTP；v2 延迟缓冲不用这个
  alpha: number; // W3C degrees
  beta: number;
  gamma: number;
  orient: number; // screen.orientation.angle，仅 HUD；不进入 q
  absolute: boolean;
  q: QuatXYZW; // device→Three, orient=0, uncalibrated
};

export type RoomState = {
  type: "room";
  studioConnected: boolean;
  phoneConnected: boolean;
};

export type Ping = { type: "ping"; t: number };
export type Pong = { type: "pong"; t: number; serverT: number };

export type CalibrateNotify = { type: "calibrate"; t: number };

export type ServerEvent =
  | HelloOk
  | HelloReject
  | PoseMessage
  | RoomState
  | Pong
  | CalibrateNotify;

export type ClientEvent = ClientHello | PoseMessage | Ping | CalibrateNotify;

const MAX_ROOM_ID_LEN = 64;

export type DecodeClientResult =
  | { kind: "ok"; event: ClientEvent }
  | { kind: "ignore" }
  | { kind: "hello_reject"; reason: HelloReject["reason"] };

export function originAllowed(origin: string | undefined, host: string): boolean {
  if (!origin) return false; // 非浏览器、缺 Origin → 拒绝
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * WebSocket upgrade: browser pages always send Origin and must match Host.
 * Native iOS / CLI clients omit Origin — allow those, still reject cross-site Origin.
 */
export function wsClientAllowed(origin: string | undefined, host: string): boolean {
  if (!origin) return true;
  return originAllowed(origin, host);
}

export function isRole(value: unknown): value is Role {
  return value === "studio" || value === "phone";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function isQuat(value: unknown): value is QuatXYZW {
  if (!isRecord(value)) return false;
  return (
    finiteNumber(value.x) !== undefined &&
    finiteNumber(value.y) !== undefined &&
    finiteNumber(value.z) !== undefined &&
    finiteNumber(value.w) !== undefined
  );
}

function asRoomId(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_ROOM_ID_LEN) {
    return undefined;
  }
  return value;
}

export function decodeClientMessage(raw: string): DecodeClientResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { kind: "ignore" };
  }
  if (!isRecord(parsed) || typeof parsed.type !== "string") return { kind: "ignore" };

  switch (parsed.type) {
    case "hello": {
      if (parsed.protocolVersion !== PROTOCOL_VERSION) {
        return { kind: "hello_reject", reason: "bad_version" };
      }
      if (
        !isRole(parsed.role) ||
        asRoomId(parsed.roomId) === undefined ||
        typeof parsed.clientId !== "string" ||
        parsed.clientId.length === 0
      ) {
        return { kind: "hello_reject", reason: "bad_room" };
      }
      const event: ClientHello = {
        type: "hello",
        protocolVersion: PROTOCOL_VERSION,
        role: parsed.role,
        roomId: parsed.roomId as string,
        clientId: parsed.clientId,
      };
      return { kind: "ok", event };
    }
    case "pose": {
      const seq = finiteNumber(parsed.seq);
      const t = finiteNumber(parsed.t);
      const alpha = finiteNumber(parsed.alpha);
      const beta = finiteNumber(parsed.beta);
      const gamma = finiteNumber(parsed.gamma);
      const orient = finiteNumber(parsed.orient);
      if (
        seq === undefined ||
        t === undefined ||
        alpha === undefined ||
        beta === undefined ||
        gamma === undefined ||
        orient === undefined ||
        typeof parsed.absolute !== "boolean" ||
        !isQuat(parsed.q)
      ) {
        return { kind: "ignore" };
      }
      const event: PoseMessage = {
        type: "pose",
        seq,
        t,
        alpha,
        beta,
        gamma,
        orient,
        absolute: parsed.absolute,
        q: { x: parsed.q.x, y: parsed.q.y, z: parsed.q.z, w: parsed.q.w },
      };
      return { kind: "ok", event };
    }
    case "ping": {
      const t = finiteNumber(parsed.t);
      if (t === undefined) return { kind: "ignore" };
      return { kind: "ok", event: { type: "ping", t } };
    }
    case "calibrate": {
      const t = finiteNumber(parsed.t);
      if (t === undefined) return { kind: "ignore" };
      return { kind: "ok", event: { type: "calibrate", t } };
    }
    default:
      return { kind: "ignore" };
  }
}
