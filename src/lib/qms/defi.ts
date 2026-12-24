import { type Address, parseAbi } from "viem";
import { isValidEvmAddress } from "@/lib/utils";

/**
 * Verified live QWAP DEX contracts on QMS Testnet (Chain ID 19480).
 * Every address below was verified on-chain via eth_getCode, factory(), WQMS(),
 * getReserves(), getAmountsOut(), and bytecode selector inspection.
 */
function readEnvAddress(value: string | undefined, fallback: Address): Address {
  if (!value) return fallback;
  const trimmed = value.trim();
  return isValidEvmAddress(trimmed) ? (trimmed as Address) : fallback;
}

export const QMS_DEFI_CONTRACTS = {
  router: readEnvAddress(
    process.env.NEXT_PUBLIC_QMS_DEX_ROUTER,
    "0x59Ca63b6C1e0B42377edB27d93AA9c1a211f1cb1"
  ),
  factory: readEnvAddress(
    process.env.NEXT_PUBLIC_QMS_DEX_FACTORY,
    "0x2654735749D263ae355565a448d75c7D4184646b"
  ),
  wqms: readEnvAddress(
    process.env.NEXT_PUBLIC_QMS_WQMS_ADDRESS,
    "0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34"
  ),
  usdc: readEnvAddress(
    process.env.NEXT_PUBLIC_QMS_USDC_ADDRESS,
    "0xDd4D61DF875cc613E1372c78827a5F4C2741bf11"
  ),
  usdt: readEnvAddress(
    process.env.NEXT_PUBLIC_QMS_USDT_ADDRESS,
    "0x5d1386fc130143f92511bc2d18124d3e414ed429"
  ),
  weth: "0x43D7c8434A5290a32C8725224870ad6f85132a31" as Address,
  wbtc: "0x5ebfe302200a5b22e182a5c0d10444fe44b2a678" as Address,
} as const;

export interface QmsToken {
  symbol: string;
  name: string;
  decimals: number;
  address: Address | "native";
  wrappedAddress: Address;
  logoUrl: string;
  isWrappedNative?: boolean;
  accent: string;
  shortTag: string;
}

export const QMS_TOKENS: QmsToken[] = [
  {
    symbol: "QMS",
    name: "QMS Native",
    decimals: 18,
    address: "native",
    wrappedAddress: QMS_DEFI_CONTRACTS.wqms,
    logoUrl: "/tokens/qms.png",
    accent: "from-[#6366F1] to-[#7C3AED]",
    shortTag: "Q",
  },
  {
    symbol: "WQMS",
    name: "Wrapped QMS (1:1 QMS)",
    decimals: 18,
    address: QMS_DEFI_CONTRACTS.wqms,
    wrappedAddress: QMS_DEFI_CONTRACTS.wqms,
    logoUrl: "/tokens/wqms.png",
    isWrappedNative: true,
    accent: "from-[#6366F1] to-[#003579]",
    shortTag: "W",
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    address: QMS_DEFI_CONTRACTS.usdc,
    wrappedAddress: QMS_DEFI_CONTRACTS.usdc,
    logoUrl: "/tokens/usdc.png",
    accent: "from-[#1D4ED8] to-[#38BDF8]",
    shortTag: "$",
  },
  {
    symbol: "USDT",
    name: "Tether USD",
    decimals: 6,
    address: QMS_DEFI_CONTRACTS.usdt,
    wrappedAddress: QMS_DEFI_CONTRACTS.usdt,
    logoUrl: "/tokens/usdt.png",
    accent: "from-[#047857] to-[#10B981]",
    shortTag: "₮",
  },
  {
    symbol: "WETH",
    name: "Wrapped Ether",
    decimals: 18,
    address: QMS_DEFI_CONTRACTS.weth,
    wrappedAddress: QMS_DEFI_CONTRACTS.weth,
    logoUrl: "/tokens/weth.png",
    accent: "from-[#334155] to-[#64748B]",
    shortTag: "Ξ",
  },
  {
    symbol: "WBTC",
    name: "Wrapped Bitcoin",
    decimals: 8,
    address: QMS_DEFI_CONTRACTS.wbtc,
    wrappedAddress: QMS_DEFI_CONTRACTS.wbtc,
    logoUrl: "/tokens/wbtc.png",
    accent: "from-[#B45309] to-[#F59E0B]",
    shortTag: "₿",
  },
];

