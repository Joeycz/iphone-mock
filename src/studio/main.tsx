import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { nanoid } from "nanoid";
import { connectStudioSocket, type StudioConnection } from "../net/studioSocket";
import type { PoseMessage } from "../protocol/messages";

function readStudioRoomId(): string {
  try {
    const existing = sessionStorage.getItem("roomId");
    if (existing) return existing;
    const id = nanoid(12);
    sessionStorage.setItem("roomId", id);
    return id;
  } catch {
    return nanoid(12);
  }
}

function StudioApp() {
  const [roomId, setRoomId] = useState(readStudioRoomId);
  const [force, setForce] = useState(false);
  const [status, setStatus] = useState("disconnected");
  const [studioConnected, setStudioConnected] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const [lastPose, setLastPose] = useState<PoseMessage | null>(null);
  const connRef = useRef<StudioConnection | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem("roomId", roomId);
    } catch {
      /* ignore */
    }
  }, [roomId]);

  useEffect(() => () => connRef.current?.close(), []);

  const connect = () => {
    connRef.current?.close();
    setLastPose(null);
    setStatus("connecting");
    connRef.current = connectStudioSocket(
      roomId,
      {
        onHelloOk: (msg) => {
          setStatus("hello_ok");
          setStudioConnected(msg.studioConnected);
          setPhoneConnected(msg.phoneConnected);
        },
        onHelloReject: (msg) => {
          setStatus(`reject:${msg.reason}`);
          setStudioConnected(false);
        },
        onRoom: (msg) => {
          setStudioConnected(msg.studioConnected);
          setPhoneConnected(msg.phoneConnected);
        },
        onPose: setLastPose,
        onClose: () => {
          setStatus("disconnected");
          setStudioConnected(false);
          setPhoneConnected(false);
        },
      },
      force,
    );
  };

  return (
    <main style={{ fontFamily: "sans-serif", padding: 16, maxWidth: 640 }}>
      <h1>iphone-mock studio</h1>
      <p>Placeholder signaling UI. QR, gyro, and 3D come in later PRs.</p>
      <p>
        <label>
          roomId{" "}
          <input value={roomId} onChange={(e) => setRoomId(e.target.value)} size={16} />
        </label>
      </p>
      <p>
        <label>
          <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />{" "}
          force=1
        </label>
      </p>
      <p>
        <button type="button" onClick={connect}>
          Connect
        </button>{" "}
        <button type="button" onClick={() => connRef.current?.sendFakePose()}>
          Send fake pose
        </button>{" "}
        <a href={`/phone.html?room=${encodeURIComponent(roomId)}`} target="_blank" rel="noreferrer">
          Open phone tab
        </a>
      </p>
      <p>status: {status}</p>
      <p>
        studioConnected: {String(studioConnected)} / phoneConnected: {String(phoneConnected)}
      </p>
      <pre>{lastPose ? JSON.stringify(lastPose, null, 2) : "no pose yet"}</pre>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StudioApp />
  </StrictMode>,
);
