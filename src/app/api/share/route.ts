import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { ShareRecord } from "@/lib/pac/types";
import { shareSchema } from "@/lib/pac/schemas";

const shareStore = new Map<string, ShareRecord>();

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = shareSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const id = randomUUID();
  const hash = Buffer.from(JSON.stringify(parsed.data)).toString("base64");
  const shareUrl = `/#${hash}`;
  const record: ShareRecord = { id, shareUrl, payload: parsed.data };

  shareStore.set(id, record);

  return NextResponse.json(record);
}
