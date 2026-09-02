import { EventEmitter } from "node:events";
import type { IncomingMessage } from "node:http";
import type { WebSocket } from "ws";
import { describe, expect, it } from "vitest";
import { ScreenRoomRegistry } from "../src/pairing/screenRoom";

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = this.OPEN;
  readonly sent: Array<{ data: unknown; binary: boolean }> = [];

  send(data: unknown, options?: { binary?: boolean }): void {
    this.sent.push({ data, binary: options?.binary === true });
  }

  close(): void {
    if (this.readyState !== this.OPEN) return;
    this.readyState = 3;
    this.emit("close");
  }

  receive(message: unknown, binary = false): void {
    this.emit("message", message, binary);
  }
}

function req(url = "/screen"): IncomingMessage {
  return { url } as IncomingMessage;
}

function jsonMessages(socket: FakeSocket): unknown[] {
  return socket.sent
    .filter((item) => !item.binary)
    .map((item) => JSON.parse(String(item.data)) as unknown);
}

function hello(role: "phone" | "studio", roomId = "room-1") {
  return JSON.stringify({
    type: "screen_hello",
    protocolVersion: 1,
    role,
    roomId,
    clientId: `${role}-client`,
  });
}

describe("native screen room", () => {
  it("caches metadata and forwards binary frames between the two screen peers", () => {
    const registry = new ScreenRoomRegistry();
    const phone = new FakeSocket();
    const studio = new FakeSocket();
    registry.handleConnection(phone as unknown as WebSocket, req("/screen?force=1"));
    registry.handleConnection(studio as unknown as WebSocket, req("/screen?force=1"));

    phone.receive(hello("phone"));
    phone.receive(JSON.stringify({
      type: "screen_meta",
      codec: "avc1.42E01E",
      description: "AQID",
      width: 640,
      height: 1391,
    }));
    studio.receive(hello("studio"));

    const meta = jsonMessages(studio).find((message) => (message as { type?: string }).type === "screen_meta");
    expect(meta).toMatchObject({ type: "screen_meta", codec: "avc1.42E01E", width: 640, height: 1391 });

    const frame = Buffer.from([0x49, 0x4d, 0x56, 0x31, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0xaa]);
    phone.receive(frame, true);
    expect(studio.sent.at(-1)).toMatchObject({ binary: true });
    expect(Buffer.from(studio.sent.at(-1)!.data as Buffer)).toEqual(frame);
  });

  it("rejects a second screen peer unless force=1 is present", () => {
    const registry = new ScreenRoomRegistry();
    const first = new FakeSocket();
    const second = new FakeSocket();
    registry.handleConnection(first as unknown as WebSocket, req());
    registry.handleConnection(second as unknown as WebSocket, req());
    first.receive(hello("phone"));
    second.receive(hello("phone"));

    expect(jsonMessages(second)).toContainEqual({ type: "screen_hello_reject", reason: "role_taken" });
    expect(second.readyState).toBe(3);
  });
});
