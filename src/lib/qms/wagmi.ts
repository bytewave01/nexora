import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { QMS_NETWORK_CONFIG, qmsTestnet } from "./chain";

export const wagmiConfig = createConfig({
  chains: [qmsTestnet],
  connectors: [
    injected({
      shimDisconnect: true,
    }),
  ],
  transports: {
    [qmsTestnet.id]: http(QMS_NETWORK_CONFIG.rpcHttp, {
      timeout: QMS_NETWORK_CONFIG.rpcTimeoutMs,
      retryCount: QMS_NETWORK_CONFIG.maxRetryAttempts,
      retryDelay: 600,
    }),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
