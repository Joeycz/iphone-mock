import * as THREE from "three";
import { applyScreenTexture, writeContentAspect } from "../scene/ScreenMaterial";
import type { ScreenDriver } from "./types";

type DecoderFrame = {
  displayWidth?: number;
  displayHeight?: number;
  codedWidth?: number;
  codedHeight?: number;
  close(): void;
};

type EncodedChunk = {
  type: "key" | "delta";
  timestamp: number;
  data: Uint8Array;
};

type VideoDecoderLike = {
  decodeQueueSize: number;
  configure(config: { codec: string; description?: Uint8Array; optimizeForLatency?: boolean }): void;
  decode(chunk: EncodedChunk): void;
  close(): void;
  reset(): void;
};

type VideoDecoderConstructor = new (init: {
  output: (frame: DecoderFrame) => void;
  error: (error: unknown) => void;
}) => VideoDecoderLike;

type EncodedVideoChunkConstructor = new (init: EncodedChunk) => EncodedChunk;

type ScreenMeta = {
  type: "screen_meta";
  codec: string;
  description: string;
  width: number;
  height: number;
};

const WALLPAPER_URL = "/models/iphone-17-pro-max/textures/wallpaper%20orange_5.jpeg";
const FRAME_HEADER_BYTES = 16;
const FRAME_MAGIC = [0x49, 0x4d, 0x56, 0x31]; // IMV1

