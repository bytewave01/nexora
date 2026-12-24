import { NextResponse } from "next/server";
import { verifyMessage, getAddress } from "viem";
import { z } from "zod";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";
import {
  SESSION_COOKIE_NAME,
  createSessionPayload,
  getSessionCookieOptions,
  signSessionToken,
} from "@/lib/auth/session";
import { dbStore } from "@/lib/db/store";

const verifySchema = z.object({
  address: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid wallet address"),
  nonce: z.string().min(16).max(128),
  signature: z.string().regex(/^0x[a-fA-F0-9]+$/, "Invalid signature format"),
});

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = verifySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
        { status: 400 }
      );
    }

    const walletLower = parsed.data.address.toLowerCase();
    const nonceRow = await dbStore.getNonce(walletLower, parsed.data.nonce);

    if (!nonceRow) {
      return NextResponse.json({ error: "Nonce not found or expired." }, { status: 401 });
    }
    if (nonceRow.consumed_at) {
      return NextResponse.json({ error: "Nonce has already been used." }, { status: 401 });
    }
    if (new Date(nonceRow.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: "Authentication challenge expired." }, { status: 401 });
    }

    const valid = await verifyMessage({
      address: getAddress(parsed.data.address),
      message: nonceRow.message,
      signature: parsed.data.signature as `0x${string}`,
    });

    if (!valid) {
      return NextResponse.json({ error: "Signature verification failed." }, { status: 401 });
    }

    await dbStore.consumeNonce(nonceRow.id);

    const sessionPayload = createSessionPayload(walletLower, QMS_NETWORK_CONFIG.chainId);
    const token = signSessionToken(sessionPayload);
    if (!token) {
      return NextResponse.json({ error: "Failed to sign session token." }, { status: 500 });
    }

    const response = NextResponse.json({
      authenticated: true,
      walletAddress: sessionPayload.walletAddress,
      chainId: sessionPayload.chainId,
      expiresAt: sessionPayload.expiresAt,
    });
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch {
    return NextResponse.json({ error: "Verification failed" }, { status: 400 });
  }
}
