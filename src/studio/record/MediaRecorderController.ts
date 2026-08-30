import { Vector2, type WebGLRenderer } from "three";

const _drawingBuffer = new Vector2();

// Chrome lies about h264-in-webm (matroska container); it is never a candidate.
const CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
];

export function pickMime(): string {
  return CANDIDATES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export function extensionForMime(mime: string): ".mp4" | ".webm" {
  return /webm/i.test(mime) ? ".webm" : ".mp4";
}

export type RecordingSession = {
  stop: () => Promise<Blob>;
  mimeType: string;
};

export function startRecording(renderer: WebGLRenderer, fps = 30): RecordingSession {
  // r170 dropped renderer.drawingBufferWidth/Height; getDrawingBufferSize is the same buffer.
  const { x: w, y: h } = renderer.getDrawingBufferSize(_drawingBuffer);
  if (w !== 1920 || h !== 1080) {
    throw new Error(`drawingBuffer ${w}x${h} != 1920x1080`);
  }
  if (typeof document !== "undefined" && document.hidden) {
    console.warn("录制时不要把棚标签切到后台");
  }
  const canvas = renderer.domElement;
  const stream = canvas.captureStream(fps); // hint; WebGL may still follow rAF. Don't background the studio tab.
  const mimeType = pickMime();
  const rec = new MediaRecorder(stream, {
    mimeType: mimeType || undefined,
    videoBitsPerSecond: 8_000_000,
  });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const done = new Promise<Blob>((resolve) => {
    rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || mimeType || "video/mp4" }));
  });
  rec.start(1000);
  return {
    stop: async () => {
      if (rec.state !== "inactive") rec.stop();
      const blob = await done;
      // Stop only this take's tracks; the next startRecording must captureStream again.
      stream.getTracks().forEach((t) => t.stop());
      return blob;
    },
    mimeType: rec.mimeType,
  };
}
