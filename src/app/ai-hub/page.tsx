"use client";

import React, { useCallback, useEffect, useState } from "react";
import { formatEther, formatGwei } from "viem";
import {
  Activity,
  Blocks,
  Cpu,
  ExternalLink,
  Gauge,
  Loader2,
  Network,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wifi,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useQmsNetwork } from "@/hooks/use-qms-network";
import { qmsHttpClient } from "@/lib/qms/client";
import {
  QMS_NETWORK_CONFIG,
  getExplorerAddressUrl,
  getExplorerBlockUrl,
  getExplorerTxUrl,
} from "@/lib/qms/chain";
import { cn, formatNumber, formatRelativeTime, shortenAddress, shortenHash } from "@/lib/utils";

type AiHubTab = "assistant" | "explorer" | "rpc" | "compute";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  mode?: string;
}

interface InspectionResult {
  kind: "tx" | "block" | "address";
  summary: Array<{ label: string; value: string }>;
  explorerUrl: string;
}

interface ComputeTelemetry {
  ok: boolean;
  clientVersion: string;
  peerCount: number | null;
  syncing: boolean;
  latestBlock: string;
  avgBlockTimeSec: number | null;
  tps: number | null;
  avgGasUtilPct: number | null;
  totalTxsSampled: number;
  blocksSampled: number;
  activeProducers: string[];
  recentMetrics: Array<{
    number: string;
    txCount: number;
    gasUtilPct: number;
    miner: string;
    timestamp: number;
  }>;
  latencyMs: number;
}

