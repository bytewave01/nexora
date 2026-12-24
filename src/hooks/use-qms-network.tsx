"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { formatGwei } from "viem";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";
import { getQmsClient, qmsHttpClient } from "@/lib/qms/client";

export type RpcStatus = "connecting" | "connected" | "polling" | "degraded" | "offline";

export interface RecentBlockSummary {
  number: bigint;
  hash: string;
  timestamp: bigint;
  txCount: number;
  gasUsed: bigint;
  gasLimit: bigint;
}

export interface QmsNetworkSnapshot {
  status: RpcStatus;
  transportMode: "ws" | "http" | "none";
  chainId: number | null;
  chainIdVerified: boolean;
  blockNumber: bigint | null;
  latestBlock: RecentBlockSummary | null;
  recentBlocks: RecentBlockSummary[];
  gasPriceWei: bigint | null;
  gasPriceGwei: string | null;
  latencyMs: number | null;
  lastUpdatedAt: number | null;
  isStale: boolean;
  error: string | null;
  reconnectAttempts: number;
  refreshNow: () => Promise<void>;
}

const QmsNetworkContext = createContext<QmsNetworkSnapshot | null>(null);

const MAX_RECENT_BLOCKS = 8;

export function QmsNetworkProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<RpcStatus>("connecting");
  const [transportMode, setTransportMode] = useState<"ws" | "http" | "none">("none");
  const [chainId, setChainId] = useState<number | null>(null);
  const [latestBlock, setLatestBlock] = useState<RecentBlockSummary | null>(null);
  const [recentBlocks, setRecentBlocks] = useState<RecentBlockSummary[]>([]);
  const [gasPriceWei, setGasPriceWei] = useState<bigint | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconnectAttempts, setReconnectAttempts] = useState(0);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const backoffRef = useRef(0);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushBlock = useCallback((summary: RecentBlockSummary) => {
    setLatestBlock(summary);
    setRecentBlocks((prev) => {
      const exists = prev.some((b) => b.number === summary.number);
      if (exists) return prev;
      return [summary, ...prev]
        .sort((a, b) => (b.number > a.number ? 1 : b.number < a.number ? -1 : 0))
        .slice(0, MAX_RECENT_BLOCKS);
    });
  }, []);

  const fetchSnapshot = useCallback(
    async (mode: "ws" | "http" = "http") => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const start = performance.now();

      try {
        const [fetchedChainId, blockNumber, gasPrice] = await Promise.all([
          qmsHttpClient.getChainId(),
          qmsHttpClient.getBlockNumber(),
          qmsHttpClient.getGasPrice(),
        ]);

        const block = await qmsHttpClient.getBlock({ blockNumber });
        const elapsed = Math.round(performance.now() - start);

        if (!mountedRef.current) return;

        setChainId(fetchedChainId);
        setGasPriceWei(gasPrice);
        setLatencyMs(elapsed);
        setLastUpdatedAt(Date.now());
        setIsStale(false);
        setError(null);
        backoffRef.current = 0;
        setReconnectAttempts(0);

        const summary: RecentBlockSummary = {
          number: block.number,
          hash: block.hash,
          timestamp: block.timestamp,
          txCount: block.transactions.length,
          gasUsed: block.gasUsed,
          gasLimit: block.gasLimit,
        };
        pushBlock(summary);

        if (fetchedChainId !== QMS_NETWORK_CONFIG.chainId) {
          setStatus("degraded");
          setError(
            `Unexpected chain ID ${fetchedChainId} returned by RPC (expected ${QMS_NETWORK_CONFIG.chainId}).`
          );
        } else {
          setStatus(mode === "ws" ? "connected" : "polling");
        }
        setTransportMode(mode);
      } catch (err) {
        if (!mountedRef.current) return;
        backoffRef.current = Math.min(backoffRef.current + 1, 6);
        setReconnectAttempts(backoffRef.current);

        const msg =
          err instanceof Error
            ? /429|rate limit/i.test(err.message)
              ? "RPC rate limit reached. Backing off automatically."
              : /timeout|abort/i.test(err.message)
                ? "RPC request timed out."
                : err.message.slice(0, 140)
            : "Unable to reach QMS Testnet RPC.";

        setError(msg);
        setStatus((prev) => (prev === "connected" || prev === "polling" ? "degraded" : "offline"));
        setTransportMode("none");
      } finally {
        inFlightRef.current = false;
      }
    },
    [pushBlock]
  );

  // Stale data detector
  useEffect(() => {
    const id = setInterval(() => {
      if (!lastUpdatedAt) return;
      setIsStale(Date.now() - lastUpdatedAt > QMS_NETWORK_CONFIG.staleThresholdMs);
    }, 3_000);
    return () => clearInterval(id);
  }, [lastUpdatedAt]);

  // Real-time WebSocket subscription + HTTP polling fallback with exponential backoff
  useEffect(() => {
    mountedRef.current = true;
    let unwatchBlocks: (() => void) | null = null;
    let cancelled = false;

    const scheduleNextPoll = () => {
      if (cancelled) return;
      const delay =
        backoffRef.current === 0
          ? QMS_NETWORK_CONFIG.httpPollIntervalMs
          : Math.min(QMS_NETWORK_CONFIG.httpPollIntervalMs * 2 ** backoffRef.current, 60_000);
      pollTimerRef.current = setTimeout(async () => {
        if (cancelled) return;
        await fetchSnapshot(unwatchBlocks ? "ws" : "http");
        scheduleNextPoll();
      }, delay);
    };

    const init = async () => {
      await fetchSnapshot("http");

      // Preload last 4 blocks once for live Explorer/Home spark context (best-effort)
      try {
        const current = await qmsHttpClient.getBlockNumber();
        const targets = [current - 1n, current - 2n, current - 3n].filter((n) => n >= 0n);
        const blocks = await Promise.allSettled(
          targets.map((n) => qmsHttpClient.getBlock({ blockNumber: n }))
        );
        if (mountedRef.current) {
          for (const res of blocks) {
            if (res.status === "fulfilled") {
              pushBlock({
                number: res.value.number,
                hash: res.value.hash,
                timestamp: res.value.timestamp,
                txCount: res.value.transactions.length,
                gasUsed: res.value.gasUsed,
                gasLimit: res.value.gasLimit,
              });
            }
          }
        }
      } catch {
        // Ignore historical warm-up failures
      }

      if (cancelled) return;

      // Attempt live WebSocket / fallback block watcher
      try {
        const client = getQmsClient();
        unwatchBlocks = client.watchBlocks({
          emitOnBegin: false,
          onBlock: (block) => {
            if (!mountedRef.current || block.number === null) return;
            pushBlock({
              number: block.number,
              hash: block.hash ?? "0x",
              timestamp: block.timestamp,
              txCount: block.transactions.length,
              gasUsed: block.gasUsed,
              gasLimit: block.gasLimit,
            });
            setLastUpdatedAt(Date.now());
            setIsStale(false);
            setError(null);
            setStatus("connected");
            setTransportMode("ws");
          },
          onError: () => {
            if (!mountedRef.current) return;
            setStatus((prev) => (prev === "connected" ? "polling" : prev));
            setTransportMode("http");
          },
        });
      } catch {
        setTransportMode("http");
      }

      scheduleNextPoll();
    };

    void init();

    const onOnline = () => {
      backoffRef.current = 0;
      void fetchSnapshot(unwatchBlocks ? "ws" : "http");
    };
    const onOffline = () => {
      setStatus("offline");
      setIsStale(true);
      setError("Browser appears offline. Waiting for network connection.");
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      if (unwatchBlocks) unwatchBlocks();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [fetchSnapshot, pushBlock]);

  const value: QmsNetworkSnapshot = {
    status,
    transportMode,
    chainId,
    chainIdVerified: chainId === QMS_NETWORK_CONFIG.chainId,
    blockNumber: latestBlock?.number ?? null,
    latestBlock,
    recentBlocks,
    gasPriceWei,
    gasPriceGwei: gasPriceWei !== null ? Number(formatGwei(gasPriceWei)).toFixed(3) : null,
    latencyMs,
    lastUpdatedAt,
    isStale,
    error,
    reconnectAttempts,
    refreshNow: () => fetchSnapshot(transportMode === "ws" ? "ws" : "http"),
  };

  return (
    <QmsNetworkContext.Provider value={value}>{children}</QmsNetworkContext.Provider>
  );
}

export function useQmsNetwork(): QmsNetworkSnapshot {
  const ctx = useContext(QmsNetworkContext);
  if (!ctx) {
    throw new Error("useQmsNetwork must be used inside QmsNetworkProvider");
  }
  return ctx;
}
