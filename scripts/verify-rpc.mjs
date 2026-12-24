import { createPublicClient, http, formatGwei } from "viem";

const QMS_RPC_HTTP = process.env.NEXT_PUBLIC_QMS_RPC_HTTP || "https://rpc.testnet.qms.finance";
const EXPECTED_CHAIN_ID = 19480;

async function main() {
  const start = Date.now();
  const client = createPublicClient({
    transport: http(QMS_RPC_HTTP, { timeout: 10_000, retryCount: 2 }),
  });

  console.log(`Testing QMS Testnet RPC: ${QMS_RPC_HTTP}`);
  const chainId = await client.getChainId();
  console.log(`Chain ID: ${chainId} (expected: ${EXPECTED_CHAIN_ID})`);
  if (chainId !== EXPECTED_CHAIN_ID) {
    throw new Error(`Chain ID mismatch! Got ${chainId}, expected ${EXPECTED_CHAIN_ID}`);
  }

  const blockNumber = await client.getBlockNumber();
  const block = await client.getBlock({ blockNumber });
  const gasPrice = await client.getGasPrice();
  const latency = Date.now() - start;

  console.log(`Latest Block: ${block.number} (${block.hash})`);
  console.log(`Block Timestamp: ${new Date(Number(block.timestamp) * 1000).toISOString()}`);
  console.log(`Transactions in Block: ${block.transactions.length}`);
  console.log(`Gas Price: ${formatGwei(gasPrice)} Gwei`);
  console.log(`Total Check Latency: ${latency}ms`);

  // Check candidate contracts if provided in env
  const candidates = {
    router: process.env.NEXT_PUBLIC_QMS_DEX_ROUTER,
    factory: process.env.NEXT_PUBLIC_QMS_DEX_FACTORY,
    wqms: process.env.NEXT_PUBLIC_QMS_WQMS_ADDRESS,
    usdc: process.env.NEXT_PUBLIC_QMS_USDC_ADDRESS,
    usdt: process.env.NEXT_PUBLIC_QMS_USDT_ADDRESS,
  };

  for (const [label, address] of Object.entries(candidates)) {
    if (!address) continue;
    const code = await client.getCode({ address });
    console.log(`Contract [${label}] ${address}: ${code && code !== "0x" ? `deployed (${(code.length - 2) / 2} bytes)` : "NO CODE"}`);
  }

  console.log("RPC verification PASSED.");
}

main().catch((err) => {
  console.error("RPC verification FAILED:", err);
  process.exit(1);
});
