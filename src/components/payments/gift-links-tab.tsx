"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  useAccount,
  useBalance,
  useChainId,
  useDeployContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatUnits, parseEther, type Address, type Hex } from "viem";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  Loader2,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import { qmsHttpClient } from "@/lib/qms/client";
import {
  QMS_NETWORK_CONFIG,
  getExplorerAddressUrl,
  getExplorerTxUrl,
  isQmsChain,
} from "@/lib/qms/chain";
import {
  NEXORA_GIFT_VAULT_ABI_JSON,
  NEXORA_GIFT_VAULT_BYTECODE,
} from "@/lib/qms/compiled-contracts";
import {
  GIFT_VAULT_STORAGE_KEY,
  NEXORA_GIFT_VAULT_ABI,
  generateGiftClaimPair,
  getEnvGiftVaultAddress,
} from "@/lib/qms/gift";
import {
  formatTokenAmount,
  isValidEvmAddress,
  parseSafePositiveDecimal,
  safeErrorMessage,
  shortenAddress,
} from "@/lib/utils";

interface CreatedGiftEntry {
  giftId: Hex;
  vaultAddress: Address;
  amountQms: string;
  memo: string;
  shareUrl: string;
  txHash: Hex;
  createdAt: string;
  onChainStatus?: "open" | "claimed" | "refunded";
  claimedBy?: string;
}

const CREATED_GIFTS_STORAGE_KEY = "nexora_created_gift_links_v1";

