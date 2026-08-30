import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { connectPhoneSocket, type PhoneConnection } from "../net/phoneSocket";

function readPhoneRoomId(): string {
  return new URLSearchParams(location.search).get("room") ?? "";
}

function CompanionApp() {
  const [roomId, setRoomId] = useState(readPhoneRoomId);
  const [force, setForce] = useState(
    () => new URLSearchParams(location.search).get("force") === "1",
  );
  const [status, setStatus] = useState("disconnected");
  const [studioConnected, setStudioConnected] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const [sent, setSent] = useState(0);
  const connRef = useRef<PhoneConnection | null>(null);
  const genRef = useRef(0);

  useEffect(() => () => connRef.current?.close(), []);

  const connect = () => {
    connRef.current?.close();
    const gen = ++genRef.current;
    setStatus("connecting");
    connRef.current = connectPhoneSocket(
      roomId,
      {
        onHelloOk: (msg) => {
          if (gen !== genRef.current) return;
          setStatus("hello_ok");
          setStudioConnected(msg.studioConnected);
          setPhoneConnected(msg.phoneConnected);
        },
        onHelloReject: (msg) => {
          if (gen !== genRef.current) return;
          setStatus(`reject:${msg.reason}`);
          setPhoneConnected(false);
        },
        onRoom: (msg) => {
          if (gen !== genRef.current) return;
          setStudioConnected(msg.studioConnected);
          setPhoneConnected(msg.phoneConnected);
        },
        onClose: () => {
          if (gen !== genRef.current) return;
          setStatus((s) => (s.startsWith("reject:") ? s : "disconnected"));
          setStudioConnected(false);
          setPhoneConnected(false);
        },
      },
      force,
    );
  };

  const sendFake = () => {
    connRef.current?.sendFakePose();
    setSent((n) => n + 1);
  };

  return (
    <main style={{ fontFamily: "sans-serif", padding: 16, maxWidth: 640 }}>
      <h1>iphone-mock companion</h1>
      <p>Placeholder signaling UI. Motion permission and pairing come in later PRs. No 3D on this page.</p>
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
        <button type="button" onClick={sendFake}>
          Send fake pose
        </button>
      </p>
      <p>status: {status}</p>
      <p>{studioConnected ? "正在发送" : "棚未连接"}</p>
      <p>
        studioConnected: {String(studioConnected)} / phoneConnected: {String(phoneConnected)}
      </p>
      <p>fake poses sent: {sent}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CompanionApp />
  </StrictMode>,
);
