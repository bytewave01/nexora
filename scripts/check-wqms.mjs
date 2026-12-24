import { createPublicClient, http, toFunctionSelector } from "viem";

const client = createPublicClient({
  transport: http("https://rpc.testnet.qms.finance", { timeout: 10000 }),
});

const WQMS = "0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34";

async function main() {
  const code = (await client.getCode({ address: WQMS })).toLowerCase();
  for (const s of ["deposit()", "withdraw(uint256)", "balanceOf(address)", "approve(address,uint256)"]) {
    const sel = toFunctionSelector(s).slice(2).toLowerCase();
    console.log(code.includes(sel) ? "[FOUND]  " : "[missing]", sel, s);
  }
}
main().catch(console.error);
