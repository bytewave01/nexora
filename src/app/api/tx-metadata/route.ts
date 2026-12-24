import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth/session";
import { dbStore, getStorageMode } from "@/lib/db/store";
import { qmsHttpClient } from "@/lib/qms/client";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";

const txMetaSchema = z.object({
  txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/, "Invalid transaction hash"),
  txType: z.enum(["send", "payment", "split", "swap", "contract"]).default("send"),
  counterparty: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional().nullable(),
  amountRaw: z.string().max(64).optional().nullable(),
  tokenSymbol: z.string().max(16).default("QMS"),
  note: z.string().max(240).optional().nullable(),
});

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({
      supabaseConfigured: true,
      storageMode: getStorageMode(),
      authenticated: false,
      records: [],
    });
  }
  const records = await dbStore.listTxMetadata(
    session.walletAddress,
    QMS_NETWORK_CONFIG.chainId
  );
  return NextResponse.json({
    supabaseConfigured: true,
    storageMode: getStorageMode(),
    authenticated: true,
    records,
  });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in with your wallet first." }, { status: 401 });
  }
  try {
    const parsed = txMetaSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid transaction metadata." },
        { status: 400 }
      );
    }

    let status: "pending" | "confirmed" | "reverted" = "pending";
    let blockNumber: number | null = null;
    let gasUsed: string | null = null;

    try {
      const receipt = await qmsHttpClient.getTransactionReceipt({
        hash: parsed.data.txHash as `0x${string}`,
      });
      status = receipt.status === "success" ? "confirmed" : "reverted";
      blockNumber = Number(receipt.blockNumber);
      gasUsed = receipt.gasUsed.toString();
    } catch {
      status = "pending";
    }

    const record = await dbStore.upsertTxMetadata({
      wallet_address: session.walletAddress,
      tx_hash: parsed.data.txHash.toLowerCase(),
      chain_id: QMS_NETWORK_CONFIG.chainId,
      tx_type: parsed.data.txType,
      counterparty: parsed.data.counterparty?.toLowerCase() ?? null,
      amount_raw: parsed.data.amountRaw ?? null,
      token_symbol: parsed.data.tokenSymbol,
      note: parsed.data.note ?? null,
      status,
      block_number: blockNumber,
      gas_used: gasUsed,
    });

    return NextResponse.json({ record }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to persist transaction metadata." }, { status: 500 });
  }
}