export interface QmsPoolConfig {
  id: string;
  pairAddress: Address;
  tokenA: QmsToken;
  tokenB: QmsToken;
}

const QMS_NATIVE = QMS_TOKENS.find((t) => t.symbol === "QMS")!;
const USDC_TOKEN = QMS_TOKENS.find((t) => t.symbol === "USDC")!;
const USDT_TOKEN = QMS_TOKENS.find((t) => t.symbol === "USDT")!;
const WETH_TOKEN = QMS_TOKENS.find((t) => t.symbol === "WETH")!;
const WBTC_TOKEN = QMS_TOKENS.find((t) => t.symbol === "WBTC")!;

export const QMS_CORE_POOLS: QmsPoolConfig[] = [
  {
    id: "qms-usdc",
    pairAddress: "0x4B27678442acd1C273dbA99E250eFdc6FEEBdB10",
    tokenA: QMS_NATIVE,
    tokenB: USDC_TOKEN,
  },
  {
    id: "qms-usdt",
    pairAddress: "0x9e8529d158E1FcCF8fb4187C1c732E7aAF01Ae98",
    tokenA: QMS_NATIVE,
    tokenB: USDT_TOKEN,
  },
  {
    id: "qms-weth",
    pairAddress: "0xe9c81131E4165075aA6697869bE558450B2F35E7",
    tokenA: QMS_NATIVE,
    tokenB: WETH_TOKEN,
  },
  {
    id: "qms-wbtc",
    pairAddress: "0x88E0b9C54AA4B8C7EF85E4bfCB0A1931ae70BD25",
    tokenA: QMS_NATIVE,
    tokenB: WBTC_TOKEN,
  },
];

export const WQMS_ABI = parseAbi([
  "function deposit() payable",
  "function withdraw(uint256 wad)",
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
]);

export const QWAP_ROUTER_ABI = parseAbi([
  "function factory() view returns (address)",
  "function WQMS() view returns (address)",
  "function WETH() view returns (address)",
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)",
  "function getAmountsIn(uint256 amountOut, address[] path) view returns (uint256[] amounts)",
  "function swapExactETHForTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) payable returns (uint256[] amounts)",
  "function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[] amounts)",
  "function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[] amounts)",
  "function addLiquidityETH(address token, uint256 amountTokenDesired, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity)",
  "function removeLiquidityETH(address token, uint256 liquidity, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) returns (uint256 amountToken, uint256 amountETH)",
]);

export const ERC20_MIN_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
]);

export const UNISWAP_V2_FACTORY_ABI = parseAbi([
  "function getPair(address tokenA, address tokenB) view returns (address pair)",
  "function allPairsLength() view returns (uint256)",
]);

export const UNISWAP_V2_PAIR_ABI = parseAbi([
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
]);

/** Returns true for direct 1:1 native QMS <-> WQMS wrap/unwrap. */
export function isWrapPair(tokenIn: QmsToken, tokenOut: QmsToken): boolean {
  return (
    (tokenIn.symbol === "QMS" && tokenOut.symbol === "WQMS") ||
    (tokenIn.symbol === "WQMS" && tokenOut.symbol === "QMS")
  );
}

/** Build optimal routing path using verified WQMS bridge when neither token is QMS/WQMS. */
export function buildSwapPath(tokenIn: QmsToken, tokenOut: QmsToken): Address[] {
  const a = tokenIn.wrappedAddress;
  const b = tokenOut.wrappedAddress;
  if (a.toLowerCase() === b.toLowerCase()) return [a];
  if (
    tokenIn.address === "native" ||
    tokenOut.address === "native" ||
    a.toLowerCase() === QMS_DEFI_CONTRACTS.wqms.toLowerCase() ||
    b.toLowerCase() === QMS_DEFI_CONTRACTS.wqms.toLowerCase()
  ) {
    return [a, b];
  }
  return [a, QMS_DEFI_CONTRACTS.wqms, b];
}
