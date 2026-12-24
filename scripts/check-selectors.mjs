import { createPublicClient, http, toFunctionSelector } from "viem";

const client = createPublicClient({
  transport: http("https://rpc.testnet.qms.finance", { timeout: 10000 }),
});

const ROUTER = "0x59Ca63b6C1e0B42377edB27d93AA9c1a211f1cb1";

const sigs = [
  "swapExactETHForTokens(uint256,address[],address,uint256)",
  "swapExactQMSForTokens(uint256,address[],address,uint256)",
  "swapExactETHForTokensSupportingFeeOnTransferTokens(uint256,address[],address,uint256)",
  "swapExactQMSForTokensSupportingFeeOnTransferTokens(uint256,address[],address,uint256)",
  "swapExactTokensForETH(uint256,uint256,address[],address,uint256)",
  "swapExactTokensForQMS(uint256,uint256,address[],address,uint256)",
  "swapExactTokensForTokens(uint256,uint256,address[],address,uint256)",
  "addLiquidityETH(address,uint256,uint256,uint256,address,uint256)",
  "addLiquidityQMS(address,uint256,uint256,uint256,address,uint256)",
  "addLiquidity(address,address,uint256,uint256,uint256,uint256,address,uint256)",
  "removeLiquidityETH(address,uint256,uint256,uint256,address,uint256)",
  "removeLiquidityQMS(address,uint256,uint256,uint256,address,uint256)",
  "removeLiquidity(address,address,uint256,uint256,uint256,address,uint256)",
  "getAmountsOut(uint256,address[])",
  "getAmountsIn(uint256,address[])",
  "WQMS()",
  "WETH()",
  "factory()",
];

async function main() {
  const code = (await client.getCode({ address: ROUTER })).toLowerCase();
  for (const s of sigs) {
    const sel = toFunctionSelector(s).slice(2).toLowerCase();
    console.log(code.includes(sel) ? "[FOUND]  " : "[missing]", sel, s);
  }
}

main().catch(console.error);
