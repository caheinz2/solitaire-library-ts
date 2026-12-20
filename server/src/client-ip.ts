import { BlockList, isIP } from "node:net";

export type IsTrusted = (ip: string) => boolean;

// A dual-stack socket reports IPv4 clients as ::ffff:1.2.3.4.
const normalise = (ip: string): string => ip.trim().replace(/^::ffff:(?=\d+\.)/i, "");

const family = (ip: string): "ipv4" | "ipv6" => (isIP(ip) === 4 ? "ipv4" : "ipv6");

/**
 * Parses TRUSTED_PROXIES: comma-separated addresses and CIDR ranges. Throws on
 * anything else, so a typo stops the server at startup instead of quietly
 * logging the proxy's address for everyone.
 */
export const parseTrustedProxies = (raw: string): IsTrusted => {
  const list = new BlockList();
  for (const entry of raw.split(",").map((part) => part.trim())) {
    if (entry === "") continue;
    const [address = "", prefix, ...rest] = entry.split("/");
    const bits = isIP(address) === 4 ? 32 : 128;
    const validPrefix = prefix === undefined || (/^\d+$/.test(prefix) && Number(prefix) <= bits);
    if (isIP(address) === 0 || !validPrefix || rest.length > 0) {
      throw new Error(`TRUSTED_PROXIES: "${entry}" is not an IP address or CIDR range`);
    }
    list.addSubnet(address, prefix === undefined ? bits : Number(prefix), family(address));
  }
  return (ip) => isIP(ip) !== 0 && list.check(ip, family(ip));
};

/**
 * The client's address. Each proxy appends the address it was called from to
 * X-Forwarded-For, so the list is read from the right: the last entry was
 * written by our own nginx, and the one before it only counts if that last
 * address is a trusted proxy, and so on. Whatever a client puts in the header
 * itself ends up further left and is never reached.
 *
 * `socketAddress` is the fallback for a request that came with no header (a
 * direct call in development).
 */
export const clientIp = (
  forwardedFor: string | undefined,
  socketAddress: string,
  isTrusted: IsTrusted,
): string => {
  let client = normalise(socketAddress);
  const hops = (forwardedFor ?? "").split(",").map(normalise).reverse();
  for (const [index, hop] of hops.entries()) {
    if (index > 0 && !isTrusted(client)) break;
    if (isIP(hop) === 0) break;
    client = hop;
  }
  return client;
};
