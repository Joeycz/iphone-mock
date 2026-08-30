import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  extensionForMime,
  pickMime,
  startRecording,
} from "../src/studio/record/MediaRecorderController.ts";

function walkFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(p) : [p];
  });
}

class FakeTrack {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}

class FakeStream {
  constructor(readonly tracks: FakeTrack[]) {}
  getTracks() {
    return this.tracks;
  }
}

type RecOpts = { mimeType?: string; videoBitsPerSecond?: number };

class FakeMediaRecorder {
  static supported: string[] = [];
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported(t: string) {
    return FakeMediaRecorder.supported.includes(t);
  }

  state: "inactive" | "recording" = "inactive";
  mimeType: string;
  timeslice: number | undefined;
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  readonly options: RecOpts;
  readonly stream: FakeStream;

  constructor(stream: FakeStream, options: RecOpts = {}) {
    this.stream = stream;
    this.options = options;
    this.mimeType = options.mimeType ?? "";
    FakeMediaRecorder.instances.push(this);
  }

  start(timeslice?: number) {
    this.timeslice = timeslice;
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    this.ondataavailable?.({
      data: new Blob([new Uint8Array([1, 2, 3])], { type: this.mimeType || "video/mp4" }),
    });
    this.onstop?.();
  }
}

type Size2 = { x: number; y: number; set: (x: number, y: number) => Size2 };

type FakeRenderer = {
  getDrawingBufferSize: (target: Size2) => Size2;
  domElement: { captureStream: (fps: number) => FakeStream };
};

function makeRenderer(width = 1920, height = 1080) {
  const streams: FakeStream[] = [];
  const fpsList: number[] = [];
  const renderer: FakeRenderer = {
    getDrawingBufferSize: (target) => target.set(width, height),
    domElement: {
      captureStream: (fps: number) => {
        fpsList.push(fps);
        const stream = new FakeStream([new FakeTrack()]);
        streams.push(stream);
        return stream;
      },
    },
  };
  return { renderer, streams, fpsList };
}

