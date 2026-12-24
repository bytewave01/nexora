import { NextResponse } from "next/server";
import { formatUnits } from "viem";
import { QMS_NETWORK_CONFIG, isQmsChain } from "@/lib/qms/chain";
import { getStorageMode } from "@/lib/db/store";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";

// Simple unit tests for central QMS config and formatting will go in src/lib/utils.test.ts
export async function GET() {
  return NextResponse.json({
    platform: "NEXORA",
    tagline: "Everything Onchain. One Place.",
    network: {
      name: QMS_NETWORK_CONFIG.name,
      chainId: QMS_NETWORK_CONFIG.chainId,
      rpcHttp: QMS_NETWORK_CONFIG.rpcHttp,
      rpcWs: QMS_NETWORK_CONFIG.rpcWs,
      explorerUrl: QMS_NETWORK_CONFIG.explorerUrl,
      symbol: QMS_NETWORK_CONFIG.symbol,
      verified: isQmsChain(QMS_NETWORK_CONFIG.chainId),
    },
    integrations: {
      databaseReady: true,
      storageMode: getStorageMode(),
      supabaseConfigured: isSupabaseServerConfigured(),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      dexRouterConfigured: true,
    },
    sampleFormatCheck: formatUnits(10n ** 18n, 18),
  });
}
