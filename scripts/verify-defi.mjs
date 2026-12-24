import { createPublicClient, http, parseAbi, parseEther, formatUnits } from "viem";

const client = createPublicClient({
  transport: http("https://rpc.testnet.qms.finance", { timeout: 10000 }),
});

const ROUTER = "0x59Ca63b6C1e0B42377edB27d93AA9c1a211f1cb1";
const CANDIDATES = [
  "0x2654735749D263ae355565a448d75c7D4184646b",
  "0x43D7c8434A5290a32C8725224870ad6f85132a31",
  "0x459e79fb4b44b97504942beeee08f947b721c5bd",
  "0x4ae472f37d948a0b5cb619868300e50217e31f10",
  "0x4b27678442acd1c273dba99e250efdc6feebdb10",
  "0x59Ca63b6C1e0B42377edB27d93AA9c1a211f1cb1",
  "0x5d1386fc130143f92511bc2d18124d3e414ed429",
  "0x5ebfe302200a5b22e182a5c0d10444fe44b2a678",
  "0x7c078edcc0d8050a54bdb78caa8368a3d4af7bd8",
  "0x88e0b9c54aa4b8c7ef85e4bfcb0a1931ae70bd25",
  "0x9aa510295ac664a3d5a3182a3efe959de2b12c34",
  "0x9e8529d158e1fccf8fb4187c1c732e7aaf01ae98",
  "0xDd4D61DF875cc613E1372c78827a5F4C2741bf11",
  "0xe9c81131e4165075aa6697869be558450b2f35e7",
];

const routerAbi = parseAbi([
  "function factory() view returns (address)",
  "function WETH() view returns (address)",
  "function WQMS() view returns (address)",
  "function weth() view returns (address)",
  "function wqms() view returns (address)",
  "function getAmountsOut(uint amountIn, address[] path) view returns (uint[] amounts)",
]);
const factoryAbi = parseAbi([
  "function allPairsLength() view returns (uint256)",
  "function getPair(address, address) view returns (address)",
]);
const erc20Abi = parseAbi([
  "function symbol() view returns (string)",
  "function name() view returns (string)",
  "function decimals() view returns (uint8)",
]);
const pairAbi = parseAbi([
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
]);

async function main() {
  const factory = await client.readContract({ address: ROUTER, abi: routerAbi, functionName: "factory" });
  console.log("ROUTER:", ROUTER);
  console.log("FACTORY:", factory);

  for (const fn of ["WETH", "WQMS", "weth", "wqms"]) {
    try {
      const val = await client.readContract({ address: ROUTER, abi: routerAbi, functionName: fn });
      console.log(`ROUTER.${fn}():`, val);
    } catch {
      console.log(`ROUTER.${fn}(): reverted`);
    }
  }

  const pairCount = await client.readContract({ address: factory, abi: factoryAbi, functionName: "allPairsLength" });
  console.log("FACTORY.allPairsLength():", pairCount.toString());

  console.log("\n--- Scanning all 14 addresses ---");
  let wqmsAddr = null;
  const tokens = [];
  for (const addr of CANDIDATES) {
    const code = await client.getCode({ address: addr });
    const bytes = code && code !== "0x" ? (code.length - 2) / 2 : 0;
    let info = `${addr}: ${bytes} bytes`;
    if (bytes > 0) {
      try {
        const [sym, dec, name] = await Promise.all([
          client.readContract({ address: addr, abi: erc20Abi, functionName: "symbol" }),
          client.readContract({ address: addr, abi: erc20Abi, functionName: "decimals" }),
          client.readContract({ address: addr, abi: erc20Abi, functionName: "name" }),
        ]);
        info += ` | ERC20: ${sym} ("${name}", ${dec} dec)`;
        tokens.push({ addr, sym, dec, name });
        if (sym.toUpperCase() === "WQMS" || sym.toUpperCase() === "WETH") wqmsAddr = addr;
      } catch {
        // check if pair
        try {
          const t0 = await client.readContract({ address: addr, abi: pairAbi, functionName: "token0" });
          const t1 = await client.readContract({ address: addr, abi: pairAbi, functionName: "token1" });
          info += ` | PAIR(${t0}, ${t1})`;
        } catch {
          info += " | contract";
        }
      }
    }
    console.log(info);
  }

  if (wqmsAddr) {
    console.log("\n--- Pairs & Reserves with", wqmsAddr, "---");
    for (const t of tokens) {
      if (t.addr.toLowerCase() === wqmsAddr.toLowerCase()) continue;
      const pair = await client.readContract({ address: factory, abi: factoryAbi, functionName: "getPair", args: [wqmsAddr, t.addr] });
      if (pair && pair !== "0x0000000000000000000000000000000000000000") {
        const [t0, res] = await Promise.all([
          client.readContract({ address: pair, abi: pairAbi, functionName: "token0" }),
          client.readContract({ address: pair, abi: pairAbi, functionName: "getReserves" }),
        ]);
        const isWqms0 = t0.toLowerCase() === wqmsAddr.toLowerCase();
        const rWqms = isWqms0 ? res[0] : res[1];
        const rTok = isWqms0 ? res[1] : res[0];
        console.log(`PAIR WQMS/${t.sym}: ${pair} | reserves: ${formatUnits(rWqms, 18)} WQMS / ${formatUnits(rTok, t.dec)} ${t.sym}`);
        try {
          const out = await client.readContract({
            address: ROUTER,
            abi: routerAbi,
            functionName: "getAmountsOut",
            args: [parseEther("0.1"), [wqmsAddr, t.addr]],
          });
          console.log(`  LIVE QUOTE: 0.1 QMS -> ${formatUnits(out[1], t.dec)} ${t.sym}`);
        } catch (e) {
          console.log(`  Quote error:`, e.shortMessage || e.message);
        }
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
