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
    const stored = localStorage.getItem(CA_DONE_KEY);
    return stored === null || stored === "1";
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
    <section className="pairing-panel">
      <div className="pairing-panel__meta">
        <label className="pairing-panel__field">
          <span className="pairing-panel__field-label">LAN IP</span>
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
        <span className="pairing-panel__field">
          <span className="pairing-panel__field-label">ROOM</span>
          <code>{roomId}</code>
        </span>
      </div>

      {!lan ? <p className="pairing-panel__message pairing-panel__message--info">正在读取局域网地址…</p> : null}
      {lan && lan.ips.length === 0 ? (
        <p className="pairing-panel__message pairing-panel__message--warn">
          未发现局域网 IPv4。请用 USB 网络共享或同一 Wi-Fi，然后运行 <code>npm run certs</code>
          。二维码不会使用 localhost。
        </p>
      ) : null}

      {selectedMissingFromSan || pageHostMissingFromSan ? (
        <p className="pairing-panel__message pairing-panel__message--warn">
          当前 IP 不在证书 SAN 中。请运行 <code>npm run certs</code> 并硬刷新。
        </p>
      ) : null}
      {!httpsOk ? <p className="pairing-panel__message pairing-panel__message--warn">当前页不是 HTTPS，iOS 无法授权陀螺仪；也勿把 https 页连到 ws://。</p> : null}
      {lan && !lan.caOk ? (
        <p className="pairing-panel__message pairing-panel__message--warn">
          CA 下载站 HTTP :5174 未能启动
          {lan.caError ? `（${lan.caError}）` : ""}
          。请关掉占用该端口的进程后重启 <code>npm run dev</code>。
        </p>
      ) : null}

      {!caDone ? (
        <div className="pairing-panel__onboarding">
          <div className="pairing-panel__section-head">
            <div>
              <div className="eyebrow">OPTIONAL · SAFARI FALLBACK</div>
              <h2>浏览器伴侣证书</h2>
            </div>
            <span className="pairing-panel__tag">A · CERTIFICATE</span>
          </div>
          <div className="pairing-panel__onboarding-body">
            <canvas className="pairing-panel__qr pairing-panel__qr--small" ref={caQrRef} width={192} height={192} aria-label="开发证书二维码" />
            <ol>
            <li>仅使用 Safari 伴侣页时，扫描 HTTP 码下载 <code>mkcert-rootCA.cer</code>。</li>
              <li>安装描述文件，并打开「完全信任」。</li>
              <li>再扫描右侧的伴侣码。</li>
            </ol>
          </div>
          <button className="button button--secondary pairing-panel__confirm" type="button" onClick={() => markCaDone(true)}>
            我已安装 / 跳过
          </button>
        </div>
      ) : (
        <div className="pairing-panel__trusted">
          <span className="status-dot status-dot--live" />
          <span>原生 App 主路径无需安装 CA</span>
          <button className="button-link" type="button" onClick={() => markCaDone(false)}>
            显示 Safari 向导
          </button>
        </div>
      )}

      <div className="pairing-panel__phone">
        <div className="pairing-panel__section-head">
          <div>
            <div className="eyebrow">SECOND STEP</div>
            <h2>连接 iPhone</h2>
          </div>
          <span className="pairing-panel__tag pairing-panel__tag--accent">B · MOTION LINK</span>
        </div>
        {urls.phone ? (
          <div className="pairing-panel__phone-body">
            <canvas className="pairing-panel__qr" ref={phoneQrRef} width={192} height={192} aria-label="原生 App 连接二维码" />
            <div className="pairing-panel__phone-copy">
              <p>用原生 iphone-mock App 扫描此码，直接连接摄影棚，不会打开 Safari。</p>
              <code>{urls.phone}</code>
              <button
                className="button button--secondary"
                type="button"
                onClick={() => {
                  if (urls.phone) void navigator.clipboard.writeText(urls.phone);
                }}
              >
                复制链接
              </button>
            </div>
          </div>
        ) : (
          <p className="pairing-panel__message pairing-panel__message--warn">没有可用的局域网地址，无法生成二维码。</p>
        )}
        <p className="pairing-panel__tip">拿好手机后，回到这里点击「校准」。</p>
        <details className="pairing-panel__details">
          <summary>连接失败？打开排查清单</summary>
          <ul>
            <li>证书 SAN 不含当前 IP → <code>npm run certs</code> + 硬刷新。</li>
            <li>确保 iOS 已打开本地网络权限和完全信任。</li>
            <li>关闭 VPN / Private Relay，避免访客网络隔离。</li>
            <li>二维码不能含 localhost；混合内容也会被拒绝。</li>
          </ul>
        </details>
      </div>
    </section>
  );
}
