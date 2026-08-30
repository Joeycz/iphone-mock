/** ~96 CSS px hand-drawn phone. Tilt from raw beta/gamma; no three.js. */

export const POSE_GLYPH_CSS = 96;

export type GlyphEuler = {
  beta: number;
  gamma: number;
};

function pathRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function sizePoseGlyphCanvas(canvas: HTMLCanvasElement, css = POSE_GLYPH_CSS): number {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = `${css}px`;
  canvas.style.height = `${css}px`;
  canvas.width = Math.round(css * dpr);
  canvas.height = Math.round(css * dpr);
  return dpr;
}

export function drawPoseGlyph(
  ctx: CanvasRenderingContext2D,
  sample: GlyphEuler,
  css = POSE_GLYPH_CSS,
): void {
  const dpr = ctx.canvas.width / css;
  const gamma = Number.isFinite(sample.gamma) ? sample.gamma : 0;
  const beta = Number.isFinite(sample.beta) ? sample.beta : 90;
  const rad = (gamma * Math.PI) / 180;
  // beta=90 upright → full height; beta=0 flat → squash (2D stand-in for pitch)
  const sy = Math.max(0.22, Math.abs(Math.cos(((beta - 90) * Math.PI) / 180)));
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = css / 2;
  const cy = css / 2;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, css, css);

  ctx.setTransform(dpr * cos, dpr * sin, dpr * -sin * sy, dpr * cos * sy, dpr * cx, dpr * cy);

  const w = 40;
  const h = 72;
  pathRoundRect(ctx, -w / 2, -h / 2, w, h, 8);
  ctx.fillStyle = "#3a3d42";
  ctx.fill();
  ctx.strokeStyle = "#d0d4d8";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  pathRoundRect(ctx, -w / 2 + 3.2, -h / 2 + 7, w - 6.4, h - 14, 5);
  ctx.fillStyle = "#111318";
  ctx.fill();

  // Dynamic Island capsule at the top of the screen
  pathRoundRect(ctx, -7, -h / 2 + 10, 14, 4.2, 2.1);
  ctx.fillStyle = "#000";
  ctx.fill();
}
