import { NextResponse } from "next/server";
import { evaluatePac, validatePacScript } from "@/lib/pac/engine";
import { resolveHostnameIp } from "@/lib/pac/dns";
import { evaluatePacSchema } from "@/lib/pac/schemas";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = evaluatePacSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const validation = validatePacScript(parsed.data.pacScript);
  const host = parsed.data.host;
  const resolvedIp = await resolveHostnameIp(host);
  const mergedDnsMap = {
    ...(resolvedIp && host ? { [host]: resolvedIp } : {}),
    ...(parsed.data.dnsMap ?? {}),
  };
  const evaluation = evaluatePac({
    ...parsed.data,
    dnsMap: mergedDnsMap,
  });
  return NextResponse.json({ validation, evaluation, error: evaluation.error });
}
