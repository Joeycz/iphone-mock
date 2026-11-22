import * as THREE from "three";
import { applyScreenTexture, asScreenMeshes, writeContentAspect, type ScreenTarget } from "../scene/ScreenMaterial";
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
  state: "unconfigured" | "configured" | "closed";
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
  private readonly placeholderUrl: string;
  private meshes: THREE.Mesh[] = [];
  private socket: WebSocket | null = null;
  private decoder: VideoDecoderLike | null = null;
  private texture: THREE.CanvasTexture | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private generation = 0;
  private decoderCtor: VideoDecoderConstructor | null = null;
  private chunkCtor: EncodedVideoChunkConstructor | null = null;
  private lastStatus = "";
  private remoteFrameReceived = false;
  private waitingForKeyFrame = true;
  private decoderMeta: ScreenMeta | null = null;

  constructor(roomId: string, onStatus?: (status: string) => void, placeholderUrl = WALLPAPER_URL) {
    this.roomId = roomId;
    this.onStatus = onStatus;
    this.placeholderUrl = placeholderUrl;
  }

  attach(target: ScreenTarget): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
    this.meshes = asScreenMeshes(target);
    this.remoteFrameReceived = false;
    this.waitingForKeyFrame = true;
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
    applyScreenTexture(this.meshes, texture);
    writeContentAspect(this.meshes, canvas.width, canvas.height);
    this.loadWallpaper(generation);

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
    this.meshes = [];
    this.socket?.close();
    this.socket = null;
    this.closeDecoder();
    this.decoder = null;
    this.decoderMeta = null;
  }

  dispose(): void {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
    this.canvas = null;
    this.decoderCtor = null;
    this.chunkCtor = null;
  }

  private loadWallpaper(generation: number): void {
    const image = new Image();
    image.onload = () => {
      if (generation !== this.generation || this.remoteFrameReceived || !this.canvas || !this.texture) return;
      const ctx = this.canvas.getContext("2d", { alpha: false });
      if (!ctx) return;
      ctx.drawImage(image, 0, 0, this.canvas.width, this.canvas.height);
      this.texture.needsUpdate = true;
      if (this.meshes.length > 0) writeContentAspect(this.meshes, this.canvas.width, this.canvas.height);
    };
    image.src = this.placeholderUrl;
  }

  private handleText(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (isScreenMeta(parsed)) {
      this.decoderMeta = parsed;
      this.ensureCanvasSize(parsed.width, parsed.height);
      if (this.configureDecoder(parsed)) this.reportStatus("已连接，等待屏幕关键帧");
    } else if (typeof parsed === "object" && parsed !== null && (parsed as Record<string, unknown>).type === "screen_hello_reject") {
      this.reportStatus(`屏幕连接被拒绝：${String((parsed as Record<string, unknown>).reason ?? "unknown")}`);
    }
  }

  private configureDecoder(meta: ScreenMeta): boolean {
    if (!this.decoderCtor) return false;
    this.closeDecoder();
    const decoder = new this.decoderCtor({
      output: (frame) => this.renderFrame(frame),
      error: (error) => {
        if (this.decoder === decoder) this.decoder = null;
        this.waitingForKeyFrame = true;
        this.reportStatus(`手机屏幕视频解码失败：${error instanceof Error ? error.message : String(error)}`);
      },
    });
    try {
      decoder.configure({
        codec: meta.codec,
        description: decodeBase64(meta.description),
        optimizeForLatency: true,
      });
      this.decoder = decoder;
      this.waitingForKeyFrame = true;
      return true;
    } catch (error) {
      decoder.close();
      this.reportStatus(`屏幕编码格式不支持：${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  private handleFrame(bytes: Uint8Array): void {
    if (!this.chunkCtor || bytes.byteLength < FRAME_HEADER_BYTES) return;
    for (let i = 0; i < FRAME_MAGIC.length; i += 1) {
      if (bytes[i] !== FRAME_MAGIC[i]) return;
    }
    const flags = bytes[4]!;
    const keyFrame = flags > 0;
    if (this.waitingForKeyFrame && !keyFrame) return;
    if (!this.decoder) {
      if (!keyFrame || !this.decoderMeta || !this.configureDecoder(this.decoderMeta)) return;
    }
    const decoder = this.decoder;
    if (!decoder) return;
    if (keyFrame) this.waitingForKeyFrame = false;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const high = view.getUint32(8);
    const low = view.getUint32(12);
    const timestamp = high * 0x1_0000_0000 + low;
    const payload = bytes.subarray(FRAME_HEADER_BYTES);
    if (payload.byteLength === 0) return;
    // Keep latency bounded: a stale delta frame is less useful than the next one.
    if (decoder.decodeQueueSize > 2 && !keyFrame) return;
    try {
      decoder.decode(new this.chunkCtor({
        type: keyFrame ? "key" : "delta",
        timestamp,
        data: payload,
      }));
    } catch (error) {
      this.closeDecoder();
      this.decoder = null;
      this.waitingForKeyFrame = true;
      this.reportStatus(`屏幕帧解码失败，等待下一关键帧：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private renderFrame(frame: DecoderFrame): void {
    const currentCanvas = this.canvas;
    if (!currentCanvas || this.meshes.length === 0) {
      frame.close();
      return;
    }
    this.remoteFrameReceived = true;
    const width = frame.displayWidth ?? frame.codedWidth ?? currentCanvas.width;
    const height = frame.displayHeight ?? frame.codedHeight ?? currentCanvas.height;
    this.ensureCanvasSize(width, height);
    const canvas = this.canvas;
    const texture = this.texture;
    if (!canvas || !texture) {
      frame.close();
      return;
    }
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      frame.close();
      return;
    }
    ctx.drawImage(frame as unknown as CanvasImageSource, 0, 0, width, height);
    frame.close();
    texture.needsUpdate = true;
    writeContentAspect(this.meshes, width, height);
    this.reportStatus("LIVE");
  }

  /** WebGL storage is tied to texture dimensions; replace the texture instead of resizing its source canvas in place. */
  private ensureCanvasSize(width: number, height: number): void {
    const previousCanvas = this.canvas;
    const previousTexture = this.texture;
    if (this.meshes.length === 0 || !previousCanvas || !previousTexture) return;
    if (previousCanvas.width === width && previousCanvas.height === height) return;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;
    ctx.drawImage(previousCanvas, 0, 0, width, height);

    const texture = new THREE.CanvasTexture(canvas);
    this.canvas = canvas;
    this.texture = texture;
    applyScreenTexture(this.meshes, texture);
    writeContentAspect(this.meshes, width, height);
    previousTexture.dispose();
  }

  private reportStatus(status: string): void {
    if (status === this.lastStatus) return;
    this.lastStatus = status;
    this.onStatus?.(status);
  }

  private closeDecoder(): void {
    const decoder = this.decoder;
    if (!decoder || decoder.state === "closed") return;
    decoder.close();
  }
}
