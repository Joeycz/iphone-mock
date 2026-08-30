import { deviceToThreeQuat } from "../pose/deviceToQuat";
import {
  PROTOCOL_VERSION,
  type CalibrateNotify,
  type ClientHello,
  type HelloOk,
  type HelloReject,
  type Ping,
  type PoseMessage,
  type Pong,
  type RoomState,
} from "../protocol/messages";

export type StudioHandlers = {
  onHelloOk?: (msg: HelloOk) => void;
  onHelloReject?: (msg: HelloReject) => void;
  onRoom?: (msg: RoomState) => void;
  onPose?: (msg: PoseMessage) => void;
  onPong?: (msg: Pong) => void;
  onClose?: () => void;
};

export type StudioConnection = {
  close(): void;
  sendFakePose(): void;
  sendCalibrate(): void;
};

export function connectStudioSocket(
  roomId: string,
  handlers: StudioHandlers = {},
  force = false,
): StudioConnection {
  const params = new URLSearchParams({ role: "studio", room: roomId });
  if (force) params.set("force", "1");
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws?${params}`);

  let seq = 0;
  let pingTimer: ReturnType<typeof setInterval> | undefined;

  const stopPing = () => {
    if (pingTimer === undefined) return;
    clearInterval(pingTimer);
    pingTimer = undefined;
  };

  const onOpen = () => {
    const hello: ClientHello = {
      type: "hello",
      protocolVersion: PROTOCOL_VERSION,
      role: "studio",
      roomId,
      clientId: crypto.randomUUID(),
    };
    ws.send(JSON.stringify(hello));
    pingTimer = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const ping: Ping = { type: "ping", t: performance.now() };
      ws.send(JSON.stringify(ping));
    }, 1000);
  };

  const onMessage = (ev: MessageEvent) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (typeof parsed !== "object" || parsed === null || !("type" in parsed)) return;
    switch ((parsed as { type: string }).type) {
      case "hello_ok":
        handlers.onHelloOk?.(parsed as HelloOk);
        return;
      case "hello_reject":
        handlers.onHelloReject?.(parsed as HelloReject);
        return;
      case "room":
        handlers.onRoom?.(parsed as RoomState);
        return;
      case "pose":
        handlers.onPose?.(parsed as PoseMessage);
        return;
      case "pong":
        handlers.onPong?.(parsed as Pong);
        return;
      default:
        return;
    }
  };

  const onClose = () => {
    stopPing();
    handlers.onClose?.();
  };

  ws.addEventListener("open", onOpen);
  ws.addEventListener("message", onMessage);
  ws.addEventListener("close", onClose);

  return {
    close() {
      stopPing();
      ws.removeEventListener("open", onOpen);
      ws.removeEventListener("message", onMessage);
      ws.removeEventListener("close", onClose);
      if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) ws.close();
    },
    sendFakePose() {
      if (ws.readyState !== WebSocket.OPEN) return;
      seq += 1;
      const pose: PoseMessage = {
        type: "pose",
        seq,
        t: performance.now(),
        alpha: 0,
        beta: 90,
        gamma: 0,
        orient: 0,
        absolute: false,
        q: deviceToThreeQuat(0, 90, 0),
      };
      ws.send(JSON.stringify(pose));
    },
    sendCalibrate() {
      if (ws.readyState !== WebSocket.OPEN) return;
      const msg: CalibrateNotify = { type: "calibrate", t: performance.now() };
      ws.send(JSON.stringify(msg));
    },
  };
}