export default function AiHubPage() {
  const {
    status,
    transportMode,
    chainId,
    chainIdVerified,
    blockNumber,
    recentBlocks,
    gasPriceGwei,
    latencyMs,
    lastUpdatedAt,
    isStale,
    error,
    reconnectAttempts,
    refreshNow,
  } = useQmsNetwork();

  const [tab, setTab] = useState<AiHubTab>("assistant");

  // AI Assistant state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Welcome to NEXORA AI Hub. Ask about QMS Network status, or paste any QMS transaction hash (0x… 64 hex) or address (0x… 40 hex) for live on-chain inspection. I never execute transactions without your explicit wallet approval.",
    },
  ]);
  const [prompt, setPrompt] = useState("");
  const [thinking, setThinking] = useState(false);

  // Explorer Inspector state
  const [query, setQuery] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<InspectionResult | null>(null);
  const [inspectErr, setInspectErr] = useState<string | null>(null);

  // Live Compute & Node Telemetry state
  const [compute, setCompute] = useState<ComputeTelemetry | null>(null);
  const [computeLoading, setComputeLoading] = useState(false);
  const [computeErr, setComputeErr] = useState<string | null>(null);

  const loadComputeTelemetry = useCallback(async () => {
    setComputeLoading(true);
    setComputeErr(null);
    try {
      const res = await fetch("/api/network/compute");
      const data = (await res.json()) as ComputeTelemetry & { error?: string };
      if (!res.ok || !data.ok) {
        setComputeErr(data.error ?? "Failed to fetch live node telemetry.");
      } else {
        setCompute(data);
      }
    } catch {
      setComputeErr("Unable to reach compute telemetry endpoint.");
    } finally {
      setComputeLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "compute" && !compute) {
      void loadComputeTelemetry();
    }
  }, [tab, compute, loadComputeTelemetry]);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = prompt.trim();
    if (!clean || thinking) return;

    setMessages((prev) => [...prev, { role: "user", content: clean }]);
    setPrompt("");
    setThinking(true);
    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: clean }),
      });
      const data = (await res.json()) as { reply?: string; mode?: string; error?: string };
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply ?? data.error ?? "Unable to respond right now.",
          mode: data.mode,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Network error reaching AI Hub API route." },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    setInspectErr(null);
    setInspection(null);
    if (!trimmed) return;

    setInspecting(true);
    try {
      if (/^0x[a-fA-F0-9]{64}$/.test(trimmed)) {
        const hash = trimmed as `0x${string}`;
        const [tx, receipt] = await Promise.all([
          qmsHttpClient.getTransaction({ hash }).catch(() => null),
          qmsHttpClient.getTransactionReceipt({ hash }).catch(() => null),
        ]);
        if (!tx) {
          setInspectErr("Transaction hash not found on QMS Testnet.");
          return;
        }
        setInspection({
          kind: "tx",
          explorerUrl: getExplorerTxUrl(hash),
          summary: [
            { label: "Hash", value: tx.hash },
            { label: "Status", value: receipt ? receipt.status.toUpperCase() : "PENDING" },
            { label: "Block", value: receipt ? `#${receipt.blockNumber.toString()}` : "Pending" },
            { label: "From", value: tx.from },
            { label: "To", value: tx.to ?? "Contract Creation" },
            { label: "Value", value: `${formatEther(tx.value)} QMS` },
            { label: "Gas Price", value: tx.gasPrice ? `${Number(formatGwei(tx.gasPrice)).toFixed(3)} Gwei` : "EIP-1559" },
            { label: "Gas Used", value: receipt ? receipt.gasUsed.toString() : "Pending" },
            { label: "Nonce", value: String(tx.nonce) },
          ],
        });
      } else if (/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
        const addr = trimmed as `0x${string}`;
        const [balance, txCount, code] = await Promise.all([
          qmsHttpClient.getBalance({ address: addr }),
          qmsHttpClient.getTransactionCount({ address: addr }),
          qmsHttpClient.getCode({ address: addr }),
        ]);
        const isContract = Boolean(code && code !== "0x");
        setInspection({
          kind: "address",
          explorerUrl: getExplorerAddressUrl(addr),
          summary: [
            { label: "Address", value: addr },
            { label: "Type", value: isContract ? `Smart Contract (${((code!.length - 2) / 2)} bytes)` : "EOA Wallet" },
            { label: "Live Balance", value: `${formatEther(balance)} QMS` },
            { label: "Nonce / Tx Count", value: String(txCount) },
          ],
        });
      } else if (/^\d+$/.test(trimmed)) {
        const num = BigInt(trimmed);
        const block = await qmsHttpClient.getBlock({ blockNumber: num });
        setInspection({
          kind: "block",
          explorerUrl: getExplorerBlockUrl(num),
          summary: [
            { label: "Block Number", value: `#${block.number.toString()}` },
            { label: "Block Hash", value: block.hash },
            { label: "Timestamp", value: new Date(Number(block.timestamp) * 1000).toUTCString() },
            { label: "Transactions", value: String(block.transactions.length) },
            { label: "Gas Used / Limit", value: `${block.gasUsed.toString()} / ${block.gasLimit.toString()}` },
            { label: "Validator / Miner", value: block.miner },
          ],
        });
      } else {
        setInspectErr("Enter a valid QMS tx hash (0x…64), address (0x…40), or block number.");
      }
    } catch {
      setInspectErr("Unable to fetch item from QMS Testnet RPC.");
    } finally {
      setInspecting(false);
    }
  };

  const tabs: Array<{ id: AiHubTab; label: string; icon: React.ElementType }> = [
    { id: "assistant", label: "AI Assistant", icon: Sparkles },
    { id: "explorer", label: "Network Explorer", icon: Blocks },
    { id: "rpc", label: "RPC & Dev Tools", icon: Terminal },
    { id: "compute", label: "Useful-Work / Compute", icon: Cpu },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1.5 rounded-[14px] border border-[#DDE1E9] bg-[#F2F4F7] p-1 w-fit overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer",
                tab === t.id
                  ? "bg-[#003579] text-white shadow-sm"
                  : "text-[#171C26]/65 hover:text-[#171C26] hover:bg-white/60"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* AI ASSISTANT TAB */}
      {tab === "assistant" && (
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-[#E0E4EB] bg-[#F7F8FA]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-gradient-to-br from-[#003579] to-[#1973E6] text-white">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle>NEXORA Blockchain Assistant</CardTitle>
                  <CardDescription>
                    Grounded in live QMS Testnet RPC data. Read-only — never executes transactions.
                  </CardDescription>
                </div>
              </div>
              <Badge variant="success">
                <ShieldCheck className="h-3 w-3" /> Safe Read-Only
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-[420px] overflow-y-auto space-y-3 p-5 bg-[#F9FAFB]">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[85%] rounded-[16px] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap",
                      m.role === "user"
                        ? "bg-[#003579] text-white"
                        : "border border-[#DDE1E9] bg-white text-[#171C26] shadow-2xs"
                    )}
                  >
                    {m.content}
                    {m.mode && (
                      <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#545963]/70">
                        Source: {m.mode === "gemini" ? "Gemini + Live QMS RPC" : "Direct QMS RPC"}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {thinking && (
                <div className="flex items-center gap-2 text-xs text-[#545963]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Querying live RPC &amp; assistant…
                </div>
              )}
            </div>
            <form onSubmit={handleAsk} className="flex gap-2 border-t border-[#E0E4EB] bg-white p-4">
              <Input
                placeholder="Ask about QMS Testnet or paste a 0x tx hash / address…"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
              <Button type="submit" disabled={thinking || !prompt.trim()}>
                <Send className="h-4 w-4" />
                Ask
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* NETWORK EXPLORER TAB */}
      {tab === "explorer" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Block, Transaction &amp; Address Inspector</CardTitle>
              <CardDescription>
                Inspect live records directly from QMS Testnet RPC ({QMS_NETWORK_CONFIG.rpcHttp}).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleInspect} className="flex flex-wrap sm:flex-nowrap gap-2">
                <Input
                  placeholder="Enter block number, 0x address, or 0x transaction hash"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="font-mono text-xs sm:text-sm"
                />
                <Button type="submit" disabled={inspecting}>
                  {inspecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  Inspect
                </Button>
              </form>

              {inspectErr && (
                <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {inspectErr}
                </p>
              )}

              {inspection && (
                <div className="rounded-[16px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <Badge variant="default" className="uppercase">
                      {inspection.kind} verified
                    </Badge>
                    <a
                      href={inspection.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#003579] hover:underline"
                    >
                      Open in QMS Scan <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="divide-y divide-[#E0E4EB]">
                    {inspection.summary.map((row) => (
                      <div key={row.label} className="flex flex-wrap justify-between gap-2 py-2 text-xs">
                        <span className="font-semibold text-[#545963]">{row.label}</span>
                        <span className="font-mono text-[#171C26] break-all text-right">
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent Blocks Stream</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-[#E0E4EB]">
              {recentBlocks.map((b) => (
                <div key={b.number.toString()} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-mono text-sm font-bold text-[#003579]">
                      #{formatNumber(b.number)}
                    </p>
                    <p className="font-mono text-[#545963]">{shortenHash(b.hash, 10)}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="rounded-[8px] bg-[#F2F4F7] border border-[#DDE1E9] px-2 py-0.5 font-semibold text-[#003579]">
                      {b.txCount} tx{b.txCount === 1 ? "" : "s"}
                    </span>
                    <span className="text-[#545963]">
                      {formatRelativeTime(Number(b.timestamp) * 1000)}
                    </span>
                    <a href={getExplorerBlockUrl(b.number)} target="_blank" rel="noreferrer" className="text-[#003579]">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* RPC STATUS & DEV TOOLS TAB */}
      {tab === "rpc" && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Live RPC Diagnostics</CardTitle>
                <CardDescription>Real-time health metrics from central QMS config.</CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => void refreshNow()}>
                <RefreshCw className="h-3.5 w-3.5" /> Probe
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {[
                { label: "Status", value: status.toUpperCase() },
                { label: "Transport Mode", value: transportMode.toUpperCase() },
                { label: "Chain ID", value: `${chainId ?? "—"} (${chainIdVerified ? "verified" : "unverified"})` },
                { label: "Latest Block", value: blockNumber !== null ? `#${formatNumber(blockNumber)}` : "—" },
                { label: "Gas Price", value: gasPriceGwei ? `${gasPriceGwei} Gwei` : "—" },
                { label: "Latency", value: latencyMs !== null ? `${latencyMs} ms` : "—" },
                { label: "Stale Indicator", value: isStale ? "STALE" : "FRESH" },
                { label: "Reconnect Attempts", value: String(reconnectAttempts) },
                { label: "Last Updated", value: lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString() : "—" },
              ].map((row) => (
                <div key={row.label} className="flex justify-between gap-3 rounded-[12px] bg-[#F7F8FA] border border-[#E0E4EB] px-3.5 py-2.5">
                  <span className="text-[#545963]">{row.label}</span>
                  <span className="font-mono font-semibold text-[#171C26]">{row.value}</span>
                </div>
              ))}
              {error && (
                <p className="rounded-[12px] bg-amber-50 border border-amber-200 px-3 py-2 text-amber-800">
                  {error}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Network Endpoints</CardTitle>
              <CardDescription>Copy verified QMS Testnet developer config.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {[
                { label: "HTTP RPC", value: QMS_NETWORK_CONFIG.rpcHttp },
                { label: "WebSocket RPC", value: QMS_NETWORK_CONFIG.rpcWs },
                { label: "Chain ID", value: `${QMS_NETWORK_CONFIG.chainId} (${QMS_NETWORK_CONFIG.chainIdHex})` },
                { label: "Currency", value: `${QMS_NETWORK_CONFIG.symbol} (18 decimals)` },
                { label: "Block Explorer", value: QMS_NETWORK_CONFIG.explorerUrl },
              ].map((item) => (
                <div key={item.label} className="rounded-[12px] border border-[#E0E4EB] bg-[#F7F8FA] p-3">
                  <p className="font-semibold text-[#545963]">{item.label}</p>
                  <p className="mt-1 font-mono text-[#171C26] break-all">{item.value}</p>
                </div>
              ))}
              <div className="flex items-center gap-2 rounded-[12px] bg-[#EEF4FC] border border-[#C7DAFA] px-3 py-2 text-[#003579]">
                <Wifi className="h-4 w-4" />
                <span>Single source of truth: <code>src/lib/qms/chain.ts</code></span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* USEFUL-WORK / COMPUTE TAB — LIVE QMS NODE & BLOCK TELEMETRY */}
      {tab === "compute" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant="success">
                <Activity className="h-3.5 w-3.5" /> Live QMS Node Telemetry
              </Badge>
              <Badge variant="warning">PoUW Job API: Not Public Yet</Badge>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadComputeTelemetry()}
              disabled={computeLoading}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", computeLoading && "animate-spin")} />
              Refresh Telemetry
            </Button>
          </div>

          {computeErr && (
            <div className="rounded-[14px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {computeErr}
            </div>
          )}

          {/* 4 Live Compute & Network KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="p-5">
              <div className="flex items-center justify-between text-xs text-[#545963]">
                <span className="font-semibold uppercase tracking-wider">Node Client</span>
                <Cpu className="h-4 w-4 text-[#003579]" />
              </div>
              <p className="mt-2 font-mono text-sm font-bold text-[#171C26] truncate">
                {compute?.clientVersion ?? (computeLoading ? "Loading…" : "—")}
              </p>
              <p className="mt-1 text-xs text-[#545963]">
                {compute ? (compute.syncing ? "Syncing…" : "Fully synced") : "web3_clientVersion"}
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-xs text-[#545963]">
                <span className="font-semibold uppercase tracking-wider">Active Peers</span>
                <Network className="h-4 w-4 text-[#1973E6]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-extrabold text-[#003579]">
                {compute?.peerCount ?? "—"}
              </p>
              <p className="mt-1 text-xs text-[#545963]">Live net_peerCount</p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-xs text-[#545963]">
                <span className="font-semibold uppercase tracking-wider">Live TPS</span>
                <Gauge className="h-4 w-4 text-[#0C5BC0]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-extrabold text-[#171C26]">
                {compute?.tps !== null && compute?.tps !== undefined ? `${compute.tps}` : "—"}
              </p>
              <p className="mt-1 text-xs text-[#545963]">
                Avg block time: {compute?.avgBlockTimeSec ?? "—"}s
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-xs text-[#545963]">
                <span className="font-semibold uppercase tracking-wider">Avg Gas Load</span>
                <Activity className="h-4 w-4 text-[#003579]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-extrabold text-[#171C26]">
                {compute?.avgGasUtilPct !== null && compute?.avgGasUtilPct !== undefined
                  ? `${compute.avgGasUtilPct}%`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-[#545963]">
                {compute ? `${compute.totalTxsSampled} txs across ${compute.blocksSampled} blocks` : "Sampling…"}
              </p>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <Card>
              <CardHeader>
                <CardTitle>Recent Block Compute Load</CardTitle>
                <CardDescription>
                  Real gas utilization &amp; throughput per block on QMS Testnet (no mock jobs).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {compute?.recentMetrics.map((m) => (
                  <div key={m.number} className="space-y-1.5 text-xs">
                    <div className="flex justify-between items-center">
                      <a
                        href={getExplorerBlockUrl(m.number)}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono font-bold text-[#003579] hover:underline"
                      >
                        #{formatNumber(Number(m.number))}
                      </a>
                      <span className="text-[#545963]">
                        {m.txCount} txs · <strong className="font-mono text-[#171C26]">{m.gasUtilPct.toFixed(1)}% gas</strong>
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#F2F4F7] overflow-hidden">
                      <div
                        style={{ width: `${Math.max(4, Math.min(100, m.gasUtilPct))}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-[#003579] via-[#1973E6] to-[#38BDF8] transition-all duration-500"
                      />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Active Block Producers &amp; PoUW</CardTitle>
                <CardDescription>Live producers observed on sampled blocks.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="space-y-2">
                  {compute?.activeProducers.map((p) => (
                    <a
                      key={p}
                      href={getExplorerAddressUrl(p)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-[12px] border border-[#E0E4EB] bg-[#F7F8FA] px-3 py-2 font-mono text-[#003579] hover:bg-[#EEF4FC]"
                    >
                      <span>{shortenAddress(p, 8)}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>

                <div className="rounded-[14px] border border-[#DDE1E9] bg-[#F2F4F7] p-3.5 text-[#545963] leading-relaxed">
                  <p className="font-bold text-[#171C26]">About PoUW Compute Jobs</p>
                  <p className="mt-1">
                    Custom RPC methods (<code>qms_status</code>, <code>pouw_status</code>,{" "}
                    <code>qms_getWork</code>) currently return HTTP 400 on QMS Testnet. Live node
                    metrics above are 100% real; compute job submission activates once QMS publishes
                    the public PoUW API.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
