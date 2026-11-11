import { BlockList, isIP } from "node:net";
import dns from "node:dns";

// Everything that is not a public unicast address. IPv4-mapped IPv6 (::ffff:a.b.c.d) is checked against the IPv4 rules by BlockList.
const block = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) block.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 23], ["2001:db8::", 32],
  ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) block.addSubnet(net, bits, "ipv6");

export const isPrivateIp = (ip: string) => {
  const fam = isIP(ip);
  return fam === 0 ? true : block.check(ip, fam === 4 ? "ipv4" : "ipv6");
};

export const allowPrivate = () => process.env.ALLOW_PRIVATE_WEBHOOKS === "1";
const allowHttp = () => process.env.NODE_ENV !== "production" || process.env.ALLOW_INSECURE_WEBHOOKS === "1";

/** Static checks (scheme, credentials, literal IPs). Throws Error(message). */
export function parseWebhookUrl(raw: string): URL {
  if (raw.length > 2000) throw new Error("url too long");
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("url is not valid"); }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && allowHttp())) throw new Error("url must be https");
  if (u.username || u.password) throw new Error("url must not contain credentials");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateIp(host) && !allowPrivate()) throw new Error("url points to a private or reserved address");
  return u;
}

/** Resolve the host and reject if ANY answer is private (create-time check; delivery re-checks via guardedLookup). */
export async function assertPublicHost(u: URL): Promise<void> {
  if (allowPrivate()) return;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return;
  const addrs = await dns.promises.lookup(host, { all: true, verbatim: true }).catch(() => { throw new Error("host does not resolve"); });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error("url resolves to a private or reserved address");
}

/** `lookup` for http(s).request: the address we validate is the address we connect to (no DNS-rebinding window). */
export function guardedLookup(host: string, opts: dns.LookupOptions, cb: (...args: unknown[]) => void) {
  dns.lookup(host, { all: true, verbatim: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!allowPrivate() && addrs.some((a) => isPrivateIp(a.address))) return cb(new Error("blocked address"));
    if (opts.all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}
