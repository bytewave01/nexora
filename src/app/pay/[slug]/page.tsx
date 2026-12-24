"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAccount, useChainId, useSendTransaction, useWaitForTransactionReceipt } from "wagmi";
import { parseEther } from "viem";
import { CheckCircle2, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import { QMS_NETWORK_CONFIG, getExplorerTxUrl, isQmsChain } from "@/lib/qms/chain";
import { safeErrorMessage } from "@/lib/utils";

interface PublicPayment {
  slug: string;
  request_type: string;
  recipient_wallet: string;
  amount_qms: string;
  token_symbol: string;
  memo: string | null;
  status: string;
  tx_hash: string | null;
  block_number: number | null;
}

export default function PayLinkPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const { isConnected } = useAccount();
  const chainId = useChainId();

  const [payment, setPayment] = useState<PublicPayment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const { data: txHash, sendTransaction, isPending, error: sendError } = useSendTransaction();
  const { isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(txHash) },
  });

  const loadPayment = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/payments/${encodeURIComponent(slug)}`);
      const data = (await res.json()) as { payment?: PublicPayment; error?: string };
      if (!res.ok || !data.payment) {
        setError(data.error ?? "Payment request not found.");
      } else {
        setPayment(data.payment);
      }
    } catch {
      setError("Failed to load payment link.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadPayment();
  }, [loadPayment]);

  useEffect(() => {
    if (!txHash || !isConfirmed || !payment) return;
    const confirmOnServer = async () => {
      setVerifying(true);
      try {
        const res = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: payment.slug, txHash }),
        });
        const data = (await res.json()) as { payment?: PublicPayment; error?: string };
        if (res.ok && data.payment) {
          setPayment(data.payment);
        } else {
          setError(data.error ?? "Receipt verification failed.");
        }
      } finally {
        setVerifying(false);
      }
    };
    void confirmOnServer();
  }, [txHash, isConfirmed, payment]);

  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <CardTitle>NEXORA Payment Link</CardTitle>
          <CardDescription>Verified on QMS Testnet (Chain ID 19480)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="text-center text-sm text-slate-500">Loading payment details…</p>
          ) : error && !payment ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-sm text-rose-700">
              {error}
            </div>
          ) : payment ? (
            <>
              <div className="rounded-2xl border border-[#DCE6F5] bg-[#F4F8FF] p-5 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Amount Due
                </p>
                <p className="mt-1 font-mono text-3xl font-extrabold text-[#0B1B3F]">
                  {payment.amount_qms}{" "}
                  <span className="text-base text-indigo-600">{payment.token_symbol}</span>
                </p>
                {payment.memo && <p className="mt-2 text-sm text-slate-600">{payment.memo}</p>}
                <div className="mt-3 flex justify-center">
                  <Badge variant={payment.status === "paid" ? "success" : "warning"}>
                    {payment.status === "paid" && <CheckCircle2 className="h-3 w-3" />}
                    {payment.status}
                  </Badge>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2EBF6] bg-white p-3 text-xs space-y-1">
                <p className="text-slate-500">Recipient</p>
                <p className="font-mono break-all text-slate-800">{payment.recipient_wallet}</p>
              </div>

              {payment.status === "paid" && payment.tx_hash ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-xs text-emerald-800 space-y-2">
                  <p className="font-bold">Payment verified on-chain!</p>
                  <a
                    href={getExplorerTxUrl(payment.tx_hash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline"
                  >
                    View receipt on QMS Scan <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ) : !isConnected ? (
                <div className="flex justify-center">
                  <ConnectWalletButton />
                </div>
              ) : !isQmsChain(chainId) ? (
                <div className="flex justify-center">
                  <ConnectWalletButton />
                </div>
              ) : (
                <Button
                  size="lg"
                  className="w-full"
                  disabled={isPending || isConfirming || verifying}
                  onClick={() => {
                    setError(null);
                    sendTransaction({
                      to: payment.recipient_wallet as `0x${string}`,
                      value: parseEther(String(payment.amount_qms)),
                      chainId: QMS_NETWORK_CONFIG.chainId,
                    });
                  }}
                >
                  {isPending || isConfirming || verifying ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {verifying ? "Verifying Receipt…" : isConfirming ? "Confirming…" : "Awaiting Wallet…"}
                    </>
                  ) : (
                    `Pay ${payment.amount_qms} QMS`
                  )}
                </Button>
              )}

              {(error || sendError) && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error || safeErrorMessage(sendError)}
                </p>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
