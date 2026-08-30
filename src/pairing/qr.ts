import QRCode from "qrcode";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "[::1]"]);

/** iPhone cannot reach the Mac's loopback; QR must never encode it. */
export function isLoopbackHost(host: string): boolean {
  return LOOPBACK.has(host.trim().toLowerCase());
}

export function phoneUrl(lanHost: string, roomId: string, port = 5173): string {
  const host = lanHost.trim();
  if (!host || isLoopbackHost(host)) {
    throw new Error(`phoneUrl host must be a LAN address, not ${host || "(empty)"}`);
  }
  return `https://${host}:${port}/phone.html?room=${encodeURIComponent(roomId)}`;
}

export function caPageUrl(lanHost: string, port = 5174): string {
  const host = lanHost.trim();
  if (!host || isLoopbackHost(host)) {
    throw new Error(`caPageUrl host must be a LAN address, not ${host || "(empty)"}`);
  }
  return `http://${host}:${port}/`;
}

export async function drawQr(
  canvas: HTMLCanvasElement,
  text: string,
  width = 192,
  isStale?: () => boolean,
): Promise<void> {
  const scratch = document.createElement("canvas");
  await QRCode.toCanvas(scratch, text, {
    width,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#111111", light: "#ffffff" },
  });
  if (isStale?.()) return;
  canvas.width = scratch.width;
  canvas.height = scratch.height;
  const ctx = canvas.getContext("2d");
  if (ctx) ctx.drawImage(scratch, 0, 0);
}
