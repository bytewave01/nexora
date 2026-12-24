import { NextResponse } from "next/server";
import crypto from "crypto";
import { formatEther, parseEther } from "viem";
import { z } from "zod";
import { getServerSession } from "@/lib/auth/session";
import { dbStore, getStorageMode } from "@/lib/db/store";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";
import { qmsHttpClient } from "@/lib/qms/client";

const createSplitSchema = z.object({
  title: z.string().trim().min(2).max(80),
  memo: z.string().trim().max(200).optional().nullable(),
  recipientWallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  members: z
    .array(
      z.object({
        wallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
        label: z.string().trim().max(40).optional().nullable(),
        shareQms: z
          .string()
          .regex(/^\d+(\.\d{1,18})?$/)
          .refine((v) => Number(v) > 0, "Share must be > 0"),
      })
    )
    .min(2)
    .max(20),
});

const verifyShareSchema = z.object({
  splitId: z.string().uuid(),
  memberWallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
});

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({
      supabaseConfigured: true,
      storageMode: getStorageMode(),
      authenticated: false,
      splits: [],
    });
  }
  const splits = await dbStore.listSplits(session.walletAddress);
  return NextResponse.json({
    supabaseConfigured: true,
    storageMode: getStorageMode(),
    authenticated: true,
    splits,
  });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in with your wallet first." }, { status: 401 });
  }
  try {
    const parsed = createSplitSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid split payload." },
        { status: 400 }
      );
    }

    const totalWei = parsed.data.members.reduce(
      (acc, m) => acc + parseEther(m.shareQms),
      0n
    );
    const totalQms = formatEther(totalWei);
    const slug = `split_${crypto.randomBytes(6).toString("hex")}`;

    const split = await dbStore.createSplit({
      slug,
      title: parsed.data.title,
      memo: parsed.data.memo || null,
      creatorWallet: session.walletAddress,
      recipientWallet: parsed.data.recipientWallet.toLowerCase(),
      totalAmountQms: totalQms,
      chainId: QMS_NETWORK_CONFIG.chainId,
      members: parsed.data.members.map((m) => ({
        wallet: m.wallet.toLowerCase(),
        label: m.label || null,
        shareQms: m.shareQms,
      })),
    });

    return NextResponse.json({ split }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create group split." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const parsed = verifyShareSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid share verification data." }, { status: 400 });
    }

    const split = await dbStore.getSplitById(parsed.data.splitId);
    if (!split) {
      return NextResponse.json({ error: "Group split not found." }, { status: 404 });
    }

    const member = (split.group_split_members ?? []).find(
      (m) => m.member_wallet === parsed.data.memberWallet.toLowerCase()
    );
    if (!member) {
      return NextResponse.json({ error: "Member not found in split." }, { status: 404 });
    }

    const [tx, receipt] = await Promise.all([
      qmsHttpClient.getTransaction({ hash: parsed.data.txHash as `0x${string}` }).catch(() => null),
      qmsHttpClient.getTransactionReceipt({ hash: parsed.data.txHash as `0x${string}` }).catch(() => null),
    ]);

    if (!tx || !receipt) {
      return NextResponse.json(
        { status: "verifying", message: "Transaction receipt not confirmed yet." },
        { status: 202 }
      );
    }
    if (receipt.status !== "success") {
      return NextResponse.json({ error: "Transaction reverted on-chain." }, { status: 400 });
    }
    if (!tx.to || tx.to.toLowerCase() !== split.recipient_wallet.toLowerCase()) {
      return NextResponse.json(
        { error: "Recipient does not match group split target wallet." },
        { status: 400 }
      );
    }
    if (tx.value < parseEther(String(member.share_amount_qms))) {
      return NextResponse.json(
        { error: "Amount sent is less than this member's share." },
        { status: 400 }
      );
    }

    const allPaid = await dbStore.markSplitMemberPaid(
      split.id,
      member.id,
      parsed.data.txHash.toLowerCase()
    );
    return NextResponse.json({ verified: true, allPaid });
  } catch {
    return NextResponse.json({ error: "Failed to verify split share." }, { status: 500 });
  }
}