describe("MediaRecorderController", () => {
  beforeEach(() => {
    FakeMediaRecorder.supported = [...FakeMediaRecorder.supported];
    FakeMediaRecorder.instances = [];
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("picks MIME in avc1/mp4-first order and never h264-in-webm", () => {
    FakeMediaRecorder.supported = [
      "video/webm;codecs=h264",
      "video/webm;codecs=vp8",
      "video/webm;codecs=vp9",
    ];
    expect(pickMime()).toBe("video/webm;codecs=vp9");

    FakeMediaRecorder.supported = ["video/mp4", "video/mp4;codecs=avc1", "video/mp4;codecs=avc1.42E01E"];
    expect(pickMime()).toBe("video/mp4;codecs=avc1.42E01E");

    FakeMediaRecorder.supported = ["video/webm;codecs=h264"];
    expect(pickMime()).toBe("");
  });

  it("maps mime to .mp4 vs .webm", () => {
    expect(extensionForMime("video/mp4;codecs=avc1.42E01E")).toBe(".mp4");
    expect(extensionForMime("video/mp4")).toBe(".mp4");
    expect(extensionForMime("video/webm;codecs=vp9")).toBe(".webm");
    expect(extensionForMime("")).toBe(".webm");
  });

  it("refuses a drawingBuffer that is not 1920x1080 before captureStream", () => {
    const { renderer, fpsList } = makeRenderer(1280, 720);
    expect(() => startRecording(renderer as never)).toThrow(/1280x720/);
    expect(fpsList).toEqual([]);
  });

  it("records 8 Mbps / 30 fps, recaptures per take, and stops tracks", async () => {
    FakeMediaRecorder.supported = ["video/mp4;codecs=avc1"];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("document", { hidden: true });
    const { renderer, streams, fpsList } = makeRenderer();

    const first = startRecording(renderer as never);
    const second = startRecording(renderer as never);
    expect(fpsList).toEqual([30, 30]);
    expect(streams).toHaveLength(2);
    expect(FakeMediaRecorder.instances).toHaveLength(2);
    expect(FakeMediaRecorder.instances[0]!.options.videoBitsPerSecond).toBe(8_000_000);
    expect(FakeMediaRecorder.instances[0]!.options.mimeType).toBe("video/mp4;codecs=avc1");
    expect(FakeMediaRecorder.instances[0]!.timeslice).toBe(1000);
    expect(warn).toHaveBeenCalledWith("录制时不要把棚标签切到后台");

    const blob = await first.stop();
    expect(blob.type).toMatch(/mp4|avc1/);
    expect(streams[0]!.tracks[0]!.stopped).toBe(true);
    expect(streams[1]!.tracks[0]!.stopped).toBe(false);

    await second.stop();
    expect(streams[1]!.tracks[0]!.stopped).toBe(true);
  });

  it("stops capture tracks if MediaRecorder constructor throws", () => {
    FakeMediaRecorder.supported = ["video/webm;codecs=vp8"];
    class Boom {
      static isTypeSupported(t: string) {
        return FakeMediaRecorder.isTypeSupported(t);
      }
      constructor() {
        throw new Error("NotSupportedError");
      }
    }
    vi.stubGlobal("MediaRecorder", Boom);
    const { renderer, streams } = makeRenderer();
    expect(() => startRecording(renderer as never)).toThrow(/NotSupportedError/);
    expect(streams[0]!.tracks[0]!.stopped).toBe(true);
  });

  it("stops capture tracks if MediaRecorder.start throws", () => {
    FakeMediaRecorder.supported = ["video/webm;codecs=vp8"];
    class StartBoom extends FakeMediaRecorder {
      static isTypeSupported(t: string) {
        return FakeMediaRecorder.isTypeSupported(t);
      }
      start(): void {
        throw new Error("start failed");
      }
    }
    vi.stubGlobal("MediaRecorder", StartBoom);
    const { renderer, streams } = makeRenderer();
    expect(() => startRecording(renderer as never)).toThrow(/start failed/);
    expect(streams[0]!.tracks[0]!.stopped).toBe(true);
  });

  it("rejects on encoder error, stops tracks, and does not hang", async () => {
    FakeMediaRecorder.supported = ["video/mp4;codecs=avc1"];
    class ErrRec extends FakeMediaRecorder {
      static isTypeSupported(t: string) {
        return FakeMediaRecorder.isTypeSupported(t);
      }
      stop() {
        this.state = "inactive";
        this.onerror?.({ error: new Error("encoder") } as unknown as Event);
      }
    }
    vi.stubGlobal("MediaRecorder", ErrRec);
    const { renderer, streams } = makeRenderer();
    const session = startRecording(renderer as never);
    await expect(session.stop()).rejects.toThrow(/encoder/);
    expect(streams[0]!.tracks[0]!.stopped).toBe(true);
  });

  it("stops tracks if rec.stop throws and onstop never fires", async () => {
    vi.useFakeTimers();
    FakeMediaRecorder.supported = ["video/webm;codecs=vp8"];
    class StopBoom extends FakeMediaRecorder {
      static isTypeSupported(t: string) {
        return FakeMediaRecorder.isTypeSupported(t);
      }
      stop() {
        throw new Error("InvalidStateError");
      }
    }
    vi.stubGlobal("MediaRecorder", StopBoom);
    const { renderer, streams } = makeRenderer();
    const session = startRecording(renderer as never);
    const pending = session.stop();
    const expectReject = expect(pending).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(5_000);
    await expectReject;
    expect(streams[0]!.tracks[0]!.stopped).toBe(true);
  });

  it("types unknown recordings as webm not mp4", async () => {
    FakeMediaRecorder.supported = [];
    const { renderer } = makeRenderer();
    const session = startRecording(renderer as never);
    const blob = await session.stop();
    expect(blob.type).toMatch(/webm/);
    expect(extensionForMime(blob.type)).toBe(".webm");
  });
});

describe("recording constraints", () => {
  it("locks MIME order, drawingBuffer reads, and no ffmpeg / h264-webm / getContext", () => {
    const controller = readFileSync(
      join(process.cwd(), "src/studio/record/MediaRecorderController.ts"),
      "utf8",
    );
    const quoted = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
    ];
    let last = -1;
    for (const t of quoted) {
      const i = controller.indexOf(`"${t}"`);
      expect(i, t).toBeGreaterThan(last);
      last = i;
    }
    expect(controller).not.toMatch(/"video\/webm;codecs=h264"/);
    expect(controller).toMatch(/getDrawingBufferSize/);
    expect(controller).not.toMatch(/canvas\.getContext/);
    expect(controller).toMatch(/8_000_000/);
    expect(controller).toMatch(/captureStream\(fps\)/);
    expect(controller).toMatch(/document\.hidden/);
    expect(controller).toMatch(/onerror/);
    expect(controller).toMatch(/finally/);
    expect(controller).toMatch(/video\/webm/);

    const bar = readFileSync(join(process.cwd(), "src/studio/hud/RecordBar.tsx"), "utf8");
    expect(bar).toMatch(/extensionForMime/);
    expect(bar).toMatch(/a\.download/);
    expect(bar).toMatch(/appendChild/);
    expect(bar).toMatch(/setTimeout/);
    expect(bar).toMatch(/revokeObjectURL/);
    expect(bar).toMatch(/blob\.size/);
    expect(bar).toMatch(/finished\.catch/);
    expect(bar).toMatch(/useThree/);
    expect(controller).toMatch(/\.mp4/);
    expect(controller).toMatch(/\.webm/);
    expect(bar).toMatch(/录制时不要把棚标签切到后台/);
    expect(bar).not.toMatch(/Home Indicator/i);
    expect(bar).not.toMatch(/statusBar/i);
    expect(bar).not.toMatch(/safe-?area/i);

    const canvasSrc = readFileSync(join(process.cwd(), "src/studio/StudioCanvas.tsx"), "utf8");
    const canvasBlock = canvasSrc.slice(canvasSrc.indexOf("<Canvas"), canvasSrc.indexOf("</Canvas>"));
    expect(canvasBlock).toMatch(/onGl=\{onGl\}/);
    expect(canvasSrc).toMatch(/<RecordGlBridge/);
    expect(canvasSrc.slice(canvasSrc.indexOf("</Canvas>"))).toMatch(/<RecordBar/);

    const roots = [join(process.cwd(), "src"), join(process.cwd(), "scripts")];
    for (const root of roots) {
      for (const file of walkFiles(root)) {
        const src = readFileSync(file, "utf8");
        expect(src, file).not.toMatch(/\bffmpeg\b/);
        const rel = file.replaceAll("\\", "/");
        if (!rel.endsWith("/CaptureDriver.ts")) {
          expect(src, file).not.toMatch(/getDisplayMedia/);
        }
      }
    }
  });
});
