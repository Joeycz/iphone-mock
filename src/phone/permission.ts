export async function requestOrientationPermission(): Promise<"granted" | "denied" | "unsupported"> {
  const DOE = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<"granted" | "denied">;
  };
  if (typeof DOE === "undefined") return "unsupported";
  if (typeof DOE.requestPermission === "function") {
    try {
      return await DOE.requestPermission();
    } catch {
      return "denied";
    }
  }
  return "granted"; // Android Chrome 等：无此 API 即视为可监听
}
