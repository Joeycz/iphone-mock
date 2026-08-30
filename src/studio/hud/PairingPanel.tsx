import { useEffect, useMemo, useRef, useState } from "react";
import { caPageUrl, drawQr, isLoopbackHost, phoneUrl } from "../../pairing/qr";

const CA_DONE_KEY = "iphone-mock.caInstalled";
const LAN_HOST_KEY = "iphone-mock.lanHost";

type LanJson = { ips: string[]; picked: string; caOk: boolean; caError: string | null };

function parseLan(data: unknown): LanJson {
  if (typeof data !== "object" || data === null) {
    return { ips: [], picked: "", caOk: true, caError: null };
  }
  const rec = data as Record<string, unknown>;
  const ips = Array.isArray(rec.ips)
    ? rec.ips.filter((ip): ip is string => typeof ip === "string" && !isLoopbackHost(ip))
    : [];
  const picked = typeof rec.picked === "string" && ips.includes(rec.picked) ? rec.picked : (ips[0] ?? "");
  const caOk = rec.caOk !== false;
  const caError = typeof rec.caError === "string" ? rec.caError : null;
  return { ips, picked, caOk, caError };
}

function readCaDone(): boolean {
  try {
    return localStorage.getItem(CA_DONE_KEY) === "1";
  } catch {
    return false;
  }
}

