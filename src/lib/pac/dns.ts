import dns from "node:dns/promises";
import net from "node:net";

export async function resolveHostnameIp(host?: string) {
  if (!host) {
    return null;
  }

  if (net.isIP(host) === 4) {
    return host;
  }

  try {
    const result = await dns.lookup(host, { family: 4 });
    return result.address;
  } catch {
    return null;
  }
}
