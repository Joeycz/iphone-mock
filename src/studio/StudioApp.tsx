import { useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { connectStudioSocket } from "../net/studioSocket";
import { PairingPanel } from "./hud/PairingPanel";
import { StatsHud } from "./hud/StatsHud";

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

type PoseHud = {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  orient: number | null;
  poseHz: number;
};

const EMPTY_HUD: PoseHud = { alpha: null, beta: null, gamma: null, orient: null, poseHz: 0 };

export function StudioApp() {
  const [roomId] = useState(readStudioRoomId);
  const [status, setStatus] = useState("connecting");
  const [studioConnected, setStudioConnected] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const [hud, setHud] = useState<PoseHud>(EMPTY_HUD);

  const poseRef = useRef({
    alpha: 0,
    beta: 0,
    gamma: 0,
    orient: 0,
    has: false,
    times: [] as number[],
  });

  useEffect(() => {
    try {
      sessionStorage.setItem("roomId", roomId);
    } catch {
      /* ignore */
    }
  }, [roomId]);

  useEffect(() => {
    // force=1 so a refresh reclaims the studio slot in the same sessionStorage room.
    const conn = connectStudioSocket(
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
        onPose: (msg) => {
          const now = performance.now();
          const p = poseRef.current;
          p.alpha = msg.alpha;
          p.beta = msg.beta;
          p.gamma = msg.gamma;
          p.orient = msg.orient;
          p.has = true;
          p.times.push(now);
          while (p.times.length && p.times[0]! < now - 1000) p.times.shift();
        },
        onClose: () => {
          setStatus((s) => (s.startsWith("reject:") ? s : "disconnected"));
          setStudioConnected(false);
          setPhoneConnected(false);
        },
      },
      true,
    );
    return () => conn.close();
  }, [roomId]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const p = poseRef.current;
      const now = performance.now();
      while (p.times.length && p.times[0]! < now - 1000) p.times.shift();
      setHud({
        alpha: p.has ? p.alpha : null,
        beta: p.has ? p.beta : null,
        gamma: p.has ? p.gamma : null,
        orient: p.has ? p.orient : null,
        poseHz: p.times.length,
      });
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  return (
    <main style={{ fontFamily: "sans-serif", padding: 16 }}>
      <h1>iphone-mock studio</h1>
      <PairingPanel roomId={roomId} />
      <StatsHud
        studioConnected={studioConnected}
        phoneConnected={phoneConnected}
        alpha={hud.alpha}
        beta={hud.beta}
        gamma={hud.gamma}
        orient={hud.orient}
        poseHz={hud.poseHz}
        status={status}
      />
    </main>
  );
}
