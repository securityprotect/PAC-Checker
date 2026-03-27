import { NextResponse } from "next/server";
import { resolveHostnameIp } from "@/lib/pac/dns";
import { evaluatePac, validatePacScript } from "@/lib/pac/engine";
import { bulkEvaluateSchema } from "@/lib/pac/schemas";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = bulkEvaluateSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const validation = validatePacScript(parsed.data.pacScript);
  const results = await Promise.all(
    parsed.data.tests.map(async (test) => {
      const resolvedIp = await resolveHostnameIp(test.host);
      const mergedDnsMap = {
        ...(resolvedIp && test.host ? { [test.host]: resolvedIp } : {}),
        ...(parsed.data.dnsMap ?? {}),
      };

      return {
        validation,
        evaluation: evaluatePac({
          pacScript: parsed.data.pacScript,
          dnsMap: mergedDnsMap,
          ...test,
        }),
      };
    }),
  );

  return NextResponse.json({ results });
}
