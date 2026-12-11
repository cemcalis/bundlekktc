import { isIP } from "node:net";

type Cidr4 = [string, number];
const V4_BLOCKED: Cidr4[] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];
function v4ToInt(ip: string): number | null {
  const p = ip.split(".");
  if (p.length !== 4) return null;
  let n = 0;
  for (const part of p) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const v = Number(part);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}
const V4_RANGES = V4_BLOCKED.map(([ip, bits]) => {
  const base = v4ToInt(ip) as number;
  const size = 2 ** (32 - bits);
  return [base, base + size - 1] as const;
});
export function isBlockedIPv4(ip: string): boolean {
  const n = v4ToInt(ip);
  if (n === null) return true;
  return V4_RANGES.some(([lo, hi]) => n >= lo && n <= hi);
}
/** Parse IPv6 text to 8 16-bit groups; null if invalid. */
export function parseIPv6(input: string): number[] | null {
  let ip = input.replace(/^\[|\]$/g, "");
  const z = ip.indexOf("%");
  if (z >= 0) ip = ip.slice(0, z);
  if (isIP(ip) !== 6) return null;
  let tail: number[] = [];
  const lastColon = ip.lastIndexOf(":");
  if (ip.includes(".")) {
    const n = v4ToInt(ip.slice(lastColon + 1));
    if (n === null) return null;
    tail = [Math.floor(n / 65536), n % 65536];
    ip = `${ip.slice(0, lastColon + 1)}0:0`;
  }
  const [head, rest] = ip.split("::") as [string, string | undefined];
  const toG = (s: string) => (s ? s.split(":").map((x) => Number.parseInt(x, 16)) : []);
  let groups: number[];
  if (rest === undefined) groups = toG(head);
  else {
    const a = toG(head);
    const b = toG(rest);
    groups = [...a, ...new Array(8 - a.length - b.length).fill(0), ...b];
  }
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g))) return null;
  if (tail.length) {
    groups[6] = tail[0] as number;
    groups[7] = tail[1] as number;
  }
  return groups;
}
const g4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
export function isBlockedIPv6(ip: string): boolean {
  const g = parseIPv6(ip);
  if (!g) return true;
  const [a, b, c, d, e, f, h, i] = g as [number, number, number, number, number, number, number, number];
  if (g.every((x) => x === 0)) return true; // ::
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0 && h === 0 && i === 1) return true; // ::1
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && (f === 0xffff || f === 0))
    return isBlockedIPv4(g4(h, i)); // mapped / compat
  if (a === 0x64 && b === 0xff9b && c === 0 && d === 0 && e === 0 && f === 0) return isBlockedIPv4(g4(h, i)); // NAT64
  if (a === 0x64 && b === 0xff9b && c === 1) return true; // local-use NAT64
  if ((a & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((a & 0xffc0) === 0xfe80) return true; // link-local
  if ((a & 0xffc0) === 0xfec0) return true; // site-local
  if ((a & 0xff00) === 0xff00) return true; // multicast
  if (a === 0x2001 && b === 0xdb8) return true; // documentation
  if (a === 0x2001 && b === 0) return true; // teredo
  if (a === 0x0100 && b === 0 && c === 0 && d === 0) return true; // discard
  if (a === 0x2002) return isBlockedIPv4(g4(b, c)); // 6to4
  return false;
}
/** true when the address must never be fetched from a server-side fetcher. */
export function isBlockedIp(ip: string): boolean {
  const v = isIP(ip.replace(/^\[|\]$/g, ""));
  if (v === 4) return isBlockedIPv4(ip);
  if (v === 6) return isBlockedIPv6(ip);
  return true;
}
