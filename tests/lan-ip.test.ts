import { describe, expect, it } from "vitest";
import { listLanIPv4 } from "../scripts/lan-ip.mjs";

describe("listLanIPv4", () => {
  it("keeps non-internal IPv4 and skips utun/awdl", () => {
    const ips = listLanIPv4({
      en0: [
        { address: "192.168.1.10", family: "IPv4", internal: false },
        { address: "fe80::1", family: "IPv6", internal: false },
      ],
      lo0: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
      utun0: [{ address: "10.8.0.2", family: "IPv4", internal: false }],
      awdl0: [{ address: "169.254.3.4", family: "IPv4", internal: false }],
    });
    expect(ips).toEqual(["192.168.1.10"]);
  });

  it("accepts numeric family 4 from Node 18", () => {
    const ips = listLanIPv4({
      en0: [{ address: "10.0.0.5", family: 4, internal: false }],
    });
    expect(ips).toEqual(["10.0.0.5"]);
  });
});
