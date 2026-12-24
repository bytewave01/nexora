import { defineChain } from "viem";

/**
 * Single central QMS Testnet network configuration for NEXORA.
 * Do NOT hardcode RPC URLs, chain IDs, or explorer URLs anywhere else.
 */
export const QMS_CHAIN_ID = 19480 as const;
export const QMS_CHAIN_ID_HEX = "0x4c18" as const;

export const QMS_RPC_HTTP =
  process.env.NEXT_PUBLIC_QMS_RPC_HTTP?.trim() || "https://rpc.testnet.qms.finance";

export const QMS_RPC_WS =
  process.env.NEXT_PUBLIC_QMS_RPC_WS?.trim() || "wss://rpc.testnet.qms.finance";

export const QMS_EXPLORER_URL =
  process.env.NEXT_PUBLIC_QMS_EXPLORER?.trim().replace(/\/+$/, "") ||
  "https://testnet.qmsscan.io";

export const QMS_FAUCET_URL = "https://faucet.testnet.qms.finance/" as const;
export const QMS_X_URL = "https://x.com/QMSNetwork" as const;

export const qmsTestnet = defineChain({
  id: QMS_CHAIN_ID,
  name: "QMS Testnet",
  nativeCurrency: {
    name: "QMS",
    symbol: "QMS",
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: [QMS_RPC_HTTP],
      webSocket: [QMS_RPC_WS],
    },
    public: {
      http: [QMS_RPC_HTTP],
      webSocket: [QMS_RPC_WS],
    },
  },
  blockExplorers: {
    default: {
      name: "QMS Scan",
      url: QMS_EXPLORER_URL,
    },
  },
  testnet: true,
});

export const QMS_NETWORK_CONFIG = {
  chain: qmsTestnet,
  chainId: QMS_CHAIN_ID,
  chainIdHex: QMS_CHAIN_ID_HEX,
  name: "QMS Testnet",
  rpcHttp: QMS_RPC_HTTP,
  rpcWs: QMS_RPC_WS,
  symbol: "QMS",
  decimals: 18,
  explorerUrl: QMS_EXPLORER_URL,
  faucetUrl: QMS_FAUCET_URL,
  xUrl: QMS_X_URL,
  rpcTimeoutMs: 10_000,
  httpPollIntervalMs: 6_000,
  staleThresholdMs: 25_000,
  maxRetryAttempts: 3,
} as const;

export function getExplorerTxUrl(hash: string): string {
  return `${QMS_EXPLORER_URL}/tx/${encodeURIComponent(hash)}`;
}

export function getExplorerAddressUrl(address: string): string {
  return `${QMS_EXPLORER_URL}/address/${encodeURIComponent(address)}`;
}

export function getExplorerBlockUrl(blockNumber: number | bigint | string): string {
  return `${QMS_EXPLORER_URL}/block/${encodeURIComponent(blockNumber.toString())}`;
}

export function getExplorerTokenUrl(address: string): string {
  return `${QMS_EXPLORER_URL}/token/${encodeURIComponent(address)}`;
}

export function isQmsChain(chainId: number | undefined | null): boolean {
  return chainId === QMS_CHAIN_ID;
}