export function GiftLinksTab() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const wrongNetwork = isConnected && !isQmsChain(chainId);

  const [vaultAddr, setVaultAddr] = useState<Address | null>(getEnvGiftVaultAddress());
  const [customAddr, setCustomAddr] = useState("");
  const [verifyErr, setVerifyErr] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Create gift form
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [pendingGift, setPendingGift] = useState<{
    giftId: Hex;
    secretKey: Hex;
    amountQms: string;
    memo: string;
  } | null>(null);
  const [latestGift, setLatestGift] = useState<CreatedGiftEntry | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [gifts, setGifts] = useState<CreatedGiftEntry[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const { data: balance, refetch: refetchBal } = useBalance({
    address,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(address), refetchInterval: 12_000 },
  });

  // 1-Click Deploy Gift Vault
  const {
    data: deployHash,
    deployContract,
    isPending: isDeploying,
    error: deployError,
  } = useDeployContract();

  const {
    data: deployReceipt,
    isLoading: isDeployConfirming,
    isSuccess: isDeployConfirmed,
  } = useWaitForTransactionReceipt({
    hash: deployHash,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(deployHash) },
  });

  // Create / Refund Gift tx
  const {
    data: txHash,
    writeContract,
    isPending: isWriting,
    error: writeError,
    reset: resetWrite,
  } = useWriteContract();

  const { isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(txHash) },
  });

  // Load saved vault address & local created gifts history
  useEffect(() => {
    if (!getEnvGiftVaultAddress()) {
      const saved = window.localStorage.getItem(GIFT_VAULT_STORAGE_KEY);
      if (saved && isValidEvmAddress(saved)) setVaultAddr(saved as Address);
    }
    try {
      const raw = window.localStorage.getItem(CREATED_GIFTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CreatedGiftEntry[];
        if (Array.isArray(parsed)) setGifts(parsed);
      }
    } catch {
      // Ignore corrupt cache
    }
  }, []);

  useEffect(() => {
    if (!isDeployConfirmed || !deployReceipt?.contractAddress) return;
    const deployed = deployReceipt.contractAddress as Address;
    window.localStorage.setItem(GIFT_VAULT_STORAGE_KEY, deployed);
    setVaultAddr(deployed);
  }, [isDeployConfirmed, deployReceipt]);

  const refreshGiftStatuses = useCallback(async (list?: CreatedGiftEntry[]) => {
    const targets = list ?? gifts;
    if (targets.length === 0) return;
    setRefreshing(true);
    try {
      const updated = await Promise.all(
        targets.map(async (item) => {
          try {
            const g = (await qmsHttpClient.readContract({
              address: item.vaultAddress,
              abi: NEXORA_GIFT_VAULT_ABI,
              functionName: "gifts",
              args: [item.giftId],
            })) as [Address, Address, bigint, boolean, boolean, Address, bigint];
            const status: CreatedGiftEntry["onChainStatus"] = g[3]
              ? "claimed"
              : g[4]
                ? "refunded"
                : "open";
            return {
              ...item,
              onChainStatus: status,
              claimedBy: g[3] ? g[5] : undefined,
            };
          } catch {
            return item;
          }
        })
      );
      setGifts(updated);
      window.localStorage.setItem(CREATED_GIFTS_STORAGE_KEY, JSON.stringify(updated));
    } finally {
      setRefreshing(false);
    }
  }, [gifts]);

  // Finalize newly confirmed gift link
  useEffect(() => {
    if (!isConfirmed || !txHash || !vaultAddr) return;
    void refetchBal();
    if (pendingGift) {
      const noteParam = pendingGift.memo
        ? `&m=${encodeURIComponent(pendingGift.memo)}`
        : "";
      const shareUrl = `${window.location.origin}/gift/${pendingGift.giftId}?v=${vaultAddr}${noteParam}#k=${pendingGift.secretKey}`;
      const entry: CreatedGiftEntry = {
        giftId: pendingGift.giftId,
        vaultAddress: vaultAddr,
        amountQms: pendingGift.amountQms,
        memo: pendingGift.memo,
        shareUrl,
        txHash,
        createdAt: new Date().toISOString(),
        onChainStatus: "open",
      };
      setLatestGift(entry);
      setGifts((prev) => {
        const next = [entry, ...prev.filter((x) => x.giftId !== entry.giftId)];
        window.localStorage.setItem(CREATED_GIFTS_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
      setPendingGift(null);
      setAmount("");
      setMemo("");
    } else {
      void refreshGiftStatuses();
    }
  }, [isConfirmed, txHash, vaultAddr, pendingGift, refetchBal, refreshGiftStatuses]);

  const handleDeployVault = () => {
    setVerifyErr(null);
    if (!isConnected || wrongNetwork) {
      setVerifyErr("Connect your wallet on QMS Testnet (19480) first.");
      return;
    }
    deployContract({
      abi: NEXORA_GIFT_VAULT_ABI_JSON,
      bytecode: NEXORA_GIFT_VAULT_BYTECODE,
      chainId: QMS_NETWORK_CONFIG.chainId,
    });
  };

  const handleConnectExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyErr(null);
    if (!isValidEvmAddress(customAddr)) {
      setVerifyErr("Enter a valid EVM contract address.");
      return;
    }
    setVerifying(true);
    try {
      const code = await qmsHttpClient.getCode({ address: customAddr.trim() as Address });
      if (!code || code === "0x") {
        setVerifyErr("No contract bytecode deployed at this address.");
        return;
      }
      window.localStorage.setItem(GIFT_VAULT_STORAGE_KEY, customAddr.trim());
      setVaultAddr(customAddr.trim() as Address);
      setCustomAddr("");
    } catch {
      setVerifyErr("Failed to verify contract bytecode.");
    } finally {
      setVerifying(false);
    }
  };

  const handleCreateGift = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLatestGift(null);
    resetWrite();

    if (!vaultAddr || !isConnected || wrongNetwork) {
      setLocalError("Connect your wallet on QMS Testnet first.");
      return;
    }
    const clean = parseSafePositiveDecimal(amount);
    if (!clean) {
      setLocalError("Enter a valid positive QMS amount.");
      return;
    }
    const wei = parseEther(clean);
    if (balance && wei > balance.value) {
      setLocalError("Insufficient QMS balance for this gift.");
      return;
    }

    const { secretKey, giftId, claimSigner } = generateGiftClaimPair();
    setPendingGift({ giftId, secretKey, amountQms: clean, memo: memo.trim() });

    writeContract({
      address: vaultAddr,
      abi: NEXORA_GIFT_VAULT_ABI,
      functionName: "createGift",
      args: [giftId, claimSigner],
      value: wei,
      chainId: QMS_NETWORK_CONFIG.chainId,
    });
  };

  const handleRefund = (entry: CreatedGiftEntry) => {
    setLocalError(null);
    setPendingGift(null);
    resetWrite();
    writeContract({
      address: entry.vaultAddress,
      abi: NEXORA_GIFT_VAULT_ABI,
      functionName: "refundGift",
      args: [entry.giftId],
      chainId: QMS_NETWORK_CONFIG.chainId,
    });
  };

  const copyLink = async (id: string, url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const applyPct = (pct: number) => {
    if (!balance?.value) return;
    const gasReserve = 5000000000000000n;
    const usable = balance.value > gasReserve ? balance.value - gasReserve : 0n;
    const portion = (usable * BigInt(pct)) / 100n;
    if (portion > 0n) setAmount(formatUnits(portion, 18));
  };

  if (!vaultAddr) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] items-start">
        <Card className="p-6 sm:p-7 space-y-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#EEF4FC] border border-[#C7DAFA] text-[#003579]">
              <Gift className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-extrabold text-[#171C26]">
                  Claimable Gift Links
                </h3>
                <Badge variant="success">Compiled &amp; Ready</Badge>
              </div>
              <p className="mt-1.5 text-sm text-[#545963] leading-relaxed">
                Lock real native <strong>QMS</strong> inside a non-custodial escrow contract and
                share a secret gift link. The second person opens the link,{" "}
                <strong>signs with their wallet</strong>, and claims the QMS directly — front-run
                protected! Unclaimed gifts can be refunded anytime.
              </p>
            </div>
          </div>

          <div className="rounded-[16px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 text-xs space-y-1.5 text-[#545963]">
            <p className="font-semibold text-[#003579] flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#1973E6]" />
              Zero Server Secret Exposure
            </p>
            <p>
              The one-time claim secret stays strictly inside the URL hash fragment (
              <code>#k=0x...</code>) and is never stored on NEXORA&apos;s servers.
            </p>
          </div>

          {deployHash && (
            <div className="rounded-[14px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-3 text-xs flex justify-between items-center text-[#003579]">
              <span className="inline-flex items-center gap-2 font-semibold">
                {isDeployConfirming && <Loader2 className="h-4 w-4 animate-spin" />}
                {isDeployConfirming ? "Deploying NexoraGiftVault…" : "Deployed!"}
              </span>
              <a href={getExplorerTxUrl(deployHash)} target="_blank" rel="noreferrer" className="underline font-semibold">
                Track Tx ↗
              </a>
            </div>
          )}

          {(verifyErr || deployError) && (
            <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {verifyErr || safeErrorMessage(deployError)}
            </p>
          )}

          {!isConnected || wrongNetwork ? (
            <ConnectWalletButton />
          ) : (
            <Button size="lg" className="w-full" disabled={isDeploying || isDeployConfirming} onClick={handleDeployVault}>
              {isDeploying || isDeployConfirming ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isDeployConfirming ? "Confirming Deploy…" : "Confirm in Wallet…"}
                </>
              ) : (
                <>
                  <Rocket className="h-4 w-4" />
                  Deploy Live Gift Vault (1-Click)
                </>
              )}
            </Button>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Connect Existing Gift Vault</CardTitle>
            <CardDescription>
              Paste a previously deployed <code>NexoraGiftVault</code> address on QMS Testnet.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleConnectExisting} className="space-y-3">
              <Input
                placeholder="0x Gift Vault address"
                value={customAddr}
                onChange={(e) => setCustomAddr(e.target.value)}
                className="font-mono text-xs"
              />
              <Button type="submit" variant="secondary" className="w-full" disabled={verifying}>
                {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Verify &amp; Activate
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="success">
          <ShieldCheck className="h-3.5 w-3.5" />
          Gift Vault Live · {shortenAddress(vaultAddr, 6)}
        </Badge>
        <div className="flex gap-2">
          <a href={getExplorerAddressUrl(vaultAddr)} target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline">
              Scan <ExternalLink className="h-3 w-3" />
            </Button>
          </a>
          <Button size="sm" variant="outline" onClick={() => void refreshGiftStatuses()} disabled={refreshing}>
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr] items-start">
        {/* Create Gift Form */}
        <Card>
          <CardHeader>
            <CardTitle>Create Claimable Gift Link</CardTitle>
            <CardDescription>
              Lock real QMS on-chain. Anyone with the generated link can sign &amp; claim it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateGift} className="space-y-4">
              <div className="rounded-[16px] border border-[#E0E4EB] bg-[#F2F4F7] p-4 space-y-2">
                <div className="flex justify-between text-xs text-[#545963]">
                  <span className="font-semibold">Gift Amount (QMS)</span>
                  <span>
                    Balance:{" "}
                    <strong className="font-mono text-[#171C26]">
                      {balance ? formatTokenAmount(balance.value, 18, 4) : "—"}
                    </strong>{" "}
                    QMS
                  </span>
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.10"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-transparent font-mono text-2xl font-bold text-[#171C26] focus:outline-none"
                />
                {isConnected && (
                  <div className="flex justify-end gap-1">
                    {[25, 50, 75, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyPct(pct)}
                        className="rounded-[7px] border border-[#D4D9E2] bg-white px-2 py-0.5 text-[10px] font-bold text-[#003579] hover:bg-[#003579] hover:text-white cursor-pointer"
                      >
                        {pct === 100 ? "MAX" : `${pct}%`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#545963]">
                  Gift Message (optional)
                </label>
                <Input
                  placeholder="Happy Birthday! Claim your QMS gift"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  maxLength={120}
                />
              </div>

              {(localError || writeError) && (
                <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {localError || safeErrorMessage(writeError)}
                </p>
              )}

              {!isConnected || wrongNetwork ? (
                <ConnectWalletButton />
              ) : (
                <Button type="submit" size="lg" className="w-full" disabled={isWriting || isConfirming}>
                  {isWriting || isConfirming ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {isConfirming ? "Locking QMS on-chain…" : "Confirm in Wallet…"}
                    </>
                  ) : (
                    <>
                      <Gift className="h-4 w-4" />
                      Lock QMS &amp; Generate Gift Link
                    </>
                  )}
                </Button>
              )}
            </form>

            {latestGift && (
              <div className="rounded-[18px] border border-emerald-200 bg-emerald-50/70 p-4 space-y-3 text-center">
                <div className="flex items-center justify-center gap-1.5 text-sm font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  {latestGift.amountQms} QMS Gift Link Ready!
                </div>
                <div className="mx-auto inline-flex rounded-[16px] bg-white p-3 border border-emerald-200">
                  <QRCodeSVG value={latestGift.shareUrl} size={132} fgColor="#003579" />
                </div>
                <p className="font-mono text-[10px] break-all rounded-lg bg-white border border-emerald-200 p-2 text-slate-700">
                  {latestGift.shareUrl}
                </p>
                <div className="flex gap-2 justify-center">
                  <Button size="sm" onClick={() => void copyLink("latest", latestGift.shareUrl)}>
                    {copiedId === "latest" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === "latest" ? "Copied!" : "Copy Gift Link"}
                  </Button>
                  <a href={latestGift.shareUrl} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline">
                      Preview Claim Page
                    </Button>
                  </a>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Created Gifts History */}
        <Card>
          <CardHeader>
            <CardTitle>Your Created Gifts</CardTitle>
            <CardDescription>
              Live status checked on-chain. Refund any unclaimed gift back to your wallet anytime.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {gifts.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-[#DDE1E9] p-8 text-center text-sm text-[#545963]">
                No gift links created from this browser yet.
              </div>
            ) : (
              gifts.map((g) => (
                <div
                  key={g.giftId}
                  className="rounded-[16px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-base font-extrabold text-[#171C26]">
                        {g.amountQms} QMS
                      </p>
                      <p className="text-xs text-[#545963]">
                        {g.memo || `Gift ID ${g.giftId.slice(0, 10)}…`}
                      </p>
                      {g.claimedBy && (
                        <p className="text-[11px] text-emerald-700 font-mono">
                          Claimed by {shortenAddress(g.claimedBy, 5)}
                        </p>
                      )}
                    </div>
                    <Badge
                      variant={
                        g.onChainStatus === "claimed"
                          ? "success"
                          : g.onChainStatus === "refunded"
                            ? "muted"
                            : "default"
                      }
                    >
                      {g.onChainStatus ?? "open"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void copyLink(g.giftId, g.shareUrl)}
                    >
                      {copiedId === g.giftId ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy Link
                    </Button>
                    {g.onChainStatus === "open" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isWriting || isConfirming}
                        onClick={() => handleRefund(g)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Refund
                      </Button>
                    )}
                    <a
                      href={getExplorerTxUrl(g.txHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[#003579] hover:underline"
                    >
                      Tx <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