function screenSocketUrl(roomId: string): string {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const params = new URLSearchParams({ role: "studio", room: roomId, force: "1" });
  return `${proto}//${location.host}/screen?${params}`;
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function isScreenMeta(value: unknown): value is ScreenMeta {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Record<string, unknown>;
  return (
    message.type === "screen_meta" &&
    typeof message.codec === "string" &&
    typeof message.description === "string" &&
    Number.isInteger(message.width) &&
    Number.isInteger(message.height) &&
    Number(message.width) > 0 &&
    Number(message.height) > 0
  );
}

/** Receives the native ReplayKit H.264 stream and keeps the asset wallpaper until the first frame arrives. */
export class RemoteScreenDriver implements ScreenDriver {
  private readonly roomId: string;
  private readonly onStatus?: (status: string) => void;
  private mesh: THREE.Mesh | null = null;
  private socket: WebSocket | null = null;
  private decoder: VideoDecoderLike | null = null;
  private texture: THREE.CanvasTexture | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private generation = 0;
  private decoderCtor: VideoDecoderConstructor | null = null;
  private chunkCtor: EncodedVideoChunkConstructor | null = null;
  private lastStatus = "";
  private remoteFrameReceived = false;

  constructor(roomId: string, onStatus?: (status: string) => void) {
    this.roomId = roomId;
    this.onStatus = onStatus;
  }

  attach(mesh: THREE.Mesh): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
    this.mesh = mesh;
    this.remoteFrameReceived = false;
    const generation = ++this.generation;
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 1391;
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      this.reportStatus("浏览器不支持屏幕画布");
      return;
    }
    const texture = new THREE.CanvasTexture(canvas);
    this.texture = texture;
    applyScreenTexture(mesh, texture);
    writeContentAspect(mesh, canvas.width, canvas.height);
    this.loadWallpaper(ctx, generation);

    const decoderCtor = (globalThis as typeof globalThis & { VideoDecoder?: VideoDecoderConstructor }).VideoDecoder;
    const chunkCtor = (globalThis as typeof globalThis & { EncodedVideoChunk?: EncodedVideoChunkConstructor }).EncodedVideoChunk;
    this.decoderCtor = decoderCtor ?? null;
    this.chunkCtor = chunkCtor ?? null;
    if (!decoderCtor || !chunkCtor) {
      this.reportStatus("当前 Chrome 不支持 WebCodecs");
      return;
    }

    const socket = new WebSocket(screenSocketUrl(this.roomId));
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    socket.onopen = () => {
      socket.send(JSON.stringify({
        type: "screen_hello",
        protocolVersion: 1,
        role: "studio",
        roomId: this.roomId,
        clientId: crypto.randomUUID(),
      }));
      this.reportStatus("等待原生 App 屏幕广播");
    };
    socket.onmessage = (event) => {
      if (generation !== this.generation) return;
      if (typeof event.data === "string") {
        this.handleText(event.data);
        return;
      }
      if (event.data instanceof ArrayBuffer) this.handleFrame(new Uint8Array(event.data));
    };
    socket.onerror = () => this.reportStatus("手机屏幕连接失败");
    socket.onclose = () => {
      if (generation === this.generation) this.reportStatus("手机屏幕已断开");
    };
  }

  detach(): void {
    this.generation += 1;
    this.mesh = null;
    this.socket?.close();
    this.socket = null;
    this.decoder?.close();
    this.decoder = null;
  }

  dispose(): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
    this.canvas = null;
    this.decoderCtor = null;
    this.chunkCtor = null;
  }

  private loadWallpaper(ctx: CanvasRenderingContext2D, generation: number): void {
    const image = new Image();
    image.onload = () => {
      if (generation !== this.generation || this.remoteFrameReceived || !this.canvas || !this.texture) return;
      this.canvas.width = image.naturalWidth || image.width;
      this.canvas.height = image.naturalHeight || image.height;
      ctx.drawImage(image, 0, 0, this.canvas.width, this.canvas.height);
      this.texture.needsUpdate = true;
      if (this.mesh) writeContentAspect(this.mesh, this.canvas.width, this.canvas.height);
    };
    image.src = WALLPAPER_URL;
  }

  private handleText(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (isScreenMeta(parsed)) {
      this.configureDecoder(parsed);
      this.reportStatus("已连接，等待屏幕帧");
    } else if (typeof parsed === "object" && parsed !== null && (parsed as Record<string, unknown>).type === "screen_hello_reject") {
      this.reportStatus(`屏幕连接被拒绝：${String((parsed as Record<string, unknown>).reason ?? "unknown")}`);
    }
  }

  private configureDecoder(meta: ScreenMeta): void {
    if (!this.decoderCtor) return;
    this.decoder?.close();
    const decoder = new this.decoderCtor({
      output: (frame) => this.renderFrame(frame),
      error: () => this.reportStatus("手机屏幕视频解码失败"),
    });
    try {
      decoder.configure({
        codec: meta.codec,
        description: decodeBase64(meta.description),
        optimizeForLatency: true,
      });
      this.decoder = decoder;
    } catch (error) {
      decoder.close();
      this.reportStatus(`屏幕编码格式不支持：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private handleFrame(bytes: Uint8Array): void {
    if (!this.decoder || !this.chunkCtor || bytes.byteLength < FRAME_HEADER_BYTES) return;
    for (let i = 0; i < FRAME_MAGIC.length; i += 1) {
      if (bytes[i] !== FRAME_MAGIC[i]) return;
    }
    const flags = bytes[4]!;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const high = view.getUint32(8);
    const low = view.getUint32(12);
    const timestamp = high * 0x1_0000_0000 + low;
    const payload = bytes.subarray(FRAME_HEADER_BYTES);
    if (payload.byteLength === 0) return;
    // Keep latency bounded: a stale delta frame is less useful than the next one.
    if (this.decoder.decodeQueueSize > 2 && flags === 0) return;
    try {
      this.decoder.decode(new this.chunkCtor({
        type: flags > 0 ? "key" : "delta",
        timestamp,
        data: payload,
      }));
    } catch {
      this.decoder.reset();
    }
  }

  private renderFrame(frame: DecoderFrame): void {
    const canvas = this.canvas;
    const texture = this.texture;
    const mesh = this.mesh;
    if (!canvas || !texture || !mesh) {
      frame.close();
      return;
    }
    this.remoteFrameReceived = true;
    const width = frame.displayWidth ?? frame.codedWidth ?? canvas.width;
    const height = frame.displayHeight ?? frame.codedHeight ?? canvas.height;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      frame.close();
      return;
    }
    ctx.drawImage(frame as unknown as CanvasImageSource, 0, 0, width, height);
    frame.close();
    texture.needsUpdate = true;
    writeContentAspect(mesh, width, height);
    this.reportStatus("LIVE");
  }

  private reportStatus(status: string): void {
    if (status === this.lastStatus) return;
    this.lastStatus = status;
    this.onStatus?.(status);
  }
}
