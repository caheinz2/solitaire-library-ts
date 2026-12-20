import { clientIp, parseTrustedProxies } from "../src/client-ip.js";

const NGINX = "172.18.0.2";
const trusted = parseTrustedProxies("172.16.0.0/12, 2001:db8::1");
const ipOf = (forwardedFor: string | undefined, socket = NGINX) =>
  clientIp(forwardedFor, socket, trusted);

describe("clientIp", () => {
  it("takes the address nginx was called from", () => {
    expect(ipOf("203.0.113.7")).toBe("203.0.113.7");
  });

  it("looks past trusted proxies", () => {
    expect(ipOf("203.0.113.7, 172.18.0.1")).toBe("203.0.113.7");
    expect(ipOf("203.0.113.7, 2001:db8::1, 172.18.0.1")).toBe("203.0.113.7");
  });

  it("ignores what an untrusted client put in the header", () => {
    expect(ipOf("1.1.1.1, 203.0.113.7")).toBe("203.0.113.7");
    expect(ipOf("1.1.1.1, 203.0.113.7, 172.18.0.1")).toBe("203.0.113.7");
  });

  it("stops at the last good address when the header holds junk", () => {
    expect(ipOf("<script>, 172.18.0.1")).toBe("172.18.0.1");
    expect(ipOf("")).toBe(NGINX);
  });

  it("uses the socket without a header, with IPv4 written plainly", () => {
    expect(ipOf(undefined, "::ffff:192.0.2.4")).toBe("192.0.2.4");
    expect(ipOf("::ffff:192.0.2.4")).toBe("192.0.2.4");
  });
});

describe("parseTrustedProxies", () => {
  it("trusts nothing by default", () => {
    expect(parseTrustedProxies("")("127.0.0.1")).toBe(false);
  });

  it("matches single addresses and ranges", () => {
    expect(trusted("172.31.255.255")).toBe(true);
    expect(trusted("172.32.0.0")).toBe(false);
    expect(trusted("2001:db8::1")).toBe(true);
    expect(trusted("2001:db8::2")).toBe(false);
  });

  it.each(["proxy.local", "10.0.0.0/33", "10.0.0.0/", "10.0.0.0/8/8"])("refuses %s", (raw) => {
    expect(() => parseTrustedProxies(raw)).toThrow("TRUSTED_PROXIES");
  });
});
