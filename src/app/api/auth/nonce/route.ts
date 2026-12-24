import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";
import { buildSignInMessage } from "@/lib/auth/session";
import { dbStore, getStorageMode } from "@/lib/db/store";

const bodySchema = z.object({
  address: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid EVM wallet address"),
});

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const walletAddress = parsed.data.address.toLowerCase();
    const nonce = crypto.randomBytes(16).toString("hex");
    const issuedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const host = req.headers.get("host") || "nexora.app";

    const message = buildSignInMessage({
      domain: host,
      address: parsed.data.address,
      chainId: QMS_NETWORK_CONFIG.chainId,
      nonce,
      issuedAt,
    });

    await dbStore.createNonce({
      walletAddress,
      nonce,
      message,
      expiresAt,
    });

    return NextResponse.json({
      nonce,
      message,
      expiresAt,
      chainId: QMS_NETWORK_CONFIG.chainId,
      storageMode: getStorageMode(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create nonce." },
      { status: 500 }
    );
  }
}
