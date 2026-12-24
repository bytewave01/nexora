"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  useAccount,
  useBalance,
  useChainId,
  useEstimateGas,
  useSendTransaction,
  useWaitForTransactionReceipt,
} from "wagmi";
import { formatEther, parseEther, type Address } from "viem";
import { ERC20_MIN_ABI, QMS_TOKENS } from "@/lib/qms/defi";
import { qmsHttpClient } from "@/lib/qms/client";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  BookUser,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Skeleton } from "@/components/ui/input";
import {
  QMS_NETWORK_CONFIG,
  getExplorerAddressUrl,
  getExplorerTxUrl,
  isQmsChain,
} from "@/lib/qms/chain";
import {
  cn,
  formatTokenAmount,
  isValidEvmAddress,
  parseSafePositiveDecimal,
  safeErrorMessage,
  shortenAddress,
  shortenHash,
} from "@/lib/utils";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import { useQmsNetwork } from "@/hooks/use-qms-network";

type WalletTab = "overview" | "send" | "receive" | "history" | "contacts";

interface ContactRecord {
  id: string;
  label: string;
  contact_address: string;
  note: string | null;
}

interface TxMetadataRecord {
  id: string;
  tx_hash: string;
  tx_type: string;
  counterparty: string | null;
  amount_raw: string | null;
  token_symbol: string;
  note: string | null;
  status: string;
  block_number: number | null;
  created_at: string;
}

