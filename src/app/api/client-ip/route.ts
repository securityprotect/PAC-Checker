import { headers } from "next/headers";
import { NextResponse } from "next/server";

function firstForwardedIp(value: string | null) {
  return value?.split(",")[0]?.trim() ?? "";
}

function normalizeLoopback(ip: string) {
  if (ip === "::1") {
    return "127.0.0.1";
  }

  return ip;
}

export async function GET() {
  const headerStore = await headers();

  const ip =
    firstForwardedIp(headerStore.get("x-forwarded-for")) ||
    headerStore.get("x-real-ip") ||
    headerStore.get("cf-connecting-ip") ||
    "";

  const normalizedIp = normalizeLoopback(ip);
  const isLocal =
    normalizedIp === "127.0.0.1" ||
    normalizedIp.startsWith("192.168.") ||
    normalizedIp.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(normalizedIp);

  return NextResponse.json({
    ip: normalizedIp || null,
    source: normalizedIp ? "server-observed" : "unknown",
    note: isLocal
      ? "Running locally usually shows a local/private IP. In production behind a proxy, this will usually be the visitor IP."
      : null,
  });
}
