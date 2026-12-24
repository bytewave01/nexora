"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAccount, useChainId, useSendTransaction, useWaitForTransactionReceipt } from "wagmi";
import { parseEther } from "viem";
import { QRCodeSVG } from "qrcode.react";
import Link from "next/link";
import { GiftLinksTab } from "@/components/payments/gift-links-tab";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  Link2,
  Loader2,
  Plus,
  QrCode,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { QMS_NETWORK_CONFIG, getExplorerTxUrl, isQmsChain } from "@/lib/qms/chain";
import { cn, isValidEvmAddress, parseSafePositiveDecimal, safeErrorMessage, shortenAddress } from "@/lib/utils";

type PaymentTab = "link-qr" | "gifts" | "requests" | "splits";

interface PaymentRecord {
  id: string;
  slug: string;
  request_type: "request" | "link" | "qr";
  recipient_wallet: string;
  amount_qms: string;
  token_symbol: string;
  memo: string | null;
  status: "pending" | "verifying" | "paid" | "expired" | "failed";
  tx_hash: string | null;
  block_number: number | null;
  created_at: string;
}

interface SplitMember {
  id: string;
  member_wallet: string;
  member_label: string | null;
  share_amount_qms: string;
  status: "pending" | "paid";
  tx_hash: string | null;
}

interface GroupSplitRecord {
  id: string;
  slug: string;
  title: string;
  memo: string | null;
  recipient_wallet: string;
  total_amount_qms: string;
  status: "open" | "settled" | "cancelled";
  group_split_members: SplitMember[];
}

