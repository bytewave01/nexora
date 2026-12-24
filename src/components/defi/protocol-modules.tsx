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
import { formatUnits, parseUnits, type Address } from "viem";
import {
  CheckCircle2,
  Coins,
  ExternalLink,
  Landmark,
  Layers,
  Loader2,
  RefreshCw,
  Rocket,
  Search,
  ShieldCheck,
  TrendingUp,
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
import { ERC20_MIN_ABI, QMS_DEFI_CONTRACTS } from "@/lib/qms/defi";
import {
  NEXORA_LENDING_ABI,
  NEXORA_PROTOCOL_ENV,
  NEXORA_STAKING_ABI,
} from "@/lib/qms/defi-protocols";
import {
  NEXORA_LENDING_POOL_ABI_JSON,
  NEXORA_LENDING_POOL_BYTECODE,
  NEXORA_STAKING_VAULT_ABI_JSON,
  NEXORA_STAKING_VAULT_BYTECODE,
} from "@/lib/qms/compiled-contracts";
import {
  cn,
  formatTokenAmount,
  isValidEvmAddress,
  parseSafePositiveDecimal,
  safeErrorMessage,
  shortenAddress,
} from "@/lib/utils";

const STORAGE_LENDING_KEY = "nexora_qms_lending_addr";
const STORAGE_STAKING_KEY = "nexora_qms_staking_addr";

function QuickPct({
  onSelect,
  disabled,
}: {
  onSelect: (pct: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      {[25, 50, 75, 100].map((pct) => (
        <button
          key={pct}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(pct)}
          className="rounded-[7px] border border-[#D4D9E2] bg-white px-2 py-0.5 text-[10px] font-bold text-[#003579] transition hover:bg-[#003579] hover:text-white disabled:opacity-40 cursor-pointer"
        >
          {pct === 100 ? "MAX" : `${pct}%`}
        </button>
      ))}
    </div>
  );
}

function pctValue(bal: bigint | undefined, decimals: number, pct: number, gasReserve = 0n): string {
  if (!bal || bal <= 0n) return "";
  const usable = gasReserve > 0n && bal > gasReserve ? bal - gasReserve : bal;
  const portion = (usable * BigInt(pct)) / 100n;
  return portion > 0n ? formatUnits(portion, decimals) : "";
}

export function ProtocolModules({ mode }: { mode: "lending" | "borrowing" | "staking" }) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const wrongNetwork = isConnected && !isQmsChain(chainId);

  const [lendingAddr, setLendingAddr] = useState<Address | null>(NEXORA_PROTOCOL_ENV.lendingPool);
  const [stakingAddr, setStakingAddr] = useState<Address | null>(NEXORA_PROTOCOL_ENV.stakingVault);

  const [addrInput, setAddrInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Lending / Borrowing stats
  const [lendStats, setLendStats] = useState<{
    totalSupplied: bigint;
    totalBorrowed: bigint;
    availableLiquidity: bigint;
    utilizationBps: bigint;
    borrowAprBps: bigint;
    qmsPrice: bigint;
    tokenAddr: Address;
    tokenDecimals: number;
    tokenSymbol: string;
  } | null>(null);
  const [userLendPos, setUserLendPos] = useState<{
    supplied: bigint;
    collateral: bigint;
    debt: bigint;
    maxBorrow: bigint;
    availableBorrow: bigint;
    tokenBal: bigint;
    tokenAllowance: bigint;
  } | null>(null);

  // Staking stats
  const [stakeStats, setStakeStats] = useState<{
    totalStaked: bigint;
    rewardRatePerSecond: bigint;
    periodFinish: bigint;
    aprBps: bigint;
  } | null>(null);
  const [userStake, setUserStake] = useState<{ staked: bigint; earned: bigint } | null>(null);

  // Action inputs
  const [lendSub, setLendSub] = useState<"supply" | "withdraw">("supply");
  const [borrowSub, setBorrowSub] = useState<"collateral" | "borrow" | "repay">("collateral");
  const [stakeSub, setStakeSub] = useState<"stake" | "unstake">("stake");
  const [amountInput, setAmountInput] = useState("");
  const [withdrawColInput, setWithdrawColInput] = useState("");
  const [txLabel, setTxLabel] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const { data: nativeBal, refetch: refetchNative } = useBalance({
    address,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(address), refetchInterval: 10_000 },
  });

  const {
    data: txHash,
    writeContract,
    isPending: isWriting,
    error: writeError,
    reset: resetWrite,
  } = useWriteContract();

  const { isLoading: isConfirming, isSuccess: isConfirmed, data: receipt } =
    useWaitForTransactionReceipt({
      hash: txHash,
      chainId: QMS_NETWORK_CONFIG.chainId,
      query: { enabled: Boolean(txHash) },
    });

  // 1-Click on-chain contract deployment via connected wallet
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

  useEffect(() => {
    if (!isDeployConfirmed || !deployReceipt?.contractAddress) return;
    const deployed = deployReceipt.contractAddress as Address;
    if (mode === "staking") {
      window.localStorage.setItem(STORAGE_STAKING_KEY, deployed);
      setStakingAddr(deployed);
    } else {
      window.localStorage.setItem(STORAGE_LENDING_KEY, deployed);
      setLendingAddr(deployed);
    }
  }, [isDeployConfirmed, deployReceipt, mode]);

  const handleOneClickDeploy = () => {
    setVerifyError(null);
    if (!isConnected || wrongNetwork) {
      setVerifyError("Connect your wallet on QMS Testnet (Chain ID 19480) first.");
      return;
    }
    if (mode === "staking") {
      deployContract({
        abi: NEXORA_STAKING_VAULT_ABI_JSON,
        bytecode: NEXORA_STAKING_VAULT_BYTECODE,
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    } else {
      // Initial reference price: 500000 = 0.50 USDC per QMS (matching live QWAP pool ratio)
      deployContract({
        abi: NEXORA_LENDING_POOL_ABI_JSON,
        bytecode: NEXORA_LENDING_POOL_BYTECODE,
        args: [QMS_DEFI_CONTRACTS.usdc, 500_000n],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    }
  };

  // Restore saved custom deployed address from browser preference
  useEffect(() => {
    if (!NEXORA_PROTOCOL_ENV.lendingPool) {
      const saved = window.localStorage.getItem(STORAGE_LENDING_KEY);
      if (saved && isValidEvmAddress(saved)) setLendingAddr(saved as Address);
    }
    if (!NEXORA_PROTOCOL_ENV.stakingVault) {
      const saved = window.localStorage.getItem(STORAGE_STAKING_KEY);
      if (saved && isValidEvmAddress(saved)) setStakingAddr(saved as Address);
    }
  }, []);

  const refreshLending = useCallback(async () => {
    if (!lendingAddr) return;
    try {
      const [stats, tokenAddr] = await Promise.all([
        qmsHttpClient.readContract({
          address: lendingAddr,
          abi: NEXORA_LENDING_ABI,
          functionName: "getProtocolStats",
        }),
        qmsHttpClient.readContract({
          address: lendingAddr,
          abi: NEXORA_LENDING_ABI,
          functionName: "borrowToken",
        }),
      ]);
      const [sym, dec] = await Promise.all([
        qmsHttpClient.readContract({ address: tokenAddr as Address, abi: ERC20_MIN_ABI, functionName: "symbol" }),
        qmsHttpClient.readContract({ address: tokenAddr as Address, abi: ERC20_MIN_ABI, functionName: "decimals" }),
      ]);
      const s = stats as [bigint, bigint, bigint, bigint, bigint, bigint];
      setLendStats({
        totalSupplied: s[0],
        totalBorrowed: s[1],
        availableLiquidity: s[2],
        utilizationBps: s[3],
        borrowAprBps: s[4],
        qmsPrice: s[5],
        tokenAddr: tokenAddr as Address,
        tokenDecimals: Number(dec),
        tokenSymbol: String(sym),
      });

      if (address) {
        const [pos, tokenBal, tokenAllowance] = await Promise.all([
          qmsHttpClient.readContract({
            address: lendingAddr,
            abi: NEXORA_LENDING_ABI,
            functionName: "getPosition",
            args: [address],
          }),
          qmsHttpClient.readContract({
            address: tokenAddr as Address,
            abi: ERC20_MIN_ABI,
            functionName: "balanceOf",
            args: [address],
          }),
          qmsHttpClient.readContract({
            address: tokenAddr as Address,
            abi: ERC20_MIN_ABI,
            functionName: "allowance",
            args: [address, lendingAddr],
          }),
        ]);
        const p = pos as [bigint, bigint, bigint, bigint, bigint];
        setUserLendPos({
          supplied: p[0],
          collateral: p[1],
          debt: p[2],
          maxBorrow: p[3],
          availableBorrow: p[4],
          tokenBal: tokenBal as bigint,
          tokenAllowance: tokenAllowance as bigint,
        });
      } else {
        setUserLendPos(null);
      }
    } catch {
      setVerifyError("Could not read Lending Pool ABI at this address.");
    }
  }, [lendingAddr, address]);

  const refreshStaking = useCallback(async () => {
    if (!stakingAddr) return;
    try {
      const stats = (await qmsHttpClient.readContract({
        address: stakingAddr,
        abi: NEXORA_STAKING_ABI,
        functionName: "getVaultStats",
      })) as [bigint, bigint, bigint, bigint];
      setStakeStats({
        totalStaked: stats[0],
        rewardRatePerSecond: stats[1],
        periodFinish: stats[2],
        aprBps: stats[3],
      });
      if (address) {
        const [staked, earned] = await Promise.all([
          qmsHttpClient.readContract({
            address: stakingAddr,
            abi: NEXORA_STAKING_ABI,
            functionName: "stakedBalance",
            args: [address],
          }),
          qmsHttpClient.readContract({
            address: stakingAddr,
            abi: NEXORA_STAKING_ABI,
            functionName: "earned",
            args: [address],
          }),
        ]);
        setUserStake({ staked: staked as bigint, earned: earned as bigint });
      } else {
        setUserStake(null);
      }
    } catch {
      setVerifyError("Could not read Staking Vault ABI at this address.");
    }
  }, [stakingAddr, address]);

  useEffect(() => {
    if (mode === "staking") void refreshStaking();
    else void refreshLending();
  }, [mode, refreshLending, refreshStaking]);

  useEffect(() => {
    if (!isConfirmed) return;
    setAmountInput("");
    setWithdrawColInput("");
    void refetchNative();
    if (mode === "staking") void refreshStaking();
    else void refreshLending();
  }, [isConfirmed, mode, refetchNative, refreshLending, refreshStaking]);

  const handleConnectContract = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    if (!isValidEvmAddress(addrInput)) {
      setVerifyError("Enter a valid EVM contract address (0x…).");
      return;
    }
    const candidate = addrInput.trim() as Address;
    setVerifying(true);
    try {
      const code = await qmsHttpClient.getCode({ address: candidate });
      if (!code || code === "0x") {
        setVerifyError("No contract bytecode deployed at this address on QMS Testnet.");
        return;
      }
      if (mode === "staking") {
        await qmsHttpClient.readContract({
          address: candidate,
          abi: NEXORA_STAKING_ABI,
          functionName: "getVaultStats",
        });
        window.localStorage.setItem(STORAGE_STAKING_KEY, candidate);
        setStakingAddr(candidate);
      } else {
        await qmsHttpClient.readContract({
          address: candidate,
          abi: NEXORA_LENDING_ABI,
          functionName: "getProtocolStats",
        });
        window.localStorage.setItem(STORAGE_LENDING_KEY, candidate);
        setLendingAddr(candidate);
      }
      setAddrInput("");
    } catch {
      setVerifyError(
        mode === "staking"
          ? "Address does not match NexoraStakingVault ABI."
          : "Address does not match NexoraLendingPool ABI."
      );
    } finally {
      setVerifying(false);
    }
  };

  const activeAddress = mode === "staking" ? stakingAddr : lendingAddr;

  // --- If NOT deployed/connected yet: 1-Click Deploy + Verify Existing Card ---
  if (!activeAddress) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] items-start">
        <Card className="p-6 sm:p-7 space-y-5">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#EEF4FC] border border-[#C7DAFA] text-[#003579]">
              {mode === "lending" && <Landmark className="h-6 w-6" />}
              {mode === "borrowing" && <TrendingUp className="h-6 w-6" />}
              {mode === "staking" && <Layers className="h-6 w-6" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-extrabold capitalize text-[#171C26]">
                  NEXORA {mode}
                </h3>
                <Badge variant="success">Compiled &amp; Ready</Badge>
              </div>
              <p className="mt-1.5 text-sm text-[#545963] leading-relaxed">
                {mode === "staking"
                  ? "Real Solidity 0.8.24 Staking Vault (2,934 bytes) is pre-compiled and ready. Click below to deploy it live on QMS Testnet (19480) directly from your MetaMask wallet — no Remix needed!"
                  : "Real Solidity 0.8.24 Lending & Borrowing Pool (5,864 bytes, 70% max LTV, USDC market) is pre-compiled and ready. Deploy once from your wallet to activate BOTH Lending & Borrowing live on QMS Testnet!"}
              </p>
            </div>
          </div>

          <div className="rounded-[16px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 text-xs space-y-1.5 text-[#545963]">
            <div className="flex justify-between">
              <span>Network</span>
              <span className="font-semibold text-[#171C26]">QMS Testnet (19480)</span>
            </div>
            <div className="flex justify-between">
              <span>Compiler</span>
              <span className="font-mono text-[#171C26]">solc 0.8.24 (paris, opt 200)</span>
            </div>
            {mode !== "staking" && (
              <>
                <div className="flex justify-between">
                  <span>Borrow Token</span>
                  <span className="font-mono text-[#003579]">USDC ({shortenAddress(QMS_DEFI_CONTRACTS.usdc, 5)})</span>
                </div>
                <div className="flex justify-between">
                  <span>Initial QMS Price / Max LTV</span>
                  <span className="font-mono text-[#171C26]">0.50 USDC · 70% LTV</span>
                </div>
              </>
            )}
          </div>

          {deployHash && (
            <div className="rounded-[14px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 text-[#003579]">
              <span className="inline-flex items-center gap-2 font-semibold">
                {isDeployConfirming && <Loader2 className="h-4 w-4 animate-spin" />}
                {isDeployConfirming
                  ? "Deploying contract on QMS Testnet…"
                  : isDeployConfirmed
                    ? "Deployed! Activating live UI…"
                    : "Deployment sent to wallet"}
              </span>
              <a
                href={getExplorerTxUrl(deployHash)}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline"
              >
                Track Tx ↗
              </a>
            </div>
          )}

          {(verifyError || deployError) && (
            <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {verifyError || safeErrorMessage(deployError)}
            </p>
          )}

          {!isConnected || wrongNetwork ? (
            <div className="flex items-center gap-3">
              <ConnectWalletButton />
              <span className="text-xs text-[#545963]">Connect wallet on QMS Testnet to deploy</span>
            </div>
          ) : (
            <Button
              size="lg"
              className="w-full"
              disabled={isDeploying || isDeployConfirming}
              onClick={handleOneClickDeploy}
            >
              {isDeploying || isDeployConfirming ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isDeployConfirming ? "Confirming Deployment…" : "Confirm Deploy in Wallet…"}
                </>
              ) : (
                <>
                  <Rocket className="h-4 w-4" />
                  {mode === "staking"
                    ? "Deploy Live Staking Vault (1-Click)"
                    : "Deploy Live Lending & Borrowing Pool (1-Click)"}
                </>
              )}
            </Button>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="capitalize">Or Connect Existing Contract</CardTitle>
            <CardDescription>
              Already deployed {mode === "staking" ? "NexoraStakingVault" : "NexoraLendingPool"}? Paste its address to activate immediately.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={handleConnectContract} className="space-y-3">
              <Input
                placeholder="0x deployed contract address"
                value={addrInput}
                onChange={(e) => setAddrInput(e.target.value)}
                className="font-mono text-xs"
              />
              <Button type="submit" variant="secondary" className="w-full" disabled={verifying}>
                {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Verify &amp; Connect
              </Button>
            </form>
            <p className="text-[11px] text-[#545963] leading-relaxed">
              Verified on-chain via <code>eth_getCode</code> + ABI call before enabling any
              transaction. Set{" "}
              <code>
                {mode === "staking"
                  ? "NEXT_PUBLIC_QMS_STAKING_ADDRESS"
                  : "NEXT_PUBLIC_QMS_LENDING_ADDRESS"}
              </code>{" "}
              in <code>.env.local</code> to enable globally for every visitor.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ---- LIVE STAKING UI ----
  if (mode === "staking") {
    const safeAmt = parseSafePositiveDecimal(amountInput);
    const amtWei = safeAmt ? parseUnits(safeAmt, 18) : null;
    const aprPct = stakeStats ? Number(stakeStats.aprBps) / 100 : 0;

    const handleStakeAction = () => {
      setLocalError(null);
      resetWrite();
      if (!address || wrongNetwork) {
        setLocalError("Connect wallet on QMS Testnet first.");
        return;
      }
      if (!amtWei || amtWei <= 0n) {
        setLocalError("Enter a valid QMS amount.");
        return;
      }
      if (stakeSub === "stake") {
        setTxLabel(`Stake ${safeAmt} QMS`);
        writeContract({
          address: activeAddress,
          abi: NEXORA_STAKING_ABI,
          functionName: "stake",
          value: amtWei,
          chainId: QMS_NETWORK_CONFIG.chainId,
        });
      } else {
        setTxLabel(`Unstake ${safeAmt} QMS`);
        writeContract({
          address: activeAddress,
          abi: NEXORA_STAKING_ABI,
          functionName: "unstake",
          args: [amtWei],
          chainId: QMS_NETWORK_CONFIG.chainId,
        });
      }
    };

    const handleClaim = () => {
      setLocalError(null);
      resetWrite();
      setTxLabel("Claim QMS Staking Rewards");
      writeContract({
        address: activeAddress,
        abi: NEXORA_STAKING_ABI,
        functionName: "claimRewards",
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="success">
            <ShieldCheck className="h-3.5 w-3.5" />
            Live Vault · {shortenAddress(activeAddress, 6)}
          </Badge>
          <div className="flex gap-2">
            <a href={getExplorerAddressUrl(activeAddress)} target="_blank" rel="noreferrer">
              <Button size="sm" variant="outline">
                Scan <ExternalLink className="h-3 w-3" />
              </Button>
            </a>
            <Button size="sm" variant="outline" onClick={() => void refreshStaking()}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs text-[#545963]">Total Staked</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-[#171C26]">
              {stakeStats ? formatTokenAmount(stakeStats.totalStaked, 18, 4) : "—"} QMS
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-[#545963]">On-Chain APR</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-[#003579]">
              {aprPct.toFixed(2)}%
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-[#545963]">Your Staked</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-[#171C26]">
              {userStake ? formatTokenAmount(userStake.staked, 18, 4) : "—"} QMS
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-[#545963]">Earned Rewards</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-emerald-700">
              {userStake ? formatTokenAmount(userStake.earned, 18, 6) : "—"} QMS
            </p>
          </Card>
        </div>

        {txHash && (
          <div className="rounded-[14px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-3 text-xs flex justify-between items-center">
            <span className="font-semibold text-[#003579]">
              {txLabel}: {isConfirming ? "Confirming…" : isConfirmed ? `Confirmed Block #${receipt?.blockNumber?.toString()}` : "Submitted"}
            </span>
            <a href={getExplorerTxUrl(txHash)} target="_blank" rel="noreferrer" className="font-semibold underline text-[#003579]">
              Receipt ↗
            </a>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="inline-flex rounded-[12px] border border-[#DDE1E9] bg-[#F2F4F7] p-1">
              {(["stake", "unstake"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setStakeSub(s);
                    setAmountInput("");
                  }}
                  className={cn(
                    "rounded-[9px] px-4 py-1.5 text-xs font-semibold capitalize cursor-pointer",
                    stakeSub === s ? "bg-[#003579] text-white" : "text-[#545963]"
                  )}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="rounded-[16px] border border-[#E0E4EB] bg-[#F2F4F7] p-4 space-y-2">
              <div className="flex justify-between text-xs text-[#545963]">
                <span>{stakeSub === "stake" ? "Stake Amount" : "Unstake Amount"}</span>
                <span>
                  Available:{" "}
                  <strong className="font-mono text-[#171C26]">
                    {stakeSub === "stake"
                      ? nativeBal ? formatTokenAmount(nativeBal.value, 18, 4) : "—"
                      : userStake ? formatTokenAmount(userStake.staked, 18, 4) : "—"}
                  </strong>{" "}
                  QMS
                </span>
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full bg-transparent font-mono text-2xl font-bold text-[#171C26] focus:outline-none"
              />
              {isConnected && (
                <div className="flex justify-end">
                  <QuickPct
                    onSelect={(pct) =>
                      setAmountInput(
                        stakeSub === "stake"
                          ? pctValue(nativeBal?.value, 18, pct, 5000000000000000n)
                          : pctValue(userStake?.staked, 18, pct)
                      )
                    }
                  />
                </div>
              )}
            </div>

            {(localError || writeError) && (
              <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {localError || safeErrorMessage(writeError)}
              </p>
            )}

            {!isConnected || wrongNetwork ? (
              <ConnectWalletButton />
            ) : (
              <Button size="lg" className="w-full" disabled={isWriting || isConfirming || !amtWei} onClick={handleStakeAction}>
                {isWriting || isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {stakeSub === "stake" ? "Stake QMS" : "Unstake QMS"}
              </Button>
            )}
          </Card>

          <Card className="p-5 sm:p-6 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center gap-2 text-[#003579]">
                <Coins className="h-5 w-5" />
                <h3 className="text-lg font-bold text-[#171C26]">Claim Rewards</h3>
              </div>
              <p className="mt-1 text-xs text-[#545963]">
                Real accrued rewards from the vault&apos;s funded QMS reward stream.
              </p>
              <p className="mt-4 font-mono text-3xl font-extrabold text-emerald-700">
                {userStake ? formatTokenAmount(userStake.earned, 18, 6) : "0"} QMS
              </p>
            </div>
            <Button
              size="lg"
              variant="secondary"
              disabled={!isConnected || !userStake || userStake.earned === 0n || isWriting || isConfirming}
              onClick={handleClaim}
            >
              <CheckCircle2 className="h-4 w-4" />
              Claim Rewards
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  // ---- LIVE LENDING & BORROWING UI ----
  const tokDec = lendStats?.tokenDecimals ?? 6;
  const tokSym = lendStats?.tokenSymbol ?? "USDC";
  const safeAmt = parseSafePositiveDecimal(amountInput);
  const amtWei = safeAmt ? parseUnits(safeAmt, borrowSub === "collateral" && mode === "borrowing" ? 18 : tokDec) : null;
  const safeColWithdraw = parseSafePositiveDecimal(withdrawColInput);
  const colWithdrawWei = safeColWithdraw ? parseUnits(safeColWithdraw, 18) : null;

  const needsTokenApprove =
    Boolean(amtWei && userLendPos && userLendPos.tokenAllowance < amtWei) &&
    ((mode === "lending" && lendSub === "supply") ||
      (mode === "borrowing" && borrowSub === "repay"));

  const handleLendAction = () => {
    setLocalError(null);
    resetWrite();
    if (!address || wrongNetwork || !lendStats) {
      setLocalError("Connect wallet on QMS Testnet first.");
      return;
    }
    if (!amtWei || amtWei <= 0n) {
      setLocalError("Enter a valid positive amount.");
      return;
    }
    if (lendSub === "supply") {
      if (needsTokenApprove) {
        setTxLabel(`Approve ${tokSym} for Lending`);
        writeContract({
          address: lendStats.tokenAddr,
          abi: ERC20_MIN_ABI,
          functionName: "approve",
          args: [activeAddress, amtWei],
          chainId: QMS_NETWORK_CONFIG.chainId,
        });
        return;
      }
      setTxLabel(`Supply ${safeAmt} ${tokSym}`);
      writeContract({
        address: activeAddress,
        abi: NEXORA_LENDING_ABI,
        functionName: "supplyLiquidity",
        args: [amtWei],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    } else {
      setTxLabel(`Withdraw ${safeAmt} ${tokSym}`);
      writeContract({
        address: activeAddress,
        abi: NEXORA_LENDING_ABI,
        functionName: "withdrawLiquidity",
        args: [amtWei],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    }
  };

  const handleBorrowAction = () => {
    setLocalError(null);
    resetWrite();
    if (!address || wrongNetwork || !lendStats) {
      setLocalError("Connect wallet on QMS Testnet first.");
      return;
    }
    if (!amtWei || amtWei <= 0n) {
      setLocalError("Enter a valid positive amount.");
      return;
    }
    if (borrowSub === "collateral") {
      setTxLabel(`Deposit ${safeAmt} QMS Collateral`);
      writeContract({
        address: activeAddress,
        abi: NEXORA_LENDING_ABI,
        functionName: "depositCollateral",
        value: amtWei,
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    } else if (borrowSub === "borrow") {
      setTxLabel(`Borrow ${safeAmt} ${tokSym}`);
      writeContract({
        address: activeAddress,
        abi: NEXORA_LENDING_ABI,
        functionName: "borrow",
        args: [amtWei],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    } else {
      if (needsTokenApprove) {
        setTxLabel(`Approve ${tokSym} for Repay`);
        writeContract({
          address: lendStats.tokenAddr,
          abi: ERC20_MIN_ABI,
          functionName: "approve",
          args: [activeAddress, amtWei],
          chainId: QMS_NETWORK_CONFIG.chainId,
        });
        return;
      }
      setTxLabel(`Repay ${safeAmt} ${tokSym}`);
      writeContract({
        address: activeAddress,
        abi: NEXORA_LENDING_ABI,
        functionName: "repay",
        args: [amtWei],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    }
  };

  const handleWithdrawCollateral = () => {
    if (!colWithdrawWei || !address || wrongNetwork) return;
    setLocalError(null);
    resetWrite();
    setTxLabel(`Withdraw ${safeColWithdraw} QMS Collateral`);
    writeContract({
      address: activeAddress,
      abi: NEXORA_LENDING_ABI,
      functionName: "withdrawCollateral",
      args: [colWithdrawWei],
      chainId: QMS_NETWORK_CONFIG.chainId,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="success">
          <ShieldCheck className="h-3.5 w-3.5" />
          Live Pool · {shortenAddress(activeAddress, 6)}
        </Badge>
        <div className="flex gap-2">
          <a href={getExplorerAddressUrl(activeAddress)} target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline">
              Scan <ExternalLink className="h-3 w-3" />
            </Button>
          </a>
          <Button size="sm" variant="outline" onClick={() => void refreshLending()}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Live Protocol KPIs */}
      <div className="grid gap-4 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-[#545963]">Total Supplied</p>
          <p className="mt-1 font-mono text-lg font-extrabold text-[#171C26]">
            {lendStats ? `${formatTokenAmount(lendStats.totalSupplied, tokDec, 2)} ${tokSym}` : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#545963]">Total Borrowed</p>
          <p className="mt-1 font-mono text-lg font-extrabold text-[#003579]">
            {lendStats ? `${formatTokenAmount(lendStats.totalBorrowed, tokDec, 2)} ${tokSym}` : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#545963]">Utilization</p>
          <p className="mt-1 font-mono text-lg font-extrabold text-[#171C26]">
            {lendStats ? `${(Number(lendStats.utilizationBps) / 100).toFixed(2)}%` : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#545963]">Borrow APR (Fixed)</p>
          <p className="mt-1 font-mono text-lg font-extrabold text-[#003579]">
            {lendStats ? `${(Number(lendStats.borrowAprBps) / 100).toFixed(2)}%` : "—"}
          </p>
        </Card>
      </div>

      {txHash && (
        <div className="rounded-[14px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-3 text-xs flex justify-between items-center">
          <span className="font-semibold text-[#003579]">
            {txLabel}: {isConfirming ? "Confirming…" : isConfirmed ? `Confirmed Block #${receipt?.blockNumber?.toString()}` : "Submitted"}
          </span>
          <a href={getExplorerTxUrl(txHash)} target="_blank" rel="noreferrer" className="font-semibold underline text-[#003579]">
            Receipt ↗
          </a>
        </div>
      )}

      {mode === "lending" ? (
        <Card className="max-w-lg p-5 sm:p-6 space-y-4">
          <div className="inline-flex rounded-[12px] border border-[#DDE1E9] bg-[#F2F4F7] p-1">
            {(["supply", "withdraw"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setLendSub(s);
                  setAmountInput("");
                }}
                className={cn(
                  "rounded-[9px] px-4 py-1.5 text-xs font-semibold capitalize cursor-pointer",
                  lendSub === s ? "bg-[#003579] text-white" : "text-[#545963]"
                )}
              >
                {s} {tokSym}
              </button>
            ))}
          </div>

          <div className="rounded-[16px] border border-[#E0E4EB] bg-[#F2F4F7] p-4 space-y-2">
            <div className="flex justify-between text-xs text-[#545963]">
              <span>Amount ({tokSym})</span>
              <span>
                {lendSub === "supply" ? "Wallet" : "Supplied"}:{" "}
                <strong className="font-mono text-[#171C26]">
                  {userLendPos
                    ? formatTokenAmount(lendSub === "supply" ? userLendPos.tokenBal : userLendPos.supplied, tokDec, 4)
                    : "—"}
                </strong>
              </span>
            </div>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full bg-transparent font-mono text-2xl font-bold text-[#171C26] focus:outline-none"
            />
            {isConnected && (
              <div className="flex justify-end">
                <QuickPct
                  onSelect={(pct) =>
                    setAmountInput(
                      pctValue(
                        lendSub === "supply" ? userLendPos?.tokenBal : userLendPos?.supplied,
                        tokDec,
                        pct
                      )
                    )
                  }
                />
              </div>
            )}
          </div>

          {(localError || writeError) && (
            <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {localError || safeErrorMessage(writeError)}
            </p>
          )}

          {!isConnected || wrongNetwork ? (
            <ConnectWalletButton />
          ) : (
            <Button size="lg" className="w-full" disabled={isWriting || isConfirming || !amtWei} onClick={handleLendAction}>
              {isWriting || isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {lendSub === "supply"
                ? needsTokenApprove
                  ? `Step 1: Approve ${tokSym}`
                  : `Supply ${tokSym}`
                : `Withdraw ${tokSym}`}
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 items-start">
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="inline-flex rounded-[12px] border border-[#DDE1E9] bg-[#F2F4F7] p-1">
              {(["collateral", "borrow", "repay"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setBorrowSub(s);
                    setAmountInput("");
                  }}
                  className={cn(
                    "rounded-[9px] px-3.5 py-1.5 text-xs font-semibold capitalize cursor-pointer",
                    borrowSub === s ? "bg-[#003579] text-white" : "text-[#545963]"
                  )}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="rounded-[16px] border border-[#E0E4EB] bg-[#F2F4F7] p-4 space-y-2">
              <div className="flex justify-between text-xs text-[#545963]">
                <span>
                  {borrowSub === "collateral"
                    ? "Deposit QMS Collateral"
                    : borrowSub === "borrow"
                      ? `Borrow ${tokSym} (70% max LTV)`
                      : `Repay ${tokSym}`}
                </span>
                <span className="font-mono text-[#171C26]">
                  {borrowSub === "collateral"
                    ? `${nativeBal ? formatTokenAmount(nativeBal.value, 18, 4) : "—"} QMS`
                    : borrowSub === "borrow"
                      ? `Max: ${userLendPos ? formatTokenAmount(userLendPos.availableBorrow, tokDec, 4) : "—"}`
                      : `Debt: ${userLendPos ? formatTokenAmount(userLendPos.debt, tokDec, 4) : "—"}`}
                </span>
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full bg-transparent font-mono text-2xl font-bold text-[#171C26] focus:outline-none"
              />
              {isConnected && (
                <div className="flex justify-end">
                  <QuickPct
                    onSelect={(pct) =>
                      setAmountInput(
                        borrowSub === "collateral"
                          ? pctValue(nativeBal?.value, 18, pct, 5000000000000000n)
                          : borrowSub === "borrow"
                            ? pctValue(userLendPos?.availableBorrow, tokDec, pct)
                            : pctValue(userLendPos?.debt, tokDec, pct)
                      )
                    }
                  />
                </div>
              )}
            </div>

            {(localError || writeError) && (
              <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {localError || safeErrorMessage(writeError)}
              </p>
            )}

            {!isConnected || wrongNetwork ? (
              <ConnectWalletButton />
            ) : (
              <Button size="lg" className="w-full" disabled={isWriting || isConfirming || !amtWei} onClick={handleBorrowAction}>
                {isWriting || isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {borrowSub === "collateral"
                  ? "Deposit QMS Collateral"
                  : borrowSub === "borrow"
                    ? `Borrow ${tokSym}`
                    : needsTokenApprove
                      ? `Step 1: Approve ${tokSym}`
                      : `Repay ${tokSym}`}
              </Button>
            )}
          </Card>

          <Card className="p-5 sm:p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold text-[#171C26]">Your Borrow Position</h3>
            {[
              { label: "Collateral Locked", value: `${userLendPos ? formatTokenAmount(userLendPos.collateral, 18, 4) : "—"} QMS` },
              { label: "Total Debt (Principal + Interest)", value: `${userLendPos ? formatTokenAmount(userLendPos.debt, tokDec, 6) : "—"} ${tokSym}` },
              { label: "Max Borrowable (70% LTV)", value: `${userLendPos ? formatTokenAmount(userLendPos.maxBorrow, tokDec, 4) : "—"} ${tokSym}` },
              { label: "Available to Borrow", value: `${userLendPos ? formatTokenAmount(userLendPos.availableBorrow, tokDec, 4) : "—"} ${tokSym}` },
            ].map((r) => (
              <div key={r.label} className="flex justify-between rounded-[12px] bg-[#F7F8FA] border border-[#E0E4EB] px-3 py-2.5">
                <span className="text-[#545963]">{r.label}</span>
                <span className="font-mono font-bold text-[#003579]">{r.value}</span>
              </div>
            ))}

            <div className="pt-2 border-t border-[#E0E4EB] space-y-2">
              <p className="font-semibold text-[#171C26]">Withdraw QMS Collateral</p>
              <div className="flex gap-2">
                <Input
                  placeholder="QMS amount"
                  value={withdrawColInput}
                  onChange={(e) => setWithdrawColInput(e.target.value)}
                  className="font-mono text-xs"
                />
                <Button
                  variant="secondary"
                  disabled={!colWithdrawWei || isWriting || isConfirming || !isConnected}
                  onClick={handleWithdrawCollateral}
                >
                  Withdraw
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
