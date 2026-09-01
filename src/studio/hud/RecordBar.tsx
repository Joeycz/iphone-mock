import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WebGLRenderer } from "three";
import {
  extensionForMime,
  pickMime,
  startRecording,
  type RecordingSession,
} from "../record/MediaRecorderController";

/** Reports the R3F renderer so recording never calls canvas.getContext. */
export function RecordGlBridge({ onGl }: { onGl: (gl: WebGLRenderer) => void }) {
  const gl = useThree((s) => s.gl);
  const onGlRef = useRef(onGl);
  onGlRef.current = onGl;
  useLayoutEffect(() => {
    onGlRef.current(gl);
  }, [gl]);
  return null;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function downloadBlob(blob: Blob, mime: string): string {
  if (blob.size === 0) throw new Error("empty recording");
  const ext = extensionForMime(mime || blob.type);
  const name = `iphone-mock-${stamp()}${ext}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  return name;
}

export function RecordBar({ renderer }: { renderer: WebGLRenderer | null }) {
  const sessionRef = useRef<RecordingSession | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mime, setMime] = useState(() =>
    typeof MediaRecorder === "undefined" ? "" : pickMime(),
  );
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(
    () => typeof document !== "undefined" && document.hidden,
  );
  const [lastName, setLastName] = useState<string | null>(null);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    return () => {
      void sessionRef.current?.stop();
      sessionRef.current = null;
    };
  }, []);

  const start = () => {
    if (!renderer || sessionRef.current || busy) return;
    setError(null);
    try {
      const session = startRecording(renderer);
      sessionRef.current = session;
      setMime(session.mimeType || pickMime());
      setRecording(true);
      void session.finished.catch((err: unknown) => {
        if (sessionRef.current !== session) return;
        sessionRef.current = null;
        setRecording(false);
        setBusy(false);
        setError(err instanceof Error ? err.message : String(err));
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const stop = async () => {
    const session = sessionRef.current;
    if (!session || busy) return;
    setBusy(true);
    try {
      const blob = await session.stop();
      const mimeType = blob.type || session.mimeType;
      setMime(mimeType);
      if (blob.size === 0) setError("empty recording");
      else setLastName(downloadBlob(blob, mimeType));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      sessionRef.current = null;
      setRecording(false);
      setBusy(false);
    }
  };

  const warnHidden = hidden && recording;

  return (
    <div className={warnHidden ? "record-bar record-bar--warn" : "record-bar"}>
      <div className="record-bar__status">
        <span className="record-bar__signal" />
        <span className="record-bar__title">RECORD</span>
        <span className="record-bar__state">{recording ? "CAPTURING" : "READY"}</span>
      </div>
      <div className="record-bar__mime">{mime || "encoding —"}</div>
      <button
        className="button button--record"
        type="button"
        data-recording={recording ? "true" : "false"}
        disabled={!renderer || busy}
        onClick={() => {
          if (recording) void stop();
          else start();
        }}
      >
        {recording ? "Stop" : "Start"}
      </button>
      <p className="record-bar__hint record-bar__hint--static">录制时不要把棚标签切到后台 · 目标 1080p · 30 fps</p>
      {warnHidden ? <p className="record-bar__hint">棚标签已切到后台，captureStream 会停帧</p> : null}
      {lastName ? <div className="record-bar__mime">{lastName}</div> : null}
      {error ? <p className="record-bar__hint">{error}</p> : null}
    </div>
  );
}