export default function WalletPage() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { gasPriceWei } = useQmsNetwork();

  const [tab, setTab] = useState<WalletTab>("overview");
  const [copied, setCopied] = useState(false);

  // Send state
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  // Live ERC-20 balances (USDC, USDT, WETH, WBTC)
  const [erc20Balances, setErc20Balances] = useState<Record<string, bigint>>({});

  // DB state (clearly separated from live on-chain balance)
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [txHistory, setTxHistory] = useState<TxMetadataRecord[]>([]);
  const [dbReady, setDbReady] = useState<{ configured: boolean; authenticated: boolean }>({
    configured: true,
    authenticated: false,
  });
  const [newLabel, setNewLabel] = useState("");
  const [newAddr, setNewAddr] = useState("");
  const [newNote, setNewNote] = useState("");
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSaving, setContactSaving] = useState(false);

  const wrongNetwork = isConnected && !isQmsChain(chainId);

  const {
    data: balance,
    isLoading: balanceLoading,
    refetch: refetchBalance,
    isFetching: balanceFetching,
  } = useBalance({
    address,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: {
      enabled: Boolean(address),
      refetchInterval: 10_000,
    },
  });

  const validRecipient = isValidEvmAddress(recipient);
  const safeAmount = parseSafePositiveDecimal(amount);
  const parsedWei = safeAmount ? parseEther(safeAmount) : undefined;

  const { data: estimatedGas } = useEstimateGas({
    to: validRecipient ? (recipient.trim() as `0x${string}`) : undefined,
    value: parsedWei,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: {
      enabled: Boolean(isConnected && !wrongNetwork && validRecipient && parsedWei),
    },
  });

  const {
    data: txHash,
    sendTransaction,
    isPending: isSending,
    error: sendError,
    reset: resetSend,
  } = useSendTransaction();

  const {
    data: receipt,
    isLoading: isConfirming,
    isSuccess: isConfirmed,
    isError: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(txHash) },
  });

  const loadDbData = useCallback(async () => {
    try {
      const [cRes, tRes] = await Promise.all([
        fetch("/api/address-book"),
        fetch("/api/tx-metadata"),
      ]);
      const cData = (await cRes.json()) as {
        supabaseConfigured?: boolean;
        authenticated?: boolean;
        contacts?: ContactRecord[];
      };
      const tData = (await tRes.json()) as {
        records?: TxMetadataRecord[];
      };
      setDbReady({
        configured: cData.supabaseConfigured !== false,
        authenticated: Boolean(cData.authenticated),
      });
      setContacts(cData.contacts ?? []);
      setTxHistory(tData.records ?? []);
    } catch {
      // Leave graceful empty state
    }
  }, []);

  useEffect(() => {
    void loadDbData();
  }, [loadDbData, address]);

  useEffect(() => {
    if (!address) {
      setErc20Balances({});
      return;
    }
    let cancelled = false;
    const loadErc20 = async () => {
      try {
        const rows = await Promise.all(
          QMS_TOKENS.filter((t) => t.address !== "native").map(async (t) => {
            const bal = await qmsHttpClient.readContract({
              address: t.address as Address,
              abi: ERC20_MIN_ABI,
              functionName: "balanceOf",
              args: [address],
            });
            return [t.symbol, bal as bigint] as const;
          })
        );
        if (cancelled) return;
        const map: Record<string, bigint> = {};
        for (const [sym, val] of rows) map[sym] = val;
        setErc20Balances(map);
      } catch {
        // Keep last balances on transient RPC hiccup
      }
    };
    void loadErc20();
    return () => {
      cancelled = true;
    };
  }, [address, isConfirmed]);

  // Persist tx metadata after broadcast & receipt confirmation
  useEffect(() => {
    if (!txHash || !address || !dbReady.authenticated) return;
    void fetch("/api/tx-metadata", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        txHash,
        txType: "send",
        counterparty: validRecipient ? recipient.trim() : null,
        amountRaw: safeAmount,
        tokenSymbol: "QMS",
        note: memo.trim() || null,
      }),
    }).then(() => {
      void loadDbData();
      if (isConfirmed) void refetchBalance();
    });
  }, [txHash, isConfirmed, address, dbReady.authenticated, validRecipient, recipient, safeAmount, memo, loadDbData, refetchBalance]);

  const handleCopyAddress = async () => {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleReviewSend = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!isConnected || !address) {
      setFormError("Please connect your wallet first.");
      return;
    }
    if (wrongNetwork) {
      setFormError(`Please switch your wallet to QMS Testnet (Chain ID ${QMS_NETWORK_CONFIG.chainId}).`);
      return;
    }
    if (!validRecipient) {
      setFormError("Enter a valid EVM recipient address (0x…).");
      return;
    }
    if (!safeAmount || !parsedWei) {
      setFormError("Enter a valid positive QMS amount.");
      return;
    }
    if (balance && parsedWei > balance.value) {
      setFormError("Insufficient QMS balance for this transfer.");
      return;
    }
    resetSend();
    setReviewOpen(true);
  };

  const handleExecuteSend = () => {
    if (!validRecipient || !parsedWei) return;
    sendTransaction({
      to: recipient.trim() as `0x${string}`,
      value: parsedWei,
      chainId: QMS_NETWORK_CONFIG.chainId,
    });
    setReviewOpen(false);
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    if (!newLabel.trim()) {
      setContactError("Contact label is required.");
      return;
    }
    if (!isValidEvmAddress(newAddr)) {
      setContactError("Enter a valid EVM wallet address.");
      return;
    }
    setContactSaving(true);
    try {
      const res = await fetch("/api/address-book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: newLabel.trim(),
          contactAddress: newAddr.trim(),
          note: newNote.trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setContactError(data.error ?? "Failed to save contact.");
        return;
      }
      setNewLabel("");
      setNewAddr("");
      setNewNote("");
      await loadDbData();
    } catch {
      setContactError("Network error while saving contact.");
    } finally {
      setContactSaving(false);
    }
  };

  const handleDeleteContact = async (id: string) => {
    await fetch(`/api/address-book?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadDbData();
  };

  const estimatedFeeQms =
    estimatedGas && gasPriceWei
      ? formatEther(estimatedGas * gasPriceWei)
      : null;

  const tabs: Array<{ id: WalletTab; label: string; icon: React.ElementType }> = [
    { id: "overview", label: "Overview", icon: Wallet },
    { id: "send", label: "Send", icon: Send },
    { id: "receive", label: "Receive", icon: ArrowDownLeft },
    { id: "history", label: "History", icon: History },
    { id: "contacts", label: "Address Book", icon: BookUser },
  ];

  return (
    <div className="space-y-6">
      {/* Sub-navigation Pill Bar (AchSwap-inspired) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-[14px] border border-[#DDE1E9] bg-[#F2F4F7] p-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer",
                  active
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

        {isConnected && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetchBalance()}
            disabled={balanceFetching}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", balanceFetching && "animate-spin")} />
            Refresh Balance
          </Button>
        )}
      </div>

      {/* Wallet not connected banner */}
      {!isConnected ? (
        <Card className="p-8 sm:p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white shadow-md">
            <Wallet className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-[#0B1B3F]">
            Connect your wallet to manage QMS assets
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            View live balances directly from QMS Testnet RPC, estimate gas, send
            transfers with explicit wallet approval, and verify receipts.
          </p>
          <div className="mt-6 flex justify-center">
            <ConnectWalletButton />
          </div>
        </Card>
      ) : (
        <>
          {wrongNetwork && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-rose-600" />
                <span>
                  Your wallet is on Chain ID {chainId}. Switch to QMS Testnet (
                  {QMS_NETWORK_CONFIG.chainId}) before sending transactions.
                </span>
              </div>
              <ConnectWalletButton compact />
            </div>
          )}

          {/* OVERVIEW TAB */}
          {tab === "overview" && (
            <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
              <Card className="relative overflow-hidden">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gradient-to-br from-violet-200/40 to-cyan-200/45 blur-3xl"
                />
                <CardHeader className="relative">
                  <div className="flex items-center justify-between">
                    <CardDescription>Live Native Balance</CardDescription>
                    <Badge variant="success">QMS Testnet</Badge>
                  </div>
                  <div className="mt-2 font-mono text-4xl font-extrabold tracking-tight text-[#0B1B3F]">
                    {balanceLoading ? (
                      <Skeleton className="h-10 w-44" />
                    ) : (
                      <>
                        {balance ? formatTokenAmount(balance.value, balance.decimals, 6) : "—"}
                        <span className="ml-2 text-lg font-bold text-indigo-600">QMS</span>
                      </>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono">{address}</span>
                    <button
                      type="button"
                      onClick={handleCopyAddress}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[#0F2D6B] hover:bg-[#EEF4FF] cursor-pointer"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </CardHeader>
                <CardContent className="relative flex flex-wrap gap-3 pt-2">
                  <Button onClick={() => setTab("send")}>
                    <ArrowUpRight className="h-4 w-4" />
                    Send QMS
                  </Button>
                  <Button variant="secondary" onClick={() => setTab("receive")}>
                    <ArrowDownLeft className="h-4 w-4" />
                    Receive
                  </Button>
                  <a href={getExplorerAddressUrl(address ?? "")} target="_blank" rel="noreferrer">
                    <Button variant="outline">
                      <ExternalLink className="h-4 w-4" />
                      QMS Scan
                    </Button>
                  </a>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Assets on QMS Testnet</CardTitle>
                  <CardDescription>
                    Live native &amp; verified QWAP ERC-20 token balances.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {QMS_TOKENS.map((t) => {
                    const raw = t.address === "native" ? balance?.value : erc20Balances[t.symbol];
                    return (
                      <div
                        key={t.symbol}
                        className="flex items-center justify-between rounded-[14px] border border-[#DDE1E9] bg-[#F7F8FA] px-3.5 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full overflow-hidden bg-white",
                              t.isWrappedNative
                                ? "ring-2 ring-[#003579]/75"
                                : "ring-1 ring-[#DDE1E9]"
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={t.logoUrl}
                              alt={t.symbol}
                              className="h-full w-full object-cover"
                            />
                          </span>
                          <div>
                            <p className="text-sm font-bold text-[#171C26]">{t.symbol}</p>
                            <p className="text-[11px] text-[#545963]">{t.name}</p>
                          </div>
                        </div>
                        <p className="font-mono text-sm font-bold text-[#003579]">
                          {raw !== undefined ? formatTokenAmount(raw, t.decimals, 4) : "—"}
                        </p>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
          )}

          {/* SEND TAB */}
          {tab === "send" && (
            <div className="mx-auto max-w-xl">
              <Card>
                <CardHeader>
                  <CardTitle>Send QMS</CardTitle>
                  <CardDescription>
                    Transactions are signed and approved explicitly in your connected wallet.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleReviewSend} className="space-y-4">
                    <div className="rounded-2xl border border-[#DCE6F5] bg-[#F6F9FF] p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Recipient Address</span>
                        {contacts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setTab("contacts")}
                            className="text-[#0F2D6B] hover:underline cursor-pointer"
                          >
                            Address Book ({contacts.length})
                          </button>
                        )}
                      </div>
                      <Input
                        placeholder="0x..."
                        value={recipient}
                        onChange={(e) => setRecipient(e.target.value)}
                        className="bg-white font-mono text-xs sm:text-sm"
                      />
                    </div>

                    <div className="rounded-2xl border border-[#DCE6F5] bg-[#F6F9FF] p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Amount (QMS)</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (!balance) return;
                            const reserve = 1000000000000000n; // leave 0.001 QMS gas cushion
                            const max = balance.value > reserve ? balance.value - reserve : 0n;
                            setAmount(formatEther(max));
                          }}
                          className="text-[#0F2D6B] hover:underline cursor-pointer"
                        >
                          Available: {balance ? formatTokenAmount(balance.value, balance.decimals, 4) : "—"} QMS
                        </button>
                      </div>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="bg-white font-mono text-lg font-bold h-12"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                        Optional Note (app metadata only)
                      </label>
                      <Input
                        placeholder="e.g. Testnet reimbursement"
                        value={memo}
                        onChange={(e) => setMemo(e.target.value)}
                        maxLength={200}
                      />
                    </div>

                    {estimatedGas && (
                      <div className="flex items-center justify-between rounded-xl border border-[#E2EBF6] bg-[#F8FBFF] px-3.5 py-2.5 text-xs">
                        <span className="text-slate-500">Estimated Gas</span>
                        <span className="font-mono font-semibold text-[#0F2D6B]">
                          {estimatedGas.toString()} units
                          {estimatedFeeQms ? ` (~${Number(estimatedFeeQms).toFixed(6)} QMS)` : ""}
                        </span>
                      </div>
                    )}

                    {(formError || sendError) && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                        {formError || safeErrorMessage(sendError)}
                      </div>
                    )}

                    <Button type="submit" size="lg" className="w-full" disabled={isSending || wrongNetwork}>
                      {isSending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Awaiting Wallet Approval…
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="h-4 w-4" />
                          Review Transaction
                        </>
                      )}
                    </Button>
                  </form>

                  {/* Transaction Status Tracker */}
                  {txHash && (
                    <div className="mt-5 rounded-2xl border border-[#D4E2F7] bg-[#F4F8FF] p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#0F2D6B]">
                          {isConfirming
                            ? "Confirming on QMS Testnet…"
                            : isConfirmed
                              ? "Receipt Verified On-Chain"
                              : receiptError
                                ? "Receipt Check Failed"
                                : "Transaction Broadcasted"}
                        </span>
                        {isConfirming && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />}
                        {isConfirmed && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                      </div>
                      <p className="font-mono text-xs text-slate-600 break-all">{txHash}</p>
                      {receipt && (
                        <p className="text-xs text-slate-600">
                          Block #{receipt.blockNumber.toString()} · Status:{" "}
                          <strong className={receipt.status === "success" ? "text-emerald-700" : "text-rose-700"}>
                            {receipt.status}
                          </strong>{" "}
                          · Gas used: {receipt.gasUsed.toString()}
                        </p>
                      )}
                      <a
                        href={getExplorerTxUrl(txHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F2D6B] hover:underline"
                      >
                        Inspect on QMS Scan <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Confirmation Modal */}
              {reviewOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060A18]/50 p-4 backdrop-blur-xs">
                  <div className="w-full max-w-md rounded-3xl border border-[#DCE6F5] bg-white p-6 shadow-2xl space-y-4">
                    <h3 className="text-lg font-bold text-[#0B1B3F]">Confirm On-Chain Transfer</h3>
                    <div className="space-y-2 rounded-2xl bg-[#F4F8FD] border border-[#E2EBF6] p-4 text-xs">
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-500">Network</span>
                        <span className="font-semibold text-[#0F2D6B]">QMS Testnet (19480)</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-500">To</span>
                        <span className="font-mono text-slate-800">{shortenAddress(recipient, 6)}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-500">Amount</span>
                        <span className="font-mono font-bold text-[#0B1B3F]">{safeAmount} QMS</span>
                      </div>
                      {estimatedFeeQms && (
                        <div className="flex justify-between gap-3">
                          <span className="text-slate-500">Est. Gas Fee</span>
                          <span className="font-mono text-slate-700">~{Number(estimatedFeeQms).toFixed(6)} QMS</span>
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2.5">
                      <Button variant="outline" className="flex-1" onClick={() => setReviewOpen(false)}>
                        Cancel
                      </Button>
                      <Button className="flex-1" onClick={handleExecuteSend}>
                        Approve in Wallet
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* RECEIVE TAB */}
          {tab === "receive" && address && (
            <div className="mx-auto max-w-md">
              <Card className="text-center">
                <CardHeader>
                  <CardTitle>Receive QMS</CardTitle>
                  <CardDescription>
                    Scan or copy your QMS Testnet wallet address (Chain ID {QMS_NETWORK_CONFIG.chainId}).
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="mx-auto inline-flex rounded-3xl border border-[#DCE6F5] bg-white p-5 shadow-xs">
                    <QRCodeSVG
                      value={`ethereum:${address}@${QMS_NETWORK_CONFIG.chainId}`}
                      size={188}
                      fgColor="#0B1B3F"
                    />
                  </div>
                  <div className="rounded-2xl border border-[#DCE6F5] bg-[#F6F9FF] px-4 py-3 font-mono text-xs break-all text-slate-800">
                    {address}
                  </div>
                  <Button onClick={handleCopyAddress} className="w-full">
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? "Copied Address!" : "Copy Wallet Address"}
                  </Button>
                </CardContent>
              </Card>
            </div>
          )}

          {/* HISTORY TAB */}
          {tab === "history" && (
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Transaction History</CardTitle>
                  <CardDescription>
                    Application database records linked to verified QMS Testnet transaction hashes.
                  </CardDescription>
                </div>
                <a href={getExplorerAddressUrl(address ?? "")} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="outline">
                    Full On-Chain History <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </a>
              </CardHeader>
              <CardContent>
                {!dbReady.configured ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    Supabase is not configured yet. Configure <code>.env.local</code> to persist
                    app transaction metadata, or click <strong>Full On-Chain History</strong> to
                    inspect live history on QMS Scan.
                  </div>
                ) : !dbReady.authenticated ? (
                  <div className="rounded-2xl border border-[#DCE6F5] bg-[#F6F9FF] p-5 text-sm text-slate-600">
                    Sign in with your wallet signature on the{" "}
                    <a href="/profile" className="font-semibold text-[#0F2D6B] underline">
                      Profile
                    </a>{" "}
                    page to load and persist your transaction metadata across devices.
                  </div>
                ) : txHistory.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#CBD8EC] p-8 text-center text-sm text-slate-500">
                    No recorded NEXORA transactions for this wallet yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {txHistory.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold capitalize text-[#0B1B3F]">
                              {item.tx_type}
                            </span>
                            <Badge
                              variant={
                                item.status === "confirmed"
                                  ? "success"
                                  : item.status === "reverted"
                                    ? "danger"
                                    : "warning"
                              }
                            >
                              {item.status}
                            </Badge>
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-slate-500">
                            {shortenHash(item.tx_hash, 8)}
                            {item.counterparty ? ` → ${shortenAddress(item.counterparty)}` : ""}
                          </p>
                          {item.note && (
                            <p className="mt-0.5 text-xs text-slate-600">{item.note}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <p className="font-mono text-sm font-bold text-[#0F2D6B]">
                              {item.amount_raw ? `${item.amount_raw} ${item.token_symbol}` : "—"}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {item.block_number ? `Block #${item.block_number}` : "Pending"}
                            </p>
                          </div>
                          <a
                            href={getExplorerTxUrl(item.tx_hash)}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg p-2 text-slate-400 hover:bg-[#EEF4FF] hover:text-[#0F2D6B]"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* ADDRESS BOOK TAB */}
          {tab === "contacts" && (
            <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
              <Card>
                <CardHeader>
                  <CardTitle>Add Contact</CardTitle>
                  <CardDescription>
                    Save trusted QMS addresses persistently to your wallet profile.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {!dbReady.configured ? (
                    <p className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-800">
                      Configure Supabase in <code>.env.local</code> to enable persistent contacts.
                    </p>
                  ) : !dbReady.authenticated ? (
                    <p className="rounded-xl bg-[#F4F8FF] border border-[#DCE6F5] p-3.5 text-xs text-slate-600">
                      Sign in with your wallet signature on the{" "}
                      <a href="/profile" className="font-semibold text-[#0F2D6B] underline">
                        Profile
                      </a>{" "}
                      page to save contacts.
                    </p>
                  ) : (
                    <form onSubmit={handleAddContact} className="space-y-3">
                      <Input
                        placeholder="Label (e.g. Treasury)"
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                      />
                      <Input
                        placeholder="0x wallet address"
                        value={newAddr}
                        onChange={(e) => setNewAddr(e.target.value)}
                        className="font-mono text-xs"
                      />
                      <Input
                        placeholder="Optional note"
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                      />
                      {contactError && (
                        <p className="text-xs font-medium text-rose-600">{contactError}</p>
                      )}
                      <Button type="submit" className="w-full" disabled={contactSaving}>
                        <Plus className="h-4 w-4" />
                        {contactSaving ? "Saving…" : "Save Contact"}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Saved Contacts</CardTitle>
                  <CardDescription>Click Use to populate the Send form.</CardDescription>
                </CardHeader>
                <CardContent>
                  {contacts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#CBD8EC] p-8 text-center text-sm text-slate-500">
                      No saved contacts yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {contacts.map((c) => (
                        <div
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE6F5] bg-[#F8FBFF] p-3.5"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#0B1B3F]">{c.label}</p>
                            <p className="font-mono text-xs text-slate-500">
                              {shortenAddress(c.contact_address, 6)}
                            </p>
                            {c.note && <p className="text-[11px] text-slate-400">{c.note}</p>}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setRecipient(c.contact_address);
                                setTab("send");
                              }}
                            >
                              Use
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => void handleDeleteContact(c.id)}
                              aria-label={`Delete ${c.label}`}
                            >
                              <Trash2 className="h-4 w-4 text-rose-500" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
