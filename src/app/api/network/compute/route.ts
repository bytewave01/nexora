import { NextResponse } from "next/server";
import { qmsHttpClient } from "@/lib/qms/client";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";

export const dynamic = "force-dynamic";

async function rawRpcCall(method: string): Promise<unknown> {
  const res = await fetch(QMS_NETWORK_CONFIG.rpcHttp, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method, params: [], id: 1 }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { result?: unknown };
  return json.result ?? null;
}

export async function GET() {
  const startedAt = Date.now();
  try {
    const [clientVersion, peerHex, syncing, latestNum] = await Promise.all([
      rawRpcCall("web3_clientVersion"),
      rawRpcCall("net_peerCount"),
      rawRpcCall("eth_syncing"),
      qmsHttpClient.getBlockNumber(),
    ]);

    const peerCount =
      typeof peerHex === "string" && peerHex.startsWith("0x")
        ? parseInt(peerHex, 16)
        : null;

    // Sample latest 6 real blocks to compute live block time, TPS, and gas utilization
    const targetNums = Array.from({ length: 6 }, (_, i) => latestNum - BigInt(i)).filter(
      (n) => n >= 0n
    );
    const blocks = await Promise.all(
      targetNums.map((n) => qmsHttpClient.getBlock({ blockNumber: n }))
    );

    const newest = blocks[0];
    const oldest = blocks[blocks.length - 1];
    const timeSpanSec =
      newest && oldest && newest.timestamp > oldest.timestamp
        ? Number(newest.timestamp - oldest.timestamp)
        : 0;
    const intervals = Math.max(1, blocks.length - 1);
    const avgBlockTimeSec = timeSpanSec > 0 ? timeSpanSec / intervals : null;

    const totalTxs = blocks.reduce((acc, b) => acc + b.transactions.length, 0);
    const tps = timeSpanSec > 0 ? totalTxs / timeSpanSec : null;

    const avgGasUtilPct =
      blocks.length > 0
        ? blocks.reduce((acc, b) => {
            if (b.gasLimit === 0n) return acc;
            return acc + Number((b.gasUsed * 10000n) / b.gasLimit) / 100;
          }, 0) / blocks.length
        : null;

    const producers = Array.from(new Set(blocks.map((b) => b.miner)));

    return NextResponse.json({
      ok: true,
      chainId: QMS_NETWORK_CONFIG.chainId,
      clientVersion: typeof clientVersion === "string" ? clientVersion : "Unknown",
      peerCount,
      syncing: syncing === false ? false : Boolean(syncing),
      latestBlock: latestNum.toString(),
      avgBlockTimeSec: avgBlockTimeSec !== null ? Number(avgBlockTimeSec.toFixed(2)) : null,
      tps: tps !== null ? Number(tps.toFixed(2)) : null,
      avgGasUtilPct: avgGasUtilPct !== null ? Number(avgGasUtilPct.toFixed(2)) : null,
      totalTxsSampled: totalTxs,
      blocksSampled: blocks.length,
      activeProducers: producers,
      recentMetrics: blocks.map((b) => ({
        number: b.number.toString(),
        txCount: b.transactions.length,
        gasUtilPct:
          b.gasLimit > 0n ? Number((b.gasUsed * 10000n) / b.gasLimit) / 100 : 0,
        miner: b.miner,
        timestamp: Number(b.timestamp),
      })),
      pouwPublicApiAvailable: false,
      latencyMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Telemetry failed" },
      { status: 503 }
    );
  }
}
