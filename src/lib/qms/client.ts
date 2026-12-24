import { createPublicClient, fallback, http, webSocket, type PublicClient } from "viem";
import { QMS_NETWORK_CONFIG, qmsTestnet } from "./chain";

/**
 * Shared HTTP-only client for server routes, health checks, and reliable polling.
 * Uses retry with exponential backoff and explicit request timeout.
 */
export const qmsHttpClient: PublicClient = createPublicClient({
  chain: qmsTestnet,
  transport: http(QMS_NETWORK_CONFIG.rpcHttp, {
    timeout: QMS_NETWORK_CONFIG.rpcTimeoutMs,
    retryCount: QMS_NETWORK_CONFIG.maxRetryAttempts,
    retryDelay: 600,
    batch: false,
  }),
  pollingInterval: QMS_NETWORK_CONFIG.httpPollIntervalMs,
});

/**
 * Client-side public client that attempts WebSocket first for live subscriptions
 * and gracefully falls back to HTTP RPC polling when WebSocket drops or is blocked.
 */
export function createQmsRealtimeClient(): PublicClient {
  if (typeof window === "undefined") {
    return qmsHttpClient;
  }

  const wsTransport = webSocket(QMS_NETWORK_CONFIG.rpcWs, {
    timeout: 8_000,
    reconnect: {
      attempts: 5,
      delay: 2_000,
    },
    retryCount: 1,
    keepAlive: {
      interval: 25_000,
    },
  });

  const httpTransport = http(QMS_NETWORK_CONFIG.rpcHttp, {
    timeout: QMS_NETWORK_CONFIG.rpcTimeoutMs,
    retryCount: QMS_NETWORK_CONFIG.maxRetryAttempts,
    retryDelay: 700,
  });

  return createPublicClient({
    chain: qmsTestnet,
    transport: fallback([wsTransport, httpTransport], {
      rank: false,
      retryCount: 2,
    }),
    pollingInterval: QMS_NETWORK_CONFIG.httpPollIntervalMs,
  });
}

let browserClient: PublicClient | null = null;

export function getQmsClient(): PublicClient {
  if (typeof window === "undefined") {
    return qmsHttpClient;
  }
  if (!browserClient) {
    browserClient = createQmsRealtimeClient();
  }
  return browserClient;
}