export function PairingPanel({ roomId }: { roomId: string }) {
  const [lan, setLan] = useState<LanJson | null>(null);
  const [host, setHost] = useState("");
  const [caDone, setCaDone] = useState(readCaDone);
  const phoneQrRef = useRef<HTMLCanvasElement>(null);
  const caQrRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void fetch("/__iphone-mock/lan.json")
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error("lan.json"))))
        .then((data: unknown) => {
          if (cancelled) return;
          const parsed = parseLan(data);
          setLan(parsed);
          setHost((current) => {
            if (current && parsed.ips.includes(current)) return current;
            let saved = "";
            try {
              saved = localStorage.getItem(LAN_HOST_KEY) ?? "";
            } catch {
              saved = "";
            }
            return parsed.ips.includes(saved) ? saved : parsed.picked;
          });
        })
        .catch(() => {
          if (!cancelled) setLan({ ips: [], picked: "", caOk: true, caError: null });
        });
    };
    load();
    // Bind errors land on the next tick; refetch so PairingPanel can show :5174 failure.
    const t1 = window.setTimeout(load, 300);
    const t2 = window.setTimeout(load, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    if (!host) return;
    try {
      localStorage.setItem(LAN_HOST_KEY, host);
    } catch {
      /* ignore */
    }
  }, [host]);

  const urls = useMemo(() => {
    if (!host || !roomId) return { phone: null as string | null, ca: null as string | null };
    try {
      return { phone: phoneUrl(host, roomId), ca: caPageUrl(host) };
    } catch {
      return { phone: null, ca: null };
    }
  }, [host, roomId]);

  useEffect(() => {
    const canvas = phoneQrRef.current;
    if (!canvas || !urls.phone) return;
    let cancelled = false;
    void drawQr(canvas, urls.phone, 192, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [urls.phone]);

  useEffect(() => {
    const canvas = caQrRef.current;
    if (!canvas || !urls.ca || caDone) return;
    let cancelled = false;
    void drawQr(canvas, urls.ca, 192, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [urls.ca, caDone]);

  const markCaDone = (done: boolean) => {
    setCaDone(done);
    try {
      localStorage.setItem(CA_DONE_KEY, done ? "1" : "0");
    } catch {
      /* ignore */
    }
  };

  const pageHost = typeof location !== "undefined" ? location.hostname : "";
  const pageHostMissingFromSan =
    Boolean(lan && pageHost && !isLoopbackHost(pageHost) && !lan.ips.includes(pageHost));
  const selectedMissingFromSan = Boolean(lan && host && !lan.ips.includes(host));
  const httpsOk = typeof location === "undefined" || location.protocol === "https:";

  return (
    <section style={{ fontFamily: "sans-serif", maxWidth: 720 }}>
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <label>
          LAN IP{" "}
          {lan && lan.ips.length > 1 ? (
            <select value={host} onChange={(e) => setHost(e.target.value)}>
              {lan.ips.map((ip) => (
                <option key={ip} value={ip}>
                  {ip}
                </option>
              ))}
            </select>
          ) : (
            <code>{host || "—"}</code>
          )}
        </label>
        <span>
          roomId <code>{roomId}</code>
        </span>
      </div>

      {!lan ? <p>正在读取局域网地址…</p> : null}
      {lan && lan.ips.length === 0 ? (
        <p>
          未发现局域网 IPv4。请用 USB 网络共享或同一 Wi-Fi，然后运行 <code>npm run certs</code>
          。二维码不会使用 localhost。
        </p>
      ) : null}

      {selectedMissingFromSan || pageHostMissingFromSan ? (
        <p>
          当前 IP 不在证书 SAN 中。请运行 <code>npm run certs</code> 并硬刷新。
        </p>
      ) : null}
      {!httpsOk ? <p>当前页不是 HTTPS，iOS 无法授权陀螺仪；也勿把 https 页连到 ws://。</p> : null}
      {lan && !lan.caOk ? (
        <p>
          CA 下载站 HTTP :5174 未能启动
          {lan.caError ? `（${lan.caError}）` : ""}
          。请关掉占用该端口的进程后重启 <code>npm run dev</code>。
        </p>
      ) : null}

      {!caDone ? (
        <div style={{ border: "1px solid #ccc", padding: 12, marginBottom: 16 }}>
          <h2 style={{ marginTop: 0 }}>安装开发证书（首次）</h2>
          <ol>
            <li>
              用 iPhone 扫下面的 <strong>HTTP</strong> 码，打开 <code>{urls.ca ?? "http://$LAN:5174/"}</code>
              ，下载 <code>mkcert-rootCA.cer</code>。
            </li>
            <li>设置 → 已下载描述文件 → 安装。</li>
            <li>设置 → 通用 → 关于本机 → 证书信任设置 → 打开完全信任。</li>
            <li>再扫右侧/下方的 HTTPS 伴侣码，点「启用运动传感器」。若弹出「本地网络」必须允许。</li>
          </ol>
          <canvas ref={caQrRef} width={192} height={192} style={{ width: 192, height: 192 }} />
          <p>
            <button type="button" onClick={() => markCaDone(true)}>
              我已装过 CA
            </button>
          </p>
        </div>
      ) : (
        <p>
          <button type="button" onClick={() => markCaDone(false)}>
            重新显示 CA 向导
          </button>
        </p>
      )}

      <div>
        <h2>伴侣页二维码</h2>
        {urls.phone ? (
          <>
            <canvas ref={phoneQrRef} width={192} height={192} style={{ width: 192, height: 192 }} />
            <p>
              <code style={{ wordBreak: "break-all" }}>{urls.phone}</code>
              <button
                type="button"
                style={{ marginLeft: 8 }}
                onClick={() => {
                  if (urls.phone) void navigator.clipboard.writeText(urls.phone);
                }}
              >
                复制
              </button>
            </p>
          </>
        ) : (
          <p>没有可用的局域网地址，无法生成二维码（不会回退到 localhost）。</p>
        )}
        <p>Safari 打开后点「启用运动传感器」。请按你想要的起始握持拿好，回到电脑点校准。</p>
        <p>
          Safari 一离开前台姿态就会停。要边用任意 App 边转 3D：Xcode 打开{" "}
          <code>ios/Companion</code>，装到 iPhone，把上面这条 URL 贴进原生伴侣再连接。
        </p>
      </div>

      <details>
        <summary>连接失败诊断</summary>
        <ul>
          <li>证书 SAN 不含当前 IP → <code>npm run certs</code> + 硬刷新。</li>
          <li>描述文件已装但未打开「完全信任」。</li>
          <li>iOS 14+ 本地网络权限被拒（设置里给 Safari / 该页打开）。</li>
          <li>macOS 应用防火墙拦截 Node（系统设置 → 网络 → 防火墙）。</li>
          <li>iCloud 专用代理 / Private Relay、公司 VPN 把 LAN 流量带走。</li>
          <li>AP 隔离 / 访客网络。</li>
          <li>QR 含 localhost → 本页 bug，请报。</li>
          <li>混合内容：https 页 + <code>ws://</code>。</li>
          <li>伴侣页 <code>studioConnected=false</code>：服务端丢弃姿态。</li>
        </ul>
      </details>
    </section>
  );
}
