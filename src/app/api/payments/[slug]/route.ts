import { NextResponse } from "next/server";
import { dbStore } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  if (!slug || !/^pay_[a-f0-9]{12}$/.test(slug)) {
    return NextResponse.json({ error: "Invalid payment link ID." }, { status: 400 });
  }

  const data = await dbStore.getPaymentBySlug(slug);
  if (!data) {
    return NextResponse.json({ error: "Payment request not found." }, { status: 404 });
  }

  return NextResponse.json({
    payment: {
      id: data.id,
      slug: data.slug,
      request_type: data.request_type,
      recipient_wallet: data.recipient_wallet,
      amount_qms: data.amount_qms,
      token_symbol: data.token_symbol,
      memo: data.memo,
      chain_id: data.chain_id,
      status: data.status,
      tx_hash: data.tx_hash,
      block_number: data.block_number,
      verified_at: data.verified_at,
      expires_at: data.expires_at,
      created_at: data.created_at,
    },
  });
}
