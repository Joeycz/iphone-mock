import os from "node:os";

/**
 * Enumerate LAN IPv4 addresses for mkcert SAN / pairing QR.
 * @param {Record<string, Array<{ address: string, family: string | number, internal: boolean }> | undefined>} [ifaces]
 * @returns {string[]}
 */
export function listLanIPv4(ifaces = os.networkInterfaces()) {
  const ips = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    // utun/awdl are not LAN-reachable from iPhone Safari (VPN / AWDL).
    if (name.startsWith("utun") || name.startsWith("awdl")) continue;
    for (const addr of addrs) {
      if (addr.internal) continue;
      // Node 18 reports 4; later versions report "IPv4".
      if (addr.family !== "IPv4" && addr.family !== 4) continue;
      ips.push(addr.address);
    }
  }
  return ips;
}
