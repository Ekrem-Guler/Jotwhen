import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const URL_REGEX = /https?:\/\/[^\s<>")]+/i;
const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 64_000;

// Loopback, private, link-local, carrier NAT, multicast and reserved ranges.
// IPv4 rules also match IPv4-mapped IPv6 addresses.
const internal = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) internal.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const)
  internal.addSubnet(net, bits, "ipv6");

const isInternalAddress = (address: string) =>
  internal.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");

const bareHost = (hostname: string) =>
  hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");

function isSafePublicHostname(hostname: string): boolean {
  const host = bareHost(hostname);
  if (isIP(host)) return !isInternalAddress(host);
  return Boolean(host) && !/(?:^|\.)(?:localhost|local|internal)$/.test(host);
}

export function extractFirstUrl(text: string): string | null {
  const match = text.match(URL_REGEX);
  if (!match) return null;
  try {
    const parsed = new URL(match[0]);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!isSafePublicHostname(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

// A public name can still point at an internal address.
async function resolvesPublicly(url: URL): Promise<boolean> {
  if (!/^https?:$/.test(url.protocol) || !isSafePublicHostname(url.hostname)) return false;
  const host = bareHost(url.hostname);
  if (isIP(host)) return true;
  const addresses = await lookup(host, { all: true });
  return addresses.length > 0 && !addresses.some(({ address }) => isInternalAddress(address));
}

async function readStart(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let html = "";
  for (let size = 0; size < MAX_HTML_BYTES;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    html += decoder.decode(value, { stream: true });
  }
  void reader.cancel().catch(() => {});
  return html.slice(0, 35_000);
}

export async function fetchSafeUrlSnippet(url: string): Promise<string | null> {
  try {
    // One deadline for every redirect and the body.
    const signal = AbortSignal.timeout(4000);
    let target = new URL(url);
    let res: Response;
    for (let hop = 0; ; hop++) {
      if (hop > MAX_REDIRECTS || !(await resolvesPublicly(target))) return null;
      res = await fetch(target.toString(), {
        signal,
        headers: {
          "User-Agent": "ZeroFrictionNotesBot/1.0 (+metadata-preview)",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "manual",
      });
      const location = res.status >= 300 && res.status < 400 && res.headers.get("location");
      if (!location) break;
      void res.body?.cancel().catch(() => {});
      target = new URL(location, target);
    }

    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) return null;

    const html = await readStart(res);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch =
      html.match(
        /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
      ) ||
      html.match(
        /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i
      );

    const clean = (s?: string) =>
      (s || "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 260);

    const title = clean(titleMatch?.[1]);
    const description = clean(descMatch?.[1]);
    if (!title && !description) return null;

    return `URL: ${url}\nPage Title: ${title}\nPage Description: ${description}`;
  } catch {
    return null;
  }
}
