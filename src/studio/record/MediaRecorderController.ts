import { Vector2, type WebGLRenderer } from "three";

const _drawingBuffer = new Vector2();
const STOP_TIMEOUT_MS = 5_000;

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
  return /mp4|avc1/i.test(mime) ? ".mp4" : ".webm";
}

export type RecordingSession = {
  stop: () => Promise<Blob>;
  mimeType: string;
  finished: Promise<Blob>;
};

function recorderError(ev: Event): Error {
  const err = "error" in ev ? (ev as { error: unknown }).error : undefined;
  if (err instanceof Error) return err;
  return new Error(err ? String(err) : "MediaRecorder error");
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("MediaRecorder stop timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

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
  try {
    const mimeType = pickMime();
    const rec = new MediaRecorder(stream, {
      mimeType: mimeType || undefined,
      videoBitsPerSecond: 8_000_000,
    });
    const chunks: BlobPart[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };

    let settled = false;
    let error: Error | null = null;
    const stopTracks = () => {
      stream.getTracks().forEach((t) => t.stop());
    };
    const done = new Promise<Blob>((resolve, reject) => {
      rec.onerror = (ev) => {
        error = recorderError(ev);
        try {
          if (rec.state !== "inactive") rec.stop();
        } catch {
          /* already inactive */
        }
        stopTracks();
        if (settled) return;
        settled = true;
        reject(error);
      };
      rec.onstop = () => {
        if (settled) return;
        settled = true;
        if (error) {
          reject(error);
          return;
        }
        resolve(new Blob(chunks, { type: rec.mimeType || mimeType || "video/webm" }));
      };
    });

    rec.start(1000);
    return {
      finished: done,
      mimeType: rec.mimeType,
      stop: async () => {
        try {
          if (rec.state !== "inactive") rec.stop();
        } catch {
          /* InvalidStateError if it raced to inactive */
        }
        try {
          return await withTimeout(done, STOP_TIMEOUT_MS);
        } finally {
          stopTracks();
        }
      },
    };
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    throw err;
  }
}
