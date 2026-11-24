import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Whether the server may fetch a URL. Links reach the link checker from a
// video's description and from the model, and anyone can put anything in a
// description, so a fetch is allowed only to an ordinary public web address:
// http or https, the usual ports, and a host that resolves only to public IP
// addresses (never this machine, a private network, or a cloud's internal
// metadata address). Checked again at every redirect.

// IPv4 ranges that are not the public internet.
const V4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
];
const v4ToInt = (ip: string): number => ip.split(".").reduce((n, p) => (n << 8) + Number(p), 0) >>> 0;
const inRange = (ip: string, [base, bits]: [string, number]): boolean => {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
};

export function isPublicIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !V4_BLOCKED.some((r) => inRange(ip, r));
  if (kind !== 6) return false;
  const v6 = ip.toLowerCase();
  // An IPv4 address written as IPv6 is judged as itself.
  const mapped = v6.match(/^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPublicIp(mapped[1]!);
  if (v6 === "::" || v6 === "::1") return false;
  // Unique-local fc00::/7, link-local fe80::/10, multicast ff00::/8, documentation 2001:db8::/32.
  if (/^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith("ff") || v6.startsWith("2001:db8")) return false;
  return true;
}

export async function isFetchable(raw: string): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== "80" && url.port !== "443") return false;
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || host === "localhost" || /\.(localhost|local|internal|lan|home|corp)$/.test(host) || !host.includes(".") && !isIP(host)) return false;
  if (isIP(host)) return isPublicIp(host);
  try {
    const addresses = await lookup(host, { all: true, verbatim: true });
    return addresses.length > 0 && addresses.every((a) => isPublicIp(a.address));
  } catch {
    return false;
  }
}
