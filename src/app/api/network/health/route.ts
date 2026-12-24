import { NextResponse } from "next/server";
import { qmsHttpClient } from "@/lib/qms/client";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    const [chainId, blockNumber, gasPrice] = await Promise.all([
      qmsHttpClient.getChainId(),
      qmsHttpClient.getBlockNumber(),
      qmsHttpClient.getGasPrice(),
    ]);
    const block = await qmsHttpClient.getBlock({ blockNumber });

    return NextResponse.json(
      {
        ok: true,
        network: QMS_NETWORK_CONFIG.name,
        expectedChainId: QMS_NETWORK_CONFIG.chainId,
        chainId,
        chainIdVerified: chainId === QMS_NETWORK_CONFIG.chainId,
        blockNumber: block.number.toString(),
        blockHash: block.hash,
        blockTimestamp: Number(block.timestamp),
        txCount: block.transactions.length,
        gasUsed: block.gasUsed.toString(),
        gasLimit: block.gasLimit.toString(),
        gasPriceWei: gasPrice.toString(),
        latencyMs: Date.now() - startedAt,
        checkedAt: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        network: QMS_NETWORK_CONFIG.name,
        expectedChainId: QMS_NETWORK_CONFIG.chainId,
        error: err instanceof Error ? err.message : "RPC check failed",
        latencyMs: Date.now() - startedAt,
        checkedAt: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
