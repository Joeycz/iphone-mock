export type StatsHudProps = {
  studioConnected: boolean;
  phoneConnected: boolean;
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  orient: number | null;
  poseHz: number;
  status: string;
};

function fmt(n: number | null): string {
  return n === null ? "—" : n.toFixed(1);
}

export function StatsHud({
  studioConnected,
  phoneConnected,
  alpha,
  beta,
  gamma,
  orient,
  poseHz,
  status,
}: StatsHudProps) {
  const hzWarn = phoneConnected && poseHz < 15;
  return (
    <aside
      style={{
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 13,
        lineHeight: 1.45,
        marginTop: 16,
        padding: 12,
        background: "#111",
        color: "#eee",
        maxWidth: 420,
      }}
    >
      <div>status {status === "replaced" ? "被替换" : status}</div>
      <div>studioConnected {String(studioConnected)}</div>
      <div>phoneConnected {String(phoneConnected)}</div>
      <div>
        α {fmt(alpha)}　β {fmt(beta)}　γ {fmt(gamma)}　orient {fmt(orient)}
      </div>
      <div style={{ color: hzWarn ? "#e6b422" : undefined }}>poseHz {poseHz.toFixed(0)}</div>
    </aside>
  );
}
