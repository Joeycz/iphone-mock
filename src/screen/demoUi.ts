export type DemoUi = {
  canvas: HTMLCanvasElement;
  tick: (nowMs: number) => void;
};

/** Looping product-UI mock. Content only — no system chrome. */
export function createDemoUi(width = 1080, height = 2340): DemoUi {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("2d context unavailable");

  const cards = [
    { title: "Studio", color: "#6ea8ff" },
    { title: "Capture", color: "#34d399" },
    { title: "Review", color: "#f5b942" },
  ];

  const tick = (nowMs: number) => {
    const t = nowMs / 1000;
    ctx.fillStyle = "#10131a";
    ctx.fillRect(0, 0, width, height);

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#eef2f8";
    ctx.font = `700 ${Math.round(width * 0.14)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText(`${hh}:${mm}`, width / 2, height * 0.2);
    ctx.font = `500 ${Math.round(width * 0.05)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = "#9aa3b2";
    ctx.fillText(ss, width / 2, height * 0.27);

    const cardW = width - width * 0.16;
    const cardH = height * 0.12;
    const x = (width - cardW) / 2;
    cards.forEach((card, i) => {
      const y = height * 0.38 + i * (cardH + height * 0.03) + Math.sin(t * 1.15 + i) * 10;
      const r = Math.min(cardH * 0.22, 40);
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, r);
      ctx.fillStyle = card.color;
      ctx.fill();
      ctx.fillStyle = "#10131a";
      ctx.font = `600 ${Math.round(width * 0.055)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(card.title, width / 2, y + cardH / 2);
    });
  };

  tick(0);
  return { canvas, tick };
}
