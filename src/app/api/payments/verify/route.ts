import { NextResponse } from "next/server";
import { parseEther } from "viem";
import { z } from "zod";
import { qmsHttpClient } from "@/lib/qms/client";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";
import { dbStore } from "@/lib/db/store";

const verifyPaymentSchema = z.object({
  slug: z.string().regex(/^pay_[a-f0-9]{12}$/, "Invalid payment slug"),
  txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/, "Invalid transaction hash"),
});

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const parsed = verifyPaymentSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payload." },
        { status: 400 }
      );
    }

    const { slug, txHash } = parsed.data;
    const normalizedHash = txHash.toLowerCase();

    const payment = await dbStore.getPaymentBySlug(slug);
    if (!payment) {
      return NextResponse.json({ error: "Payment request not found." }, { status: 404 });
    }
    if (payment.status === "paid") {
      return NextResponse.json({ payment, alreadyPaid: true });
    }

    const reused = await dbStore.getPaymentByTxHash(normalizedHash);
    if (reused && reused.slug !== slug) {
      return NextResponse.json(
        { error: "This transaction hash has already been applied to another payment." },
        { status: 409 }
      );
    }

    // Strictly verify chain ID, recipient, value, AND receipt status on QMS Testnet RPC
    const chainId = await qmsHttpClient.getChainId();
    if (chainId !== QMS_NETWORK_CONFIG.chainId) {
      return NextResponse.json(
        { error: `RPC returned unexpected chain ID ${chainId}.` },
        { status: 503 }
      );
    }

    const [tx, receipt] = await Promise.all([
      qmsHttpClient.getTransaction({ hash: txHash as `0x${string}` }).catch(() => null),
      qmsHttpClient.getTransactionReceipt({ hash: txHash as `0x${string}` }).catch(() => null),
    ]);

    if (!tx) {
      return NextResponse.json(
        { status: "pending", message: "Transaction not indexed on QMS RPC yet." },
        { status: 202 }
      );
    }
    if (!receipt) {
      return NextResponse.json(
        { status: "verifying", message: "Waiting for on-chain receipt confirmation." },
        { status: 202 }
      );
    }
    if (receipt.status !== "success") {
      await dbStore.updatePayment(payment.id, {
        status: "failed",
        tx_hash: normalizedHash,
        block_number: Number(receipt.blockNumber),
      });
      return NextResponse.json(
        { error: "Transaction reverted on-chain. Payment was NOT marked paid." },
        { status: 400 }
      );
    }
    if (!tx.to || tx.to.toLowerCase() !== payment.recipient_wallet.toLowerCase()) {
      return NextResponse.json(
        { error: "Transaction recipient does not match the payment request recipient." },
        { status: 400 }
      );
    }
    const expectedWei = parseEther(String(payment.amount_qms));
    if (tx.value < expectedWei) {
      return NextResponse.json(
        { error: `Transferred amount is below the requested ${payment.amount_qms} QMS.` },
        { status: 400 }
      );
    }

    const updated = await dbStore.updatePayment(payment.id, {
      status: "paid",
      payer_wallet: tx.from.toLowerCase(),
      tx_hash: normalizedHash,
      block_number: Number(receipt.blockNumber),
      verified_at: new Date().toISOString(),
    });

    return NextResponse.json({ verified: true, payment: updated });
  } catch {
    return NextResponse.json({ error: "Payment verification failed." }, { status: 500 });
  }
}