export default function PaymentsPage() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const [tab, setTab] = useState<PaymentTab>("link-qr");

  // Unified form (QR + Payment Link + Request)
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("1");
  const [memo, setMemo] = useState("");
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [qrModalSlug, setQrModalSlug] = useState<PaymentRecord | null>(null);
  const [latestCreated, setLatestCreated] = useState<PaymentRecord | null>(null);

  // DB records
  const [storageMode, setStorageMode] = useState<"supabase" | "local-server">("local-server");
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [splits, setSplits] = useState<GroupSplitRecord[]>([]);

  // Split form
  const [splitTitle, setSplitTitle] = useState("");
  const [splitMemo, setSplitMemo] = useState("");
  const [splitRecipient, setSplitRecipient] = useState("");
  const [members, setMembers] = useState<Array<{ wallet: string; label: string; shareQms: string }>>([
    { wallet: "", label: "Member 1", shareQms: "" },
    { wallet: "", label: "Member 2", shareQms: "" },
  ]);

  // Direct on-chain pay for pending request / split share
  const [activePayTarget, setActivePayTarget] = useState<{
    kind: "payment" | "split";
    slug?: string;
    splitId?: string;
    memberWallet?: string;
    to: string;
    amount: string;
  } | null>(null);

  const { data: txHash, sendTransaction, isPending: isSending, error: sendError } = useSendTransaction();
  const { isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(txHash) },
  });

  useEffect(() => {
    if (address && !recipient) setRecipient(address);
    if (address && !splitRecipient) setSplitRecipient(address);
  }, [address, recipient, splitRecipient]);

  const loadRecords = useCallback(async () => {
    try {
      const [pRes, sRes] = await Promise.all([fetch("/api/payments"), fetch("/api/splits")]);
      const pData = (await pRes.json()) as {
        supabaseConfigured?: boolean;
        storageMode?: "supabase" | "local-server";
        authenticated?: boolean;
        payments?: PaymentRecord[];
      };
      const sData = (await sRes.json()) as { splits?: GroupSplitRecord[] };
      setSupabaseConfigured(pData.supabaseConfigured !== false);
      if (pData.storageMode) setStorageMode(pData.storageMode);
      setAuthenticated(Boolean(pData.authenticated));
      setPayments(pData.payments ?? []);
      setSplits(sData.splits ?? []);
    } catch {
      // Leave graceful state
    }
  }, []);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords, address]);

  // Server-side receipt verification once tx confirms
  useEffect(() => {
    if (!txHash || !isConfirmed || !activePayTarget) return;
    const verify = async () => {
      if (activePayTarget.kind === "payment" && activePayTarget.slug) {
        const res = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: activePayTarget.slug, txHash }),
        });
        const data = (await res.json()) as { error?: string; verified?: boolean };
        if (res.ok && data.verified) {
          setMsg({ type: "ok", text: "Payment verified on-chain and marked paid!" });
        } else {
          setMsg({ type: "err", text: data.error ?? "Verification did not succeed." });
        }
      } else if (
        activePayTarget.kind === "split" &&
        activePayTarget.splitId &&
        activePayTarget.memberWallet
      ) {
        const res = await fetch("/api/splits", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            splitId: activePayTarget.splitId,
            memberWallet: activePayTarget.memberWallet,
            txHash,
          }),
        });
        const data = (await res.json()) as { error?: string; verified?: boolean };
        if (res.ok && data.verified) {
          setMsg({ type: "ok", text: "Split share verified on-chain!" });
        } else {
          setMsg({ type: "err", text: data.error ?? "Could not verify split share." });
        }
      }
      setActivePayTarget(null);
      await loadRecords();
    };
    void verify();
  }, [txHash, isConfirmed, activePayTarget, loadRecords]);

  const handleCreatePayment = async (
    e: React.FormEvent,
    requestType: "request" | "link" | "qr"
  ) => {
    e.preventDefault();
    setMsg(null);
    if (!isValidEvmAddress(recipient)) {
      setMsg({ type: "err", text: "Enter a valid EVM recipient address." });
      return;
    }
    const cleanAmount = parseSafePositiveDecimal(amount);
    if (!cleanAmount) {
      setMsg({ type: "err", text: "Enter a positive QMS amount." });
      return;
    }

    setCreating(true);
    try {
      const idempotencyKey = `nexora_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestType,
          recipientWallet: recipient.trim(),
          amountQms: cleanAmount,
          memo: memo.trim() || null,
          idempotencyKey,
        }),
      });
      const data = (await res.json()) as { payment?: PaymentRecord; error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: data.error ?? "Failed to create payment." });
        return;
      }
      if (data.payment) setLatestCreated(data.payment);
      setMsg({
        type: "ok",
        text: `Payment ${requestType} created! Share link & QR ready: /pay/${data.payment?.slug}`,
      });
      await loadRecords();
    } catch {
      setMsg({ type: "err", text: "Network error while creating payment." });
    } finally {
      setCreating(false);
    }
  };

  const handleCreateSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (splitTitle.trim().length < 2) {
      setMsg({ type: "err", text: "Enter a title for the group split." });
      return;
    }
    if (!isValidEvmAddress(splitRecipient)) {
      setMsg({ type: "err", text: "Enter a valid payout wallet address." });
      return;
    }
    for (const m of members) {
      if (!isValidEvmAddress(m.wallet)) {
        setMsg({ type: "err", text: `Invalid wallet address for ${m.label || "member"}.` });
        return;
      }
      if (!parseSafePositiveDecimal(m.shareQms)) {
        setMsg({ type: "err", text: `Invalid share amount for ${m.label || "member"}.` });
        return;
      }
    }

    setCreating(true);
    try {
      const res = await fetch("/api/splits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: splitTitle.trim(),
          memo: splitMemo.trim() || null,
          recipientWallet: splitRecipient.trim(),
          members: members.map((m) => ({
            wallet: m.wallet.trim(),
            label: m.label.trim() || null,
            shareQms: m.shareQms.trim(),
          })),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: data.error ?? "Failed to create split." });
        return;
      }
      setSplitTitle("");
      setSplitMemo("");
      setMsg({ type: "ok", text: "Group split saved to database!" });
      await loadRecords();
    } catch {
      setMsg({ type: "err", text: "Network error creating group split." });
    } finally {
      setCreating(false);
    }
  };

  const triggerPayOnChain = (target: NonNullable<typeof activePayTarget>) => {
    setMsg(null);
    if (!isConnected || !address) {
      setMsg({ type: "err", text: "Connect your wallet first to pay on-chain." });
      return;
    }
    if (!isQmsChain(chainId)) {
      setMsg({ type: "err", text: `Switch your wallet to QMS Testnet (${QMS_NETWORK_CONFIG.chainId}).` });
      return;
    }
    setActivePayTarget(target);
    sendTransaction({
      to: target.to as `0x${string}`,
      value: parseEther(target.amount),
      chainId: QMS_NETWORK_CONFIG.chainId,
    });
  };

  const getShareUrl = (slug: string) =>
    typeof window !== "undefined" ? `${window.location.origin}/pay/${slug}` : `/pay/${slug}`;

  const copyShareUrl = async (slug: string) => {
    await navigator.clipboard.writeText(getShareUrl(slug));
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 1800);
  };

  const tabs: Array<{ id: PaymentTab; label: string; icon: React.ElementType }> = [
    { id: "link-qr", label: "QR & Payment Link", icon: QrCode },
    { id: "gifts", label: "Gift Links", icon: Gift },
    { id: "requests", label: "Requests", icon: Send },
    { id: "splits", label: "Group Split", icon: Users },
  ];

  // Live EIP-681 QR payload updates immediately from form OR points to the newly generated /pay/[slug] link!
  const safeAmt = parseSafePositiveDecimal(amount);
  const qrTargetWallet = isValidEvmAddress(recipient)
    ? recipient.trim()
    : address ?? "0x0000000000000000000000000000000000000000";
  const instantQrPayload = safeAmt
    ? `ethereum:${qrTargetWallet}@${QMS_NETWORK_CONFIG.chainId}?value=${parseEther(safeAmt).toString()}${memo.trim() ? `&label=${encodeURIComponent(memo.trim())}` : ""}`
    : `ethereum:${qrTargetWallet}@${QMS_NETWORK_CONFIG.chainId}`;

  const activePreviewQr =
    latestCreated && latestCreated.status === "pending"
      ? getShareUrl(latestCreated.slug)
      : instantQrPayload;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1.5 rounded-[14px] border border-[#DDE1E9] bg-[#F2F4F7] p-1 w-fit overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setMsg(null);
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer",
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

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-2.5 text-xs text-[#003579]">
        <span className="font-semibold">
          {storageMode === "supabase"
            ? "Persistent Cloud Database active (Supabase PostgreSQL)."
            : "Persistent Server Database active — Payment Links, Requests & Group Splits are LIVE and saved on server."}
        </span>
        {!authenticated && (
          <Link href="/profile" className="font-bold underline">
            Sign in on Profile →
          </Link>
        )}
      </div>

      {msg && (
        <div
          className={`rounded-[16px] border px-4 py-3 text-xs sm:text-sm font-medium ${
            msg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {msg.text}
        </div>
      )}

      {sendError && (
        <div className="rounded-[16px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {safeErrorMessage(sendError)}
        </div>
      )}

      {(isSending || isConfirming) && txHash && (
        <div className="flex items-center gap-2 rounded-[16px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-3 text-xs font-medium text-[#003579]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Verifying on-chain receipt before marking payment complete… ({shortenAddress(txHash, 6)})
        </div>
      )}

      {/* UNIFIED QR & PAYMENT LINK TAB */}
      {tab === "link-qr" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr] items-start">
            <Card>
              <CardHeader>
                <CardTitle>QR Code &amp; Payment Link</CardTitle>
                <CardDescription>
                  Enter amount &amp; memo once — get an instant scannable QR code AND a shareable
                  verified payment link together.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleCreatePayment(e, "link")} className="space-y-3.5">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#545963]">
                      Recipient Wallet
                    </label>
                    <Input
                      value={recipient}
                      onChange={(e) => {
                        setRecipient(e.target.value);
                        setLatestCreated(null);
                      }}
                      placeholder="0x..."
                      className="font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#545963]">
                      Amount (QMS)
                    </label>
                    <Input
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setLatestCreated(null);
                      }}
                      placeholder="0.5"
                      className="font-mono text-lg font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#545963]">
                      Memo / Invoice Label (optional)
                    </label>
                    <Input
                      value={memo}
                      onChange={(e) => {
                        setMemo(e.target.value);
                        setLatestCreated(null);
                      }}
                      placeholder="Invoice #1042 or Design milestone"
                      maxLength={180}
                    />
                  </div>
                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    disabled={creating || !supabaseConfigured || !authenticated}
                  >
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Link2 className="h-4 w-4" />
                    )}
                    {!authenticated
                      ? "Sign In on Profile to Generate Link"
                      : "Generate Payment Link & QR"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Live Combined QR Preview */}
            <Card className="p-6 flex flex-col items-center text-center space-y-3.5">
              <div className="flex items-center gap-2">
                <Badge variant={latestCreated ? "success" : "default"}>
                  {latestCreated ? "Shareable Link QR Ready" : "Live EIP-681 Wallet QR"}
                </Badge>
              </div>
              <div className="rounded-[24px] border border-[#DDE1E9] bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
                <QRCodeSVG value={activePreviewQr} size={196} fgColor="#003579" />
              </div>
              <div className="space-y-1 max-w-sm">
                <p className="font-mono text-sm font-bold text-[#171C26]">
                  {safeAmt ? `${safeAmt} QMS` : "Enter amount"} · Chain {QMS_NETWORK_CONFIG.chainId}
                </p>
                {memo.trim() && (
                  <p className="text-xs text-[#545963]">{memo.trim()}</p>
                )}
              </div>

              {latestCreated && (
                <div className="w-full space-y-2.5 pt-1">
                  <p className="font-mono text-[11px] break-all rounded-[12px] bg-[#F2F4F7] border border-[#E0E4EB] px-3 py-2 text-[#171C26]">
                    {getShareUrl(latestCreated.slug)}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button size="sm" onClick={() => void copyShareUrl(latestCreated.slug)}>
                      {copiedSlug === latestCreated.slug ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedSlug === latestCreated.slug ? "Copied!" : "Copy Link"}
                    </Button>
                    <Link href={`/pay/${latestCreated.slug}`}>
                      <Button size="sm" variant="secondary">
                        Open Pay Page
                      </Button>
                    </Link>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* Saved Payment Records with QR button on every card */}
          <Card>
            <CardHeader>
              <CardTitle>Persistent Payment Records</CardTitle>
              <CardDescription>
                Every record stays pending until verified by a real QMS Testnet transaction receipt.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              {payments.length === 0 ? (
                <div className="md:col-span-2 rounded-[16px] border border-dashed border-[#DDE1E9] p-8 text-center text-sm text-[#545963]">
                  No payment records yet.
                </div>
              ) : (
                payments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-[16px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-base font-extrabold text-[#171C26]">
                          {p.amount_qms} {p.token_symbol}
                        </p>
                        <p className="text-xs text-[#545963]">
                          {p.memo || `${p.request_type} to ${shortenAddress(p.recipient_wallet)}`}
                        </p>
                      </div>
                      <Badge
                        variant={
                          p.status === "paid"
                            ? "success"
                            : p.status === "failed"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {p.status === "paid" && <CheckCircle2 className="h-3 w-3" />}
                        {p.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => setQrModalSlug(p)}>
                        <QrCode className="h-3.5 w-3.5" /> QR
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void copyShareUrl(p.slug)}>
                        {copiedSlug === p.slug ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy Link
                      </Button>
                      <Link href={`/pay/${p.slug}`}>
                        <Button size="sm" variant="secondary">Open Page</Button>
                      </Link>
                      {p.status === "pending" && (
                        <Button
                          size="sm"
                          onClick={() =>
                            triggerPayOnChain({
                              kind: "payment",
                              slug: p.slug,
                              to: p.recipient_wallet,
                              amount: String(p.amount_qms),
                            })
                          }
                        >
                          Pay Now
                        </Button>
                      )}
                      {p.tx_hash && (
                        <a
                          href={getExplorerTxUrl(p.tx_hash)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#003579] hover:underline ml-auto"
                        >
                          Receipt <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* REQUESTS TAB */}
      {tab === "requests" && (
        <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
          <Card>
            <CardHeader>
              <CardTitle>Create Payment Request</CardTitle>
              <CardDescription>
                Request an exact QMS amount from any wallet with verified receipt tracking.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => void handleCreatePayment(e, "request")}
                className="space-y-3.5"
              >
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#545963]">
                    Recipient Wallet
                  </label>
                  <Input
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    placeholder="0x..."
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#545963]">
                    Amount (QMS)
                  </label>
                  <Input
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.5"
                    className="font-mono text-base font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#545963]">
                    Memo / Invoice Note
                  </label>
                  <Input
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    placeholder="Design sprint milestone"
                    maxLength={180}
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={creating || !supabaseConfigured || !authenticated}
                >
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {!authenticated ? "Sign In on Profile to Save" : "Create Payment Request"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payment Requests</CardTitle>
              <CardDescription>Track pending &amp; verified QMS requests.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {payments.filter((p) => p.request_type === "request").length === 0 ? (
                <div className="rounded-[16px] border border-dashed border-[#DDE1E9] p-8 text-center text-sm text-[#545963]">
                  No direct payment requests yet.
                </div>
              ) : (
                payments
                  .filter((p) => p.request_type === "request")
                  .map((p) => (
                    <div
                      key={p.id}
                      className="rounded-[16px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-base font-extrabold text-[#171C26]">
                            {p.amount_qms} {p.token_symbol}
                          </p>
                          <p className="text-xs text-[#545963]">
                            {p.memo || `Request to ${shortenAddress(p.recipient_wallet)}`}
                          </p>
                        </div>
                        <Badge variant={p.status === "paid" ? "success" : "warning"}>
                          {p.status}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => setQrModalSlug(p)}>
                          <QrCode className="h-3.5 w-3.5" /> QR
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => void copyShareUrl(p.slug)}>
                          Copy Link
                        </Button>
                        {p.status === "pending" && (
                          <Button
                            size="sm"
                            onClick={() =>
                              triggerPayOnChain({
                                kind: "payment",
                                slug: p.slug,
                                to: p.recipient_wallet,
                                amount: String(p.amount_qms),
                              })
                            }
                          >
                            Pay Now
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* GIFT LINKS TAB — Non-custodial claimable QMS gift escrow */}
      {tab === "gifts" && <GiftLinksTab />}

      {/* GROUP SPLITS TAB */}
      {tab === "splits" && (
        <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
          <Card>
            <CardHeader>
              <CardTitle>Create Group Split</CardTitle>
              <CardDescription>
                Split expenses across wallets. Each share settles only after receipt verification.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateSplit} className="space-y-3.5">
                <Input
                  placeholder="Split title (e.g. Hackathon Dinner)"
                  value={splitTitle}
                  onChange={(e) => setSplitTitle(e.target.value)}
                />
                <Input
                  placeholder="Payout recipient wallet (0x...)"
                  value={splitRecipient}
                  onChange={(e) => setSplitRecipient(e.target.value)}
                  className="font-mono text-xs"
                />
                <Input
                  placeholder="Optional memo"
                  value={splitMemo}
                  onChange={(e) => setSplitMemo(e.target.value)}
                />

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#545963]">Participants</p>
                  {members.map((m, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_92px_36px] gap-2">
                      <Input
                        placeholder={`Member ${idx + 1} wallet (0x...)`}
                        value={m.wallet}
                        onChange={(e) => {
                          const next = [...members];
                          next[idx] = { ...m, wallet: e.target.value };
                          setMembers(next);
                        }}
                        className="font-mono text-xs"
                      />
                      <Input
                        placeholder="QMS"
                        value={m.shareQms}
                        onChange={(e) => {
                          const next = [...members];
                          next[idx] = { ...m, shareQms: e.target.value };
                          setMembers(next);
                        }}
                        className="font-mono text-xs"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={members.length <= 2}
                        onClick={() => setMembers(members.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4 text-slate-400" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setMembers([...members, { wallet: "", label: `Member ${members.length + 1}`, shareQms: "" }])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Participant
                  </Button>
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={creating || !supabaseConfigured || !authenticated}
                >
                  {authenticated ? "Save Group Split" : "Sign In on Profile to Save"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Active Group Splits</CardTitle>
              <CardDescription>Track verified settlements per participant.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {splits.length === 0 ? (
                <div className="rounded-[16px] border border-dashed border-[#DDE1E9] p-8 text-center text-sm text-[#545963]">
                  No group splits created yet.
                </div>
              ) : (
                splits.map((s) => (
                  <div key={s.id} className="rounded-[16px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#171C26]">{s.title}</p>
                        <p className="text-xs text-[#545963] font-mono">
                          Total: {s.total_amount_qms} QMS → {shortenAddress(s.recipient_wallet)}
                        </p>
                      </div>
                      <Badge variant={s.status === "settled" ? "success" : "warning"}>
                        {s.status}
                      </Badge>
                    </div>
                    <div className="space-y-1.5">
                      {s.group_split_members.map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-white border border-[#E0E4EB] px-3 py-2 text-xs"
                        >
                          <span className="font-mono text-[#171C26]">
                            {shortenAddress(m.member_wallet)}
                          </span>
                          <span className="font-mono font-bold text-[#003579]">
                            {m.share_amount_qms} QMS
                          </span>
                          {m.status === "paid" ? (
                            <Badge variant="success">Paid</Badge>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() =>
                                triggerPayOnChain({
                                  kind: "split",
                                  splitId: s.id,
                                  memberWallet: m.member_wallet,
                                  to: s.recipient_wallet,
                                  amount: String(m.share_amount_qms),
                                })
                              }
                            >
                              Pay Share
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* QR Popup Modal for any saved payment link */}
      {qrModalSlug && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171C26]/45 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQrModalSlug(null);
          }}
        >
          <div className="w-full max-w-sm rounded-[24px] border border-[#DDE1E9] bg-white p-6 text-center space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold text-[#171C26]">
              {qrModalSlug.amount_qms} {qrModalSlug.token_symbol}
            </h3>
            <div className="mx-auto inline-flex rounded-[20px] border border-[#DDE1E9] bg-white p-4">
              <QRCodeSVG value={getShareUrl(qrModalSlug.slug)} size={190} fgColor="#003579" />
            </div>
            <p className="font-mono text-[11px] break-all text-[#545963]">
              {getShareUrl(qrModalSlug.slug)}
            </p>
            <div className="flex gap-2 justify-center">
              <Button size="sm" onClick={() => void copyShareUrl(qrModalSlug.slug)}>
                Copy Link
              </Button>
              <Button size="sm" variant="outline" onClick={() => setQrModalSlug(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
