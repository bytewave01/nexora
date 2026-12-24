import { NextResponse } from "next/server";
import { z } from "zod";
import { formatEther, formatGwei } from "viem";
import { qmsHttpClient } from "@/lib/qms/client";
import { QMS_NETWORK_CONFIG, getExplorerAddressUrl, getExplorerTxUrl } from "@/lib/qms/chain";

const promptSchema = z.object({
  message: z.string().trim().min(1).max(1200),
});

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const parsed = promptSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Please enter a valid question." }, { status: 400 });
    }

    const userMessage = parsed.data.message;

    // Detect tx hash or address in prompt to enrich with LIVE QMS Testnet RPC data
    const txMatch = userMessage.match(/0x[a-fA-F0-9]{64}/);
    const addrMatch = !txMatch ? userMessage.match(/0x[a-fA-F0-9]{40}/) : null;

    let liveContext = "";
    try {
      const [blockNumber, gasPrice] = await Promise.all([
        qmsHttpClient.getBlockNumber(),
        qmsHttpClient.getGasPrice(),
      ]);
      liveContext += `Live QMS Testnet (Chain ID ${QMS_NETWORK_CONFIG.chainId}): latest block #${blockNumber.toString()}, gas price ${Number(formatGwei(gasPrice)).toFixed(3)} Gwei.`;

      if (txMatch) {
        const hash = txMatch[0] as `0x${string}`;
        const [tx, receipt] = await Promise.all([
          qmsHttpClient.getTransaction({ hash }).catch(() => null),
          qmsHttpClient.getTransactionReceipt({ hash }).catch(() => null),
        ]);
        if (tx) {
          liveContext += `\nTransaction ${hash}: from ${tx.from} to ${tx.to ?? "Contract Creation"}, value ${formatEther(tx.value)} QMS, nonce ${tx.nonce}, block ${receipt?.blockNumber?.toString() ?? "pending"}, status ${receipt ? receipt.status : "pending"}, gasUsed ${receipt?.gasUsed?.toString() ?? "pending"}. Explorer: ${getExplorerTxUrl(hash)}`;
        } else {
          liveContext += `\nTransaction ${hash}: not found on QMS Testnet RPC.`;
        }
      } else if (addrMatch) {
        const addr = addrMatch[0] as `0x${string}`;
        const [balance, txCount, code] = await Promise.all([
          qmsHttpClient.getBalance({ address: addr }),
          qmsHttpClient.getTransactionCount({ address: addr }),
          qmsHttpClient.getCode({ address: addr }),
        ]);
        const isContract = Boolean(code && code !== "0x");
        liveContext += `\nAddress ${addr}: ${isContract ? "Smart Contract" : "Externally Owned Account (EOA)"}, balance ${formatEther(balance)} QMS, nonce/tx count ${txCount}. Explorer: ${getExplorerAddressUrl(addr)}`;
      }
    } catch {
      liveContext = "Note: Unable to fetch live RPC context at this moment.";
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

    if (geminiKey) {
      const apiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text:
                    "You are NEXORA AI, a concise, accurate blockchain assistant for QMS Network (Testnet Chain ID 19480). Never claim to execute transactions or hold private keys; users must explicitly approve every tx in their wallet. Base factual on-chain claims strictly on the provided live RPC context.",
                },
              ],
            },
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `Live On-Chain Context:\n${liveContext}\n\nUser Question:\n${userMessage}`,
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(15_000),
        }
      );

      if (apiRes.ok) {
        const data = (await apiRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (reply) {
          return NextResponse.json({
            reply,
            mode: "gemini",
            liveContext,
          });
        }
      }
    }

    // Honest deterministic fallback grounded in live RPC data (no fake LLM simulation)
    const fallbackReply =
      txMatch || addrMatch
        ? `Live RPC inspection complete (no LLM API key configured on server):\n\n${liveContext}\n\nFor conversational AI explanations, configure GEMINI_API_KEY in .env.local.`
        : `Here is the live QMS Testnet snapshot from the RPC node:\n\n${liveContext}\n\nTip: Paste any QMS transaction hash (0x... 64 hex) or wallet address (0x... 40 hex) to inspect it directly on-chain. To enable full conversational AI responses, add a server-side GEMINI_API_KEY to .env.local.\n\nSecurity reminder: NEXORA AI never executes transactions without explicit wallet approval.`;

    return NextResponse.json({
      reply: fallbackReply,
      mode: "rpc-direct",
      liveContext,
    });
  } catch {
    return NextResponse.json({ error: "Failed to process assistant request." }, { status: 500 });
  }
}
