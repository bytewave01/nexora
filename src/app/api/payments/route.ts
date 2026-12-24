import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { getServerSession } from "@/lib/auth/session";
import { dbStore, getStorageMode } from "@/lib/db/store";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";

const createPaymentSchema = z.object({
  requestType: z.enum(["request", "link", "qr"]).default("request"),
  recipientWallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid recipient wallet address"),
  amountQms: z
    .string()
    .regex(/^\d+(\.\d{1,18})?$/, "Amount must be a positive decimal (max 18 decimals)")
    .refine((v) => Number(v) > 0, "Amount must be greater than zero"),
  memo: z.string().trim().max(180).optional().nullable(),
  idempotencyKey: z.string().min(8).max(80).optional(),
  expiresInHours: z.number().int().min(1).max(720).optional(),
});

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({
      supabaseConfigured: true,
      storageMode: getStorageMode(),
      authenticated: false,
      payments: [],
    });
  }
  const payments = await dbStore.listPayments(session.walletAddress);
  return NextResponse.json({
    supabaseConfigured: true,
    storageMode: getStorageMode(),
    authenticated: true,
    payments,
  });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in with your wallet on the Profile page to create payment links and requests." },
      { status: 401 }
    );
  }

  try {
    const parsed = createPaymentSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payment request." },
        { status: 400 }
      );
    }

    if (parsed.data.idempotencyKey) {
      const existing = await dbStore.findPaymentByIdempotency(
        session.walletAddress,
        parsed.data.idempotencyKey
      );
      if (existing) {
        return NextResponse.json({ payment: existing, duplicate: true }, { status: 200 });
      }
    }

    const slug = `pay_${crypto.randomBytes(6).toString("hex")}`;
    const expiresAt = parsed.data.expiresInHours
      ? new Date(Date.now() + parsed.data.expiresInHours * 3600_000).toISOString()
      : null;

    const payment = await dbStore.createPayment({
      slug,
      request_type: parsed.data.requestType,
      creator_wallet: session.walletAddress,
      recipient_wallet: parsed.data.recipientWallet.toLowerCase(),
      amount_qms: parsed.data.amountQms,
      token_symbol: "QMS",
      memo: parsed.data.memo || null,
      chain_id: QMS_NETWORK_CONFIG.chainId,
      status: "pending",
      idempotency_key: parsed.data.idempotencyKey ?? null,
      expires_at: expiresAt,
    });

    return NextResponse.json({ payment }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to save payment request." }, { status: 500 });
  }
}
