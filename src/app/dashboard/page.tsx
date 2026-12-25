"use client";

import React from "react";
import Link from "next/link";
import { useAccount, useBalance } from "wagmi";
import {
  Activity,
  ArrowLeftRight,
  ArrowUpRight,
  Blocks,
  Clock,
  ExternalLink,
  Fuel,
  Gauge,
  QrCode,
  RefreshCw,
  Sparkles,
  Wallet,
  WifiOff,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/input";
import { useQmsNetwork } from "@/hooks/use-qms-network";
import { QMS_NETWORK_CONFIG, getExplorerBlockUrl } from "@/lib/qms/chain";
import {
  cn,
  formatNumber,
  formatRelativeTime,
  formatTokenAmount,
  shortenAddress,
  shortenHash,
} from "@/lib/utils";

export default function DashboardPage() {
  const { address, isConnected } = useAccount();

  const {
    status,
    transportMode,
    blockNumber,
    recentBlocks,
    gasPriceGwei,
    latencyMs,
    lastUpdatedAt,
    isStale,
    error,
    chainIdVerified,
    refreshNow,
  } = useQmsNetwork();

  const { data: balance } = useBalance({
    address,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: {
      enabled: Boolean(address),
      refetchInterval: 12_000,
    },
  });

  const maxTxCount = Math.max(1, ...recentBlocks.map((b) => b.txCount));
  const avgTxPerBlock =
    recentBlocks.length > 0
      ? Math.round(recentBlocks.reduce((acc, b) => acc + b.txCount, 0) / recentBlocks.length)
      : null;

  return (
    <div className="space-y-6">
      {/* Error / Offline banner */}
      {(error || isStale) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900">
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              {error ?? "Displayed RPC data may be stale. Reconnecting to QMS Testnet…"}
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => void refreshNow()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Compact App Dashboard Overview Banner */}
      <Card className="p-5 sm:p-6 bg-gradient-to-r from-[#EEF4FC] via-white to-[#F7F8FA] border-[#C7DAFA]/80">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C7DAFA] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#003579]">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    status === "offline"
                      ? "bg-rose-500"
                      : status === "connected" || status === "polling"
                        ? "bg-[#34D399]"
                        : "bg-amber-400 animate-pulse"
                  )}
                />
                QMS Testnet · Chain {QMS_NETWORK_CONFIG.chainId}
              </span>
              {isConnected && address && (
                <span className="rounded-full border border-[#DDE1E9] bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#545963]">
                  {shortenAddress(address, 4)}
                </span>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#171C26]">
              {isConnected && balance
                ? `${formatTokenAmount(balance.value, balance.decimals, 4)} QMS`
                : "Welcome to NEXORA"}
            </h2>
            <p className="text-xs sm:text-sm text-[#545963]">
              {isConnected
                ? "Live balance from QMS Testnet RPC — manage transfers, DeFi swaps, payments, and AI tools."
                : "Connect your wallet to view live balances and execute verified on-chain actions."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/wallet">
              <Button size="sm">
                <Wallet className="h-3.5 w-3.5" /> Wallet
              </Button>
            </Link>
            <Link href="/defi">
              <Button size="sm" variant="outline" className="bg-white">
                <ArrowLeftRight className="h-3.5 w-3.5" /> Swap
              </Button>
            </Link>
            <Link href="/payments">
              <Button size="sm" variant="outline" className="bg-white">
                <QrCode className="h-3.5 w-3.5" /> Payments
              </Button>
            </Link>
            <Link href="/ai-hub">
              <Button size="sm" variant="outline" className="bg-white">
                <Sparkles className="h-3.5 w-3.5" /> AI Hub
              </Button>
            </Link>
          </div>
        </div>
      </Card>

      {/* Live QMS Network Telemetry KPIs */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-extrabold text-[#171C26]">Live QMS Network Pulse</h3>
            <p className="text-xs text-[#545963]">
              Real-time metrics streamed directly from QMS Testnet RPC.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => void refreshNow()}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#545963]">
                Latest Block
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[#EEF4FC] border border-[#C7DAFA] text-[#003579]">
                <Blocks className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 font-mono text-2xl font-extrabold text-[#171C26]">
              {blockNumber !== null ? `#${formatNumber(blockNumber)}` : <Skeleton className="h-7 w-28" />}
            </div>
            <p className="mt-1 text-xs text-[#545963]">
              {chainIdVerified ? "Chain ID 19480 verified" : "Verifying chain ID…"}
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#545963]">
                Gas Price
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[#F2F4F7] border border-[#DDE1E9] text-[#04489F]">
                <Fuel className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 font-mono text-2xl font-extrabold text-[#171C26]">
              {gasPriceGwei !== null ? `${gasPriceGwei}` : <Skeleton className="h-7 w-24" />}
              {gasPriceGwei !== null && (
                <span className="ml-1 text-xs font-semibold text-[#545963]">Gwei</span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#545963]">Current network gas fee</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#545963]">
                RPC Latency
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[#EEF4FC] border border-[#C7DAFA] text-[#1973E6]">
                <Gauge className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 font-mono text-2xl font-extrabold text-[#171C26]">
              {latencyMs !== null ? `${latencyMs}` : <Skeleton className="h-7 w-20" />}
              {latencyMs !== null && (
                <span className="ml-1 text-xs font-semibold text-[#545963]">ms</span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#545963]">
              Mode:{" "}
              {transportMode === "ws"
                ? "WebSocket + HTTP"
                : transportMode === "http"
                  ? "HTTP Polling"
                  : "Reconnecting"}
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#545963]">
                Avg Tx / Block
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[#F2F4F7] border border-[#DDE1E9] text-[#003579]">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 font-mono text-2xl font-extrabold text-[#171C26]">
              {avgTxPerBlock !== null ? avgTxPerBlock : "—"}
            </div>
            <p className="mt-1 text-xs text-[#545963]">
              {lastUpdatedAt ? `Synced ${formatRelativeTime(lastUpdatedAt)}` : "Auto-refresh every 6s"}
            </p>
          </Card>
        </div>
      </section>

      {/* Live Block Activity Bar Chart + Recent Blocks */}
      <section className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Live Block Activity</CardTitle>
              <CardDescription>
                Transactions per block across latest {recentBlocks.length || "—"} QMS blocks.
              </CardDescription>
            </div>
            <Link href="/ai-hub">
              <Button variant="ghost" size="sm">
                Full Explorer <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {recentBlocks.length === 0 ? (
              <Skeleton className="h-36 w-full" />
            ) : (
              <div className="flex items-end gap-2.5 sm:gap-4 h-40 pt-3 pb-1 px-1">
                {[...recentBlocks]
                  .slice(0, 8)
                  .reverse()
                  .map((b) => {
                    const pct = Math.max(10, Math.round((b.txCount / maxTxCount) * 100));
                    return (
                      <a
                        key={b.number.toString()}
                        href={getExplorerBlockUrl(b.number)}
                        target="_blank"
                        rel="noreferrer"
                        title={`Block #${b.number.toString()}: ${b.txCount} transactions`}
                        className="group flex flex-1 flex-col items-center justify-end h-full gap-1.5"
                      >
                        <span className="font-mono text-[10px] font-semibold text-[#545963] group-hover:text-[#003579]">
                          {b.txCount}
                        </span>
                        <div className="w-full max-w-[44px] flex-1 flex items-end rounded-[10px] bg-[#F2F4F7] overflow-hidden">
                          <div
                            style={{ height: `${pct}%` }}
                            className="w-full rounded-t-[10px] bg-gradient-to-t from-[#003579] via-[#0C5BC0] to-[#38BDF8] transition-all duration-500 group-hover:brightness-110"
                          />
                        </div>
                        <span className="font-mono text-[10px] text-[#545963] truncate max-w-full">
                          #{b.number.toString().slice(-4)}
                        </span>
                      </a>
                    );
                  })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent QMS Blocks</CardTitle>
              <CardDescription>Click any block to inspect on QMS Scan.</CardDescription>
            </div>
            <Badge variant="default">
              <Activity className="h-3 w-3 text-[#1973E6]" /> Live
            </Badge>
          </CardHeader>
          <CardContent>
            {recentBlocks.length === 0 ? (
              <div className="space-y-2.5">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <div className="divide-y divide-[#E0E4EB]">
                {recentBlocks.slice(0, 5).map((block) => (
                  <a
                    key={block.number.toString()}
                    href={getExplorerBlockUrl(block.number)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-3 rounded-[10px] px-2 py-2.5 transition hover:bg-[#F7F8FA]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#EEF4FC] border border-[#C7DAFA] text-[#003579]">
                        <Blocks className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-mono text-sm font-bold text-[#003579]">
                          #{formatNumber(block.number)}
                        </span>
                        <p className="truncate font-mono text-[11px] text-[#545963]">
                          {shortenHash(block.hash, 7)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-right text-xs">
                      <span className="rounded-[8px] bg-[#F2F4F7] border border-[#DDE1E9] px-2 py-0.5 font-semibold text-[#171C26]">
                        {block.txCount} tx
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </a>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Quick Action Bar */}
      <Card className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#EEF4FC] via-white to-[#F7F8FA]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#003579] text-white">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#171C26]">
              Send payments, QR invoices, or claimable Gift Links
            </p>
            <p className="text-xs text-[#545963]">
              Every transaction requires explicit approval in your connected wallet.
            </p>
          </div>
        </div>
        <Link href="/payments">
          <Button>Open Payments</Button>
        </Link>
      </Card>
    </div>
  );
}
