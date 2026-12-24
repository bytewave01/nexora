"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  useAccount,
  useChainId,
  useSignMessage,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatEther, type Address, type Hex } from "viem";
import { CheckCircle2, ExternalLink, Gift, Loader2, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import { qmsHttpClient } from "@/lib/qms/client";
import { QMS_NETWORK_CONFIG, getExplorerTxUrl, isQmsChain } from "@/lib/qms/chain";
import { NEXORA_GIFT_VAULT_ABI, signGiftClaim } from "@/lib/qms/gift";
import { isValidEvmAddress, safeErrorMessage, shortenAddress } from "@/lib/utils";

interface OnChainGift {
  creator: Address;
  claimSigner: Address;
  amount: bigint;
  claimed: boolean;
  refunded: boolean;
  claimedBy: Address;
}

export default function GiftClaimPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const wrongNetwork = isConnected && !isQmsChain(chainId);
  const { signMessageAsync, isPending: isSigning } = useSignMessage();

  const giftId = params?.id as Hex | undefined;
  const vaultParam = searchParams.get("v");
  const memoParam = searchParams.get("m");
  const vaultAddress =
    vaultParam && isValidEvmAddress(vaultParam) ? (vaultParam as Address) : null;

  const [secretKey, setSecretKey] = useState<Hex | null>(null);
  const [gift, setGift] = useState<OnChainGift | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const {
    data: claimHash,
    writeContract,
    isPending: isWriting,
    error: writeError,
  } = useWriteContract();

  const { isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({
    hash: claimHash,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(claimHash) },
  });

  // Read ephemeral claim secret strictly from URL hash fragment (#k=0x...)
  useEffect(() => {
    const hash = window.location.hash;
    const match = hash.match(/k=(0x[a-fA-F0-9]{64})/);
    if (match?.[1]) {
      setSecretKey(match[1] as Hex);
    }
  }, []);

  const loadGift = useCallback(async () => {
    if (!vaultAddress || !giftId || !/^0x[a-fA-F0-9]{64}$/.test(giftId)) {
      setError("Invalid or incomplete gift link.");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const g = (await qmsHttpClient.readContract({
        address: vaultAddress,
        abi: NEXORA_GIFT_VAULT_ABI,
        functionName: "gifts",
        args: [giftId],
      })) as [Address, Address, bigint, boolean, boolean, Address, bigint];

      if (g[0] === "0x0000000000000000000000000000000000000000") {
        setError("Gift not found on QMS Testnet.");
      } else {
        setGift({
          creator: g[0],
          claimSigner: g[1],
          amount: g[2],
          claimed: g[3],
          refunded: g[4],
          claimedBy: g[5],
        });
      }
    } catch {
      setError("Failed to fetch gift details from QMS Testnet RPC.");
    } finally {
      setLoading(false);
    }
  }, [vaultAddress, giftId]);

  useEffect(() => {
    void loadGift();
  }, [loadGift]);

  useEffect(() => {
    if (isConfirmed) void loadGift();
  }, [isConfirmed, loadGift]);

  const handleSignAndClaim = async () => {
    setError(null);
    if (!address || !isConnected || wrongNetwork) {
      setError("Connect your wallet on QMS Testnet (19480) first.");
      return;
    }
    if (!secretKey || !vaultAddress || !giftId || !gift) {
      setError("Gift claim secret is missing from URL (#k=…). Open the full original link.");
      return;
    }
    try {
      // Step 1: Recipient signs ownership confirmation (free, zero gas)
      await signMessageAsync({
        message: `Claim NEXORA Gift\n\nGift ID: ${giftId}\nAmount: ${formatEther(gift.amount)} QMS\nRecipient: ${address}\nChain ID: ${QMS_NETWORK_CONFIG.chainId}`,
      });

      // Step 2: Compute front-run-protected EIP-191 claim proof bound strictly to recipient
      const sig = await signGiftClaim({
        secretKey,
        chainId: QMS_NETWORK_CONFIG.chainId,
        vaultAddress,
        giftId,
        recipient: address,
      });

      // Step 3: Execute on-chain claim (transfers locked QMS directly to recipient!)
      writeContract({
        address: vaultAddress,
        abi: NEXORA_GIFT_VAULT_ABI,
        functionName: "claimGift",
        args: [giftId, address, sig.v, sig.r, sig.s],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    } catch (err) {
      setError(safeErrorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-[18px] bg-gradient-to-br from-[#003579] to-[#1973E6] text-white shadow-[0_6px_20px_-6px_rgba(25,115,230,0.45)]">
            <Gift className="h-7 w-7" />
          </div>
          <CardTitle>You Received a QMS Gift!</CardTitle>
          <CardDescription>
            Non-custodial on-chain gift escrow on QMS Testnet (19480)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="text-center text-sm text-[#545963]">Checking gift on QMS Testnet…</p>
          ) : error && !gift ? (
            <div className="rounded-[14px] border border-rose-200 bg-rose-50 p-4 text-center text-sm text-rose-700">
              {error}
            </div>
          ) : gift ? (
            <>
              <div className="rounded-[20px] border border-[#C7DAFA] bg-[#EEF4FC] p-5 text-center space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#003579]">
                  Locked Gift Value
                </p>
                <p className="font-mono text-3xl font-extrabold text-[#171C26]">
                  {formatEther(gift.amount)}{" "}
                  <span className="text-base font-bold text-[#003579]">QMS</span>
                </p>
                {memoParam && (
                  <p className="text-sm font-medium text-[#171C26]">&ldquo;{memoParam}&rdquo;</p>
                )}
                <p className="text-xs text-[#545963]">
                  From <span className="font-mono">{shortenAddress(gift.creator, 6)}</span>
                </p>
                <div className="flex justify-center pt-1">
                  <Badge
                    variant={
                      gift.claimed ? "success" : gift.refunded ? "muted" : "default"
                    }
                  >
                    {gift.claimed && <CheckCircle2 className="h-3 w-3" />}
                    {gift.claimed
                      ? `Claimed by ${shortenAddress(gift.claimedBy, 4)}`
                      : gift.refunded
                        ? "Refunded by sender"
                        : "Ready to Claim"}
                  </Badge>
                </div>
              </div>

              {gift.claimed || gift.refunded ? (
                claimHash ? (
                  <div className="rounded-[14px] border border-emerald-200 bg-emerald-50 p-4 text-center text-xs text-emerald-800 space-y-2">
                    <p className="font-bold">Gift claimed directly to your wallet!</p>
                    <a
                      href={getExplorerTxUrl(claimHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      View Receipt on QMS Scan <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ) : (
                  <p className="text-center text-xs text-[#545963]">
                    This gift has already been {gift.claimed ? "claimed" : "refunded"}.
                  </p>
                )
              ) : !isConnected || wrongNetwork ? (
                <div className="flex justify-center">
                  <ConnectWalletButton />
                </div>
              ) : !secretKey ? (
                <div className="rounded-[12px] border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
                  Missing secret key fragment (<code>#k=…</code>) in URL. Ask the sender to copy
                  and resend the complete gift link.
                </div>
              ) : (
                <Button
                  size="lg"
                  className="w-full"
                  disabled={isSigning || isWriting || isConfirming}
                  onClick={() => void handleSignAndClaim()}
                >
                  {isSigning || isWriting || isConfirming ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {isConfirming
                        ? "Confirming Claim…"
                        : isWriting
                          ? "Confirm Claim Tx…"
                          : "Sign to Claim…"}
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      Sign &amp; Claim {formatEther(gift.amount)} QMS
                    </>
                  )}
                </Button>
              )}

              {(error || writeError) && (
                <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error || safeErrorMessage(writeError)}
                </p>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
