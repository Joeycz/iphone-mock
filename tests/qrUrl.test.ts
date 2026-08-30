import { describe, expect, it } from "vitest";
import { caPageUrl, isLoopbackHost, phoneUrl } from "../src/pairing/qr.ts";

describe("phoneUrl", () => {
  it("uses a LAN host, never localhost or 127.0.0.1", () => {
    const url = phoneUrl("192.168.1.10", "abc123xyz456");
    const parsed = new URL(url);
    expect(parsed.protocol).toBe("https:");
    expect(parsed.hostname).toBe("192.168.1.10");
    expect(parsed.hostname).not.toBe("localhost");
    expect(parsed.hostname).not.toBe("127.0.0.1");
    expect(parsed.port).toBe("5173");
    expect(parsed.pathname).toBe("/phone.html");
    expect(parsed.searchParams.get("room")).toBe("abc123xyz456");
    expect(url).not.toMatch(/localhost|127\.0\.0\.1/);
  });

  it("rejects loopback hosts so they cannot be printed on the QR", () => {
    expect(() => phoneUrl("localhost", "room1")).toThrow(/LAN address/);
    expect(() => phoneUrl("127.0.0.1", "room1")).toThrow(/LAN address/);
    expect(() => phoneUrl("::1", "room1")).toThrow(/LAN address/);
    expect(() => phoneUrl("", "room1")).toThrow(/LAN address/);
  });

  it("encodes the room query", () => {
    const url = phoneUrl("10.0.0.5", "a b");
    expect(new URL(url).searchParams.get("room")).toBe("a b");
    expect(new URL(url).hostname).not.toBe("localhost");
    expect(new URL(url).hostname).not.toBe("127.0.0.1");
  });
});

describe("caPageUrl", () => {
  it("is HTTP :5174 on the LAN host", () => {
    const url = caPageUrl("192.168.1.10");
    const parsed = new URL(url);
    expect(parsed.protocol).toBe("http:");
    expect(parsed.hostname).toBe("192.168.1.10");
    expect(parsed.port).toBe("5174");
    expect(parsed.hostname).not.toBe("localhost");
    expect(parsed.hostname).not.toBe("127.0.0.1");
  });

  it("rejects loopback hosts so they cannot be printed on the CA QR", () => {
    expect(() => caPageUrl("localhost")).toThrow(/LAN address/);
    expect(() => caPageUrl("127.0.0.1")).toThrow(/LAN address/);
    expect(() => caPageUrl("::1")).toThrow(/LAN address/);
    expect(() => caPageUrl("")).toThrow(/LAN address/);
  });
});

describe("isLoopbackHost", () => {
  it("detects loopback spellings", () => {
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("::1")).toBe(true);
    expect(isLoopbackHost("0.0.0.0")).toBe(true);
    expect(isLoopbackHost("192.168.1.10")).toBe(false);
  });
});
