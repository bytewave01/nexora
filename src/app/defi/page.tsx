"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  useAccount,
  useBalance,
  useChainId,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatUnits, parseUnits, type Address } from "viem";
import { ProtocolModules } from "@/components/defi/protocol-modules";
import {
  ArrowDownUp,
  ArrowLeftRight,
  CheckCircle2,
  Droplets,
  ExternalLink,
  Landmark,
  Layers,
  Loader2,
  Minus,
  PieChart,
  Plus,
  RefreshCw,
  Search,
  Settings2,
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
import {
  ERC20_MIN_ABI,
  QMS_CORE_POOLS,
  QMS_DEFI_CONTRACTS,
  QMS_TOKENS,
  QWAP_ROUTER_ABI,
  UNISWAP_V2_FACTORY_ABI,
  UNISWAP_V2_PAIR_ABI,
  WQMS_ABI,
  buildSwapPath,
  isWrapPair,
  type QmsToken,
} from "@/lib/qms/defi";
import {
  cn,
  formatTokenAmount,
  isValidEvmAddress,
  parseSafePositiveDecimal,
  safeErrorMessage,
  shortenAddress,
} from "@/lib/utils";

type DefiTab = "swap" | "liquidity" | "lending" | "borrowing" | "staking" | "portfolio";
type LiqMode = "add" | "remove";

interface VerificationResult {
  address: string;
  hasBytecode: boolean;
  byteLength: number;
  factory?: string | null;
  wqms?: string | null;
  weth?: string | null;
  symbol?: string | null;
  decimals?: number | null;
}

interface PoolSnapshot {
  id: string;
  pairAddress: Address;
  tokenA: QmsToken;
  tokenB: QmsToken;
  reserveA: bigint;
  reserveB: bigint;
  totalSupply: bigint;
  userLpBalance: bigint;
}

function TokenBadge({ token, size = "sm" }: { token: QmsToken; size?: "sm" | "md" }) {
  const dims = size === "md" ? "h-9 w-9" : "h-5 w-5";
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full overflow-hidden bg-white",
        dims,
        token.isWrappedNative
          ? "ring-2 ring-[#003579]/70"
          : "ring-1 ring-[#DDE1E9]"
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={token.logoUrl}
        alt={token.symbol}
        className="h-full w-full object-cover"
      />
    </span>
  );
}

function PercentButtons({
  options = [25, 50, 75, 100],
  disabled,
  onSelect,
}: {
  options?: number[];
  disabled?: boolean;
  onSelect: (pct: number) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      {options.map((pct) => (
        <button
          key={pct}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(pct)}
          className="rounded-[7px] border border-[#D4D9E2] bg-white px-2 py-0.5 text-[10px] font-bold text-[#003579] transition hover:bg-[#003579] hover:text-white hover:border-[#003579] disabled:opacity-40 cursor-pointer"
        >
          {pct === 100 ? "MAX" : `${pct}%`}
        </button>
      ))}
    </div>
  );
}

function applyPercentAmount(
  balance: bigint | undefined,
  decimals: number,
  pct: number,
  reserveGasWei = 0n
): string {
  if (balance === undefined || balance <= 0n) return "";
  const usable = reserveGasWei > 0n && balance > reserveGasWei ? balance - reserveGasWei : balance;
  const portion = (usable * BigInt(pct)) / 100n;
  if (portion <= 0n) return "";
  return formatUnits(portion, decimals);
}

export default function DeFiPage() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const wrongNetwork = isConnected && !isQmsChain(chainId);

  const [tab, setTab] = useState<DefiTab>("swap");
  const [slippage, setSlippage] = useState("0.5");
  const [showSlippage, setShowSlippage] = useState(false);

  // Swap state
  const [tokenInSymbol, setTokenInSymbol] = useState("QMS");
  const [tokenOutSymbol, setTokenOutSymbol] = useState("USDC");
  const [payAmount, setPayAmount] = useState("");
  const [quoteOutRaw, setQuoteOutRaw] = useState<bigint | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Live balances (native + ERC20)
  const [erc20Balances, setErc20Balances] = useState<Record<string, bigint>>({});
  const [allowanceRaw, setAllowanceRaw] = useState<bigint>(0n);
  const [balancesLoading, setBalancesLoading] = useState(false);

  // Live pools & factory stats
  const [factoryPairCount, setFactoryPairCount] = useState<number | null>(null);
  const [pools, setPools] = useState<PoolSnapshot[]>([]);
  const [poolsLoading, setPoolsLoading] = useState(false);

  // Liquidity state (Add + Remove)
  const [liqMode, setLiqMode] = useState<LiqMode>("add");
  const [liqTokenSymbol, setLiqTokenSymbol] = useState("USDC");
  const [liqQmsAmount, setLiqQmsAmount] = useState("");
  const [liqTokenAmount, setLiqTokenAmount] = useState("");
  const [liqAllowance, setLiqAllowance] = useState<bigint>(0n);
  const [removeLpAmount, setRemoveLpAmount] = useState("");
  const [removeLpAllowance, setRemoveLpAllowance] = useState<bigint>(0n);

  // Tx tracking
  const [txActionLabel, setTxActionLabel] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // Live Contract Verifier (shared across Swap + Lending/Borrowing/Staking)
  const [probeAddr, setProbeAddr] = useState("");
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<VerificationResult | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);

  const tokenIn = useMemo(
    () => QMS_TOKENS.find((t) => t.symbol === tokenInSymbol) ?? QMS_TOKENS[0]!,
    [tokenInSymbol]
  );
  const tokenOut = useMemo(
    () => QMS_TOKENS.find((t) => t.symbol === tokenOutSymbol) ?? QMS_TOKENS[1]!,
    [tokenOutSymbol]
  );
  const liqToken = useMemo(
    () => QMS_TOKENS.find((t) => t.symbol === liqTokenSymbol && t.address !== "native") ?? QMS_TOKENS[1]!,
    [liqTokenSymbol]
  );

  const swapPath = useMemo(() => buildSwapPath(tokenIn, tokenOut), [tokenIn, tokenOut]);
  const isWrapOrUnwrap = useMemo(() => isWrapPair(tokenIn, tokenOut), [tokenIn, tokenOut]);
  const activeLiqPool = useMemo(
    () => pools.find((p) => p.tokenB.symbol === liqToken.symbol) ?? null,
    [pools, liqToken.symbol]
  );

  const { data: nativeBalance, refetch: refetchNative } = useBalance({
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

  const {
    data: receipt,
    isLoading: isConfirming,
    isSuccess: isConfirmed,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: { enabled: Boolean(txHash) },
  });

  const fetchTokenBalances = useCallback(async () => {
    if (!address) {
      setErc20Balances({});
      setAllowanceRaw(0n);
      setLiqAllowance(0n);
      setRemoveLpAllowance(0n);
      return;
    }
    setBalancesLoading(true);
    try {
      const results = await Promise.all(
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
      const map: Record<string, bigint> = {};
      for (const [sym, val] of results) map[sym] = val;
      setErc20Balances(map);

      // Swap token allowance
      if (tokenIn.address !== "native") {
        const allow = await qmsHttpClient.readContract({
          address: tokenIn.address,
          abi: ERC20_MIN_ABI,
          functionName: "allowance",
          args: [address, QMS_DEFI_CONTRACTS.router],
        });
        setAllowanceRaw(allow as bigint);
      } else {
        setAllowanceRaw(0n);
      }

      // Add Liquidity token allowance
      if (liqToken.address !== "native") {
        const allow = await qmsHttpClient.readContract({
          address: liqToken.address,
          abi: ERC20_MIN_ABI,
          functionName: "allowance",
          args: [address, QMS_DEFI_CONTRACTS.router],
        });
        setLiqAllowance(allow as bigint);
      }

      // Remove Liquidity LP allowance
      const poolCfg = QMS_CORE_POOLS.find((p) => p.tokenB.symbol === liqToken.symbol);
      if (poolCfg) {
        const lpAllow = await qmsHttpClient.readContract({
          address: poolCfg.pairAddress,
          abi: ERC20_MIN_ABI,
          functionName: "allowance",
          args: [address, QMS_DEFI_CONTRACTS.router],
        });
        setRemoveLpAllowance(lpAllow as bigint);
      }
    } catch {
      // Retain last known balances on transient RPC hiccup
    } finally {
      setBalancesLoading(false);
    }
  }, [address, tokenIn, liqToken]);

  const fetchPools = useCallback(async () => {
    setPoolsLoading(true);
    try {
      const [count, poolRows] = await Promise.all([
        qmsHttpClient
          .readContract({
            address: QMS_DEFI_CONTRACTS.factory,
            abi: UNISWAP_V2_FACTORY_ABI,
            functionName: "allPairsLength",
          })
          .catch(() => null),
        Promise.all(
          QMS_CORE_POOLS.map(async (pool) => {
            const [t0, reserves, supply, userLp] = await Promise.all([
              qmsHttpClient.readContract({
                address: pool.pairAddress,
                abi: UNISWAP_V2_PAIR_ABI,
                functionName: "token0",
              }),
              qmsHttpClient.readContract({
                address: pool.pairAddress,
                abi: UNISWAP_V2_PAIR_ABI,
                functionName: "getReserves",
              }),
              qmsHttpClient.readContract({
                address: pool.pairAddress,
                abi: UNISWAP_V2_PAIR_ABI,
                functionName: "totalSupply",
              }),
              address
                ? qmsHttpClient
                    .readContract({
                      address: pool.pairAddress,
                      abi: UNISWAP_V2_PAIR_ABI,
                      functionName: "balanceOf",
                      args: [address],
                    })
                    .catch(() => 0n)
                : Promise.resolve(0n),
            ]);
            const [r0, r1] = reserves as [bigint, bigint, number];
            const isA0 = (t0 as string).toLowerCase() === pool.tokenA.wrappedAddress.toLowerCase();
            return {
              ...pool,
              reserveA: isA0 ? r0 : r1,
              reserveB: isA0 ? r1 : r0,
              totalSupply: supply as bigint,
              userLpBalance: userLp as bigint,
            } satisfies PoolSnapshot;
          })
        ),
      ]);
      if (count !== null) setFactoryPairCount(Number(count));
      setPools(poolRows);
    } catch {
      // Keep graceful UI
    } finally {
      setPoolsLoading(false);
    }
  }, [address]);

  useEffect(() => {
    void fetchTokenBalances();
  }, [fetchTokenBalances]);

  useEffect(() => {
    void fetchPools();
  }, [fetchPools]);

  // Immediately refresh balances, allowances, and pools when any tx confirms on-chain
  useEffect(() => {
    if (!isConfirmed) return;
    void refetchNative();
    void fetchTokenBalances();
    void fetchPools();
  }, [isConfirmed, refetchNative, fetchTokenBalances, fetchPools]);

  // Live Swap Quote via ROUTER.getAmountsOut()
  const safePay = parseSafePositiveDecimal(payAmount);
  const amountInWei = useMemo(() => {
    if (!safePay) return null;
    try {
      return parseUnits(safePay, tokenIn.decimals);
    } catch {
      return null;
    }
  }, [safePay, tokenIn.decimals]);

  useEffect(() => {
    let cancelled = false;
    setQuoteOutRaw(null);
    setQuoteError(null);
    if (!amountInWei || amountInWei <= 0n || tokenIn.symbol === tokenOut.symbol) {
      setQuoteLoading(false);
      return;
    }
    // 1:1 native QMS <-> WQMS wrap/unwrap (zero fee, zero slippage)
    if (isWrapOrUnwrap) {
      setQuoteOutRaw(amountInWei);
      setQuoteLoading(false);
      return;
    }
    setQuoteLoading(true);
    const loadQuote = async () => {
      try {
        const amounts = (await qmsHttpClient.readContract({
          address: QMS_DEFI_CONTRACTS.router,
          abi: QWAP_ROUTER_ABI,
          functionName: "getAmountsOut",
          args: [amountInWei, swapPath],
        })) as bigint[];
        if (cancelled) return;
        const out = amounts[amounts.length - 1] ?? null;
        setQuoteOutRaw(out);
      } catch (err) {
        if (cancelled) return;
        setQuoteOutRaw(null);
        setQuoteError(
          err instanceof Error
            ? "No liquidity route available for this pair/amount."
            : "Failed to fetch live quote."
        );
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    };
    const timer = setTimeout(() => void loadQuote(), 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [amountInWei, swapPath, tokenIn.symbol, tokenOut.symbol, isWrapOrUnwrap]);

  const tokenInBalanceRaw =
    tokenIn.address === "native" ? nativeBalance?.value : erc20Balances[tokenIn.symbol];
  const tokenOutBalanceRaw =
    tokenOut.address === "native" ? nativeBalance?.value : erc20Balances[tokenOut.symbol];
  const liqTokenBalanceRaw = erc20Balances[liqToken.symbol];

  const slippageBps = BigInt(Math.round((Number(slippage) || 0.5) * 100));
  const minOutRaw =
    quoteOutRaw !== null ? (quoteOutRaw * (10_000n - slippageBps)) / 10_000n : null;

  // Real Swap Rate & Price Impact % from pool reserves (when direct pool exists)
  const swapRateLabel = useMemo(() => {
    if (!amountInWei || amountInWei <= 0n || !quoteOutRaw) return null;
    const inNum = Number(formatUnits(amountInWei, tokenIn.decimals));
    const outNum = Number(formatUnits(quoteOutRaw, tokenOut.decimals));
    if (inNum <= 0) return null;
    return `1 ${tokenIn.symbol} ≈ ${(outNum / inNum).toFixed(6).replace(/\.?0+$/, "")} ${tokenOut.symbol}`;
  }, [amountInWei, quoteOutRaw, tokenIn, tokenOut]);

  const priceImpactPct = useMemo(() => {
    if (!amountInWei || !quoteOutRaw) return null;
    const pair = pools.find(
      (p) =>
        (p.tokenA.wrappedAddress.toLowerCase() === tokenIn.wrappedAddress.toLowerCase() &&
          p.tokenB.wrappedAddress.toLowerCase() === tokenOut.wrappedAddress.toLowerCase()) ||
        (p.tokenB.wrappedAddress.toLowerCase() === tokenIn.wrappedAddress.toLowerCase() &&
          p.tokenA.wrappedAddress.toLowerCase() === tokenOut.wrappedAddress.toLowerCase())
    );
    if (!pair || pair.reserveA === 0n || pair.reserveB === 0n) return null;
    const inIsA = pair.tokenA.wrappedAddress.toLowerCase() === tokenIn.wrappedAddress.toLowerCase();
    const resIn = Number(formatUnits(inIsA ? pair.reserveA : pair.reserveB, tokenIn.decimals));
    const resOut = Number(formatUnits(inIsA ? pair.reserveB : pair.reserveA, tokenOut.decimals));
    if (resIn <= 0 || resOut <= 0) return null;
    const spotOut = Number(formatUnits(amountInWei, tokenIn.decimals)) * (resOut / resIn);
    const actualOut = Number(formatUnits(quoteOutRaw, tokenOut.decimals));
    const impact = Math.max(0, ((spotOut - actualOut) / spotOut) * 100);
    return impact;
  }, [amountInWei, quoteOutRaw, pools, tokenIn, tokenOut]);

  const needsApproval =
    !isWrapOrUnwrap &&
    tokenIn.address !== "native" &&
    amountInWei !== null &&
    allowanceRaw < amountInWei;

  const insufficientBalance =
    amountInWei !== null &&
    tokenInBalanceRaw !== undefined &&
    amountInWei > tokenInBalanceRaw;

  const handleFlipTokens = () => {
    setTokenInSymbol(tokenOutSymbol);
    setTokenOutSymbol(tokenInSymbol);
    setPayAmount("");
    setQuoteOutRaw(null);
    setLocalError(null);
  };

  const handleSelectPayPct = (pct: number) => {
    const val = applyPercentAmount(
      tokenInBalanceRaw,
      tokenIn.decimals,
      pct,
      tokenIn.address === "native" ? 5000000000000000n : 0n
    );
    if (val) setPayAmount(val);
  };

  const handleSwapOrApprove = () => {
    setLocalError(null);
    resetWrite();
    if (!address || !isConnected || wrongNetwork) {
      setLocalError(`Connect your wallet on QMS Testnet (Chain ID ${QMS_NETWORK_CONFIG.chainId}).`);
      return;
    }
    if (!amountInWei || amountInWei <= 0n) {
      setLocalError("Enter a valid positive amount.");
      return;
    }
    if (insufficientBalance) {
      setLocalError(`Insufficient ${tokenIn.symbol} balance.`);
      return;
    }

    if (isWrapOrUnwrap) {
      if (tokenIn.symbol === "QMS") {
        setTxActionLabel(`Wrap ${safePay} QMS → WQMS (1:1)`);
        writeContract({
          address: QMS_DEFI_CONTRACTS.wqms,
          abi: WQMS_ABI,
          functionName: "deposit",
          value: amountInWei,
          chainId: QMS_NETWORK_CONFIG.chainId,
        });
      } else {
        setTxActionLabel(`Unwrap ${safePay} WQMS → QMS (1:1)`);
        writeContract({
          address: QMS_DEFI_CONTRACTS.wqms,
          abi: WQMS_ABI,
          functionName: "withdraw",
          args: [amountInWei],
          chainId: QMS_NETWORK_CONFIG.chainId,
        });
      }
      return;
    }

    if (needsApproval && tokenIn.address !== "native") {
      setTxActionLabel(`Approve ${tokenIn.symbol}`);
      writeContract({
        address: tokenIn.address,
        abi: ERC20_MIN_ABI,
        functionName: "approve",
        args: [QMS_DEFI_CONTRACTS.router, amountInWei],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
      return;
    }

    if (!minOutRaw) {
      setLocalError("Wait for live quote before swapping.");
      return;
    }

    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
    setTxActionLabel(`Swap ${safePay} ${tokenIn.symbol} → ${tokenOut.symbol}`);

    if (tokenIn.address === "native") {
      writeContract({
        address: QMS_DEFI_CONTRACTS.router,
        abi: QWAP_ROUTER_ABI,
        functionName: "swapExactETHForTokens",
        args: [minOutRaw, swapPath, address, deadline],
        value: amountInWei,
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    } else if (tokenOut.address === "native") {
      writeContract({
        address: QMS_DEFI_CONTRACTS.router,
        abi: QWAP_ROUTER_ABI,
        functionName: "swapExactTokensForETH",
        args: [amountInWei, minOutRaw, swapPath, address, deadline],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    } else {
      writeContract({
        address: QMS_DEFI_CONTRACTS.router,
        abi: QWAP_ROUTER_ABI,
        functionName: "swapExactTokensForTokens",
        args: [amountInWei, minOutRaw, swapPath, address, deadline],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
    }
  };

  // --- TWO-WAY LIQUIDITY RATIO SYNC ---
  const handleLiqQmsChange = (val: string) => {
    setLiqQmsAmount(val);
    const clean = parseSafePositiveDecimal(val);
    if (!clean || !activeLiqPool || activeLiqPool.reserveA === 0n) {
      setLiqTokenAmount("");
      return;
    }
    try {
      const qmsWei = parseUnits(clean, 18);
      const tokenNeeded = (qmsWei * activeLiqPool.reserveB) / activeLiqPool.reserveA;
      setLiqTokenAmount(formatUnits(tokenNeeded, liqToken.decimals));
    } catch {
      setLiqTokenAmount("");
    }
  };

  const handleLiqTokenChange = (val: string) => {
    setLiqTokenAmount(val);
    const clean = parseSafePositiveDecimal(val);
    if (!clean || !activeLiqPool || activeLiqPool.reserveB === 0n) {
      setLiqQmsAmount("");
      return;
    }
    try {
      const tokWei = parseUnits(clean, liqToken.decimals);
      const qmsNeeded = (tokWei * activeLiqPool.reserveA) / activeLiqPool.reserveB;
      setLiqQmsAmount(formatUnits(qmsNeeded, 18));
    } catch {
      setLiqQmsAmount("");
    }
  };

  const liqQmsClean = parseSafePositiveDecimal(liqQmsAmount);
  const liqTokClean = parseSafePositiveDecimal(liqTokenAmount);
  const liqQmsWei = useMemo(() => {
    if (!liqQmsClean) return null;
    try {
      return parseUnits(liqQmsClean, 18);
    } catch {
      return null;
    }
  }, [liqQmsClean]);
  const liqTokWei = useMemo(() => {
    if (!liqTokClean) return null;
    try {
      return parseUnits(liqTokClean, liqToken.decimals);
    } catch {
      return null;
    }
  }, [liqTokClean, liqToken.decimals]);

  const liqNeedsApprove = liqTokWei !== null && liqAllowance < liqTokWei;
  const liqApprovedReady = liqTokWei !== null && liqAllowance >= liqTokWei && liqAllowance > 0n;
  const liqInsufficientQms =
    liqQmsWei !== null && nativeBalance?.value !== undefined && liqQmsWei > nativeBalance.value;
  const liqInsufficientTok =
    liqTokWei !== null && liqTokenBalanceRaw !== undefined && liqTokWei > liqTokenBalanceRaw;

  const estLpMinted = useMemo(() => {
    if (!activeLiqPool || !liqQmsWei || activeLiqPool.reserveA === 0n || activeLiqPool.totalSupply === 0n) {
      return null;
    }
    return (liqQmsWei * activeLiqPool.totalSupply) / activeLiqPool.reserveA;
  }, [activeLiqPool, liqQmsWei]);

  const estPoolSharePct = useMemo(() => {
    if (!activeLiqPool || !estLpMinted) return null;
    const newTotal = activeLiqPool.totalSupply + estLpMinted;
    if (newTotal === 0n) return null;
    return Number((estLpMinted * 1000000n) / newTotal) / 10000;
  }, [activeLiqPool, estLpMinted]);

  const handleAddLiquidity = () => {
    setLocalError(null);
    resetWrite();
    if (!address || !isConnected || wrongNetwork) {
      setLocalError("Connect your wallet on QMS Testnet first.");
      return;
    }
    if (!liqQmsWei || !liqTokWei || liqToken.address === "native") {
      setLocalError("Enter valid QMS and token amounts.");
      return;
    }
    if (liqInsufficientQms) {
      setLocalError("Insufficient QMS balance for this liquidity deposit.");
      return;
    }
    if (liqInsufficientTok) {
      setLocalError(`Insufficient ${liqToken.symbol} balance for this liquidity deposit.`);
      return;
    }
    if (liqNeedsApprove) {
      setTxActionLabel(`Approve ${liqToken.symbol} for Liquidity`);
      writeContract({
        address: liqToken.address,
        abi: ERC20_MIN_ABI,
        functionName: "approve",
        args: [QMS_DEFI_CONTRACTS.router, liqTokWei],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
      return;
    }
    const minQms = (liqQmsWei * (10_000n - slippageBps)) / 10_000n;
    const minTok = (liqTokWei * (10_000n - slippageBps)) / 10_000n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
    setTxActionLabel(`Supply QMS / ${liqToken.symbol} Liquidity`);
    writeContract({
      address: QMS_DEFI_CONTRACTS.router,
      abi: QWAP_ROUTER_ABI,
      functionName: "addLiquidityETH",
      args: [liqToken.address, liqTokWei, minTok, minQms, address, deadline],
      value: liqQmsWei,
      chainId: QMS_NETWORK_CONFIG.chainId,
    });
  };

  // --- REMOVE LIQUIDITY CALCULATIONS ---
  const removeLpClean = parseSafePositiveDecimal(removeLpAmount);
  const removeLpWei = useMemo(() => {
    if (!removeLpClean) return null;
    try {
      return parseUnits(removeLpClean, 18);
    } catch {
      return null;
    }
  }, [removeLpClean]);

  const removeOutQms = useMemo(() => {
    if (!activeLiqPool || !removeLpWei || activeLiqPool.totalSupply === 0n) return null;
    return (removeLpWei * activeLiqPool.reserveA) / activeLiqPool.totalSupply;
  }, [activeLiqPool, removeLpWei]);

  const removeOutTok = useMemo(() => {
    if (!activeLiqPool || !removeLpWei || activeLiqPool.totalSupply === 0n) return null;
    return (removeLpWei * activeLiqPool.reserveB) / activeLiqPool.totalSupply;
  }, [activeLiqPool, removeLpWei]);

  const removeNeedsApprove = removeLpWei !== null && removeLpAllowance < removeLpWei;
  const removeInsufficientLp =
    removeLpWei !== null && activeLiqPool !== null && removeLpWei > activeLiqPool.userLpBalance;

  const handleRemoveLiquidity = () => {
    setLocalError(null);
    resetWrite();
    if (!address || !isConnected || wrongNetwork || !activeLiqPool) {
      setLocalError("Connect your wallet on QMS Testnet first.");
      return;
    }
    if (!removeLpWei || removeLpWei <= 0n || liqToken.address === "native") {
      setLocalError("Enter a valid LP token amount to remove.");
      return;
    }
    if (removeInsufficientLp) {
      setLocalError("Entered amount exceeds your QWAP-LP balance.");
      return;
    }
    if (removeNeedsApprove) {
      setTxActionLabel(`Approve QWAP-LP (${liqToken.symbol})`);
      writeContract({
        address: activeLiqPool.pairAddress,
        abi: ERC20_MIN_ABI,
        functionName: "approve",
        args: [QMS_DEFI_CONTRACTS.router, removeLpWei],
        chainId: QMS_NETWORK_CONFIG.chainId,
      });
      return;
    }
    if (!removeOutQms || !removeOutTok) return;
    const minQms = (removeOutQms * (10_000n - slippageBps)) / 10_000n;
    const minTok = (removeOutTok * (10_000n - slippageBps)) / 10_000n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
    setTxActionLabel(`Remove QMS / ${liqToken.symbol} Liquidity`);
    writeContract({
      address: QMS_DEFI_CONTRACTS.router,
      abi: QWAP_ROUTER_ABI,
      functionName: "removeLiquidityETH",
      args: [liqToken.address, removeLpWei, minTok, minQms, address, deadline],
      chainId: QMS_NETWORK_CONFIG.chainId,
    });
  };

  const handleProbeContract = async (e: React.FormEvent) => {
    e.preventDefault();
    setProbeError(null);
    setProbeResult(null);
    if (!isValidEvmAddress(probeAddr)) {
      setProbeError("Enter a valid EVM contract address (0x…).");
      return;
    }
    const target = probeAddr.trim() as Address;
    setProbing(true);
    try {
      const code = await qmsHttpClient.getCode({ address: target });
      const hasBytecode = Boolean(code && code !== "0x");
      const byteLength = hasBytecode && code ? (code.length - 2) / 2 : 0;
      if (!hasBytecode) {
        setProbeResult({ address: target, hasBytecode: false, byteLength: 0 });
        return;
      }
      const [factory, wqms, weth, symbol, decimals] = await Promise.all([
        qmsHttpClient.readContract({ address: target, abi: QWAP_ROUTER_ABI, functionName: "factory" }).catch(() => null),
        qmsHttpClient.readContract({ address: target, abi: QWAP_ROUTER_ABI, functionName: "WQMS" }).catch(() => null),
        qmsHttpClient.readContract({ address: target, abi: QWAP_ROUTER_ABI, functionName: "WETH" }).catch(() => null),
        qmsHttpClient.readContract({ address: target, abi: ERC20_MIN_ABI, functionName: "symbol" }).catch(() => null),
        qmsHttpClient.readContract({ address: target, abi: ERC20_MIN_ABI, functionName: "decimals" }).catch(() => null),
      ]);
      setProbeResult({
        address: target,
        hasBytecode: true,
        byteLength,
        factory: typeof factory === "string" ? factory : null,
        wqms: typeof wqms === "string" ? wqms : null,
        weth: typeof weth === "string" ? weth : null,
        symbol: typeof symbol === "string" ? symbol : null,
        decimals: typeof decimals === "number" ? decimals : null,
      });
    } catch {
      setProbeError("RPC lookup failed. Check network connection and try again.");
    } finally {
      setProbing(false);
    }
  };

  const tabs: Array<{ id: DefiTab; label: string; icon: React.ElementType }> = [
    { id: "swap", label: "Swap", icon: ArrowLeftRight },
    { id: "liquidity", label: "Liquidity", icon: Droplets },
    { id: "lending", label: "Lending", icon: Landmark },
    { id: "borrowing", label: "Borrowing", icon: TrendingUp },
    { id: "staking", label: "Staking", icon: Layers },
    { id: "portfolio", label: "Portfolio", icon: PieChart },
  ];

  return (
    <div className="space-y-6">
      {/* Sub-nav + live protocol pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
                  setLocalError(null);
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

        <div className="flex items-center gap-2">
          <Badge variant="success">
            <ShieldCheck className="h-3.5 w-3.5" />
            QWAP Verified · {factoryPairCount ?? "—"} Pairs
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void refetchNative();
              void fetchTokenBalances();
              void fetchPools();
            }}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", (balancesLoading || poolsLoading) && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Live Transaction Feedback Banner */}
      {txHash && (
        <div className="rounded-[18px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#003579]">
            {isConfirming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isConfirmed ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : null}
            <span className="font-semibold">
              {txActionLabel ?? "Transaction"}:{" "}
              {isConfirming
                ? "Confirming on QMS Testnet…"
                : isConfirmed
                  ? `Confirmed in Block #${receipt?.blockNumber?.toString() ?? ""}!`
                  : "Submitted to wallet"}
            </span>
          </div>
          <a
            href={getExplorerTxUrl(txHash)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#003579] hover:underline"
          >
            View Receipt <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}

      {/* SWAP TAB — LIVE ON-CHAIN QWAP AMM + % BUTTONS + PRICE IMPACT */}
      {tab === "swap" && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,480px)_1fr] items-start">
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="inline-flex rounded-[12px] border border-[#DDE1E9] bg-[#F2F4F7] p-1">
                <span className="rounded-[9px] bg-[#003579] px-3.5 py-1 text-xs font-semibold text-white">
                  Swap
                </span>
                <span className="px-3 py-1 text-xs font-semibold text-[#171C26]/60">
                  Live AMM
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowSlippage((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#DDE1E9] bg-[#F2F4F7] px-3 py-1.5 text-xs font-semibold text-[#171C26]/70 hover:bg-[#E7EBF1] cursor-pointer"
              >
                <span>{slippage}%</span>
                <Settings2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {showSlippage && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-[14px] border border-[#DDE1E9] bg-[#F7F8FA] p-3 text-xs">
                <span className="font-semibold text-[#545963]">Max Slippage</span>
                <div className="flex gap-1.5">
                  {["0.1", "0.5", "1.0", "2.0"].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSlippage(val)}
                      className={cn(
                        "rounded-[8px] px-2.5 py-1 font-semibold cursor-pointer",
                        slippage === val
                          ? "bg-[#003579] text-white"
                          : "bg-white border border-[#DDE1E9] text-[#545963]"
                      )}
                    >
                      {val}%
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Pay Well with 25% / 50% / 75% / MAX buttons */}
            <div className="rounded-[16px] border border-[#E0E4EB] bg-[#F2F4F7] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#545963]">
                <span className="font-semibold">Pay</span>
                <span>
                  Balance:{" "}
                  <strong className="font-mono text-[#171C26]">
                    {tokenInBalanceRaw !== undefined
                      ? formatTokenAmount(tokenInBalanceRaw, tokenIn.decimals, 4)
                      : "—"}
                  </strong>{" "}
                  {tokenIn.symbol}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full bg-transparent font-mono text-2xl sm:text-3xl font-bold text-[#171C26] placeholder:text-[#171C26]/40 focus:outline-none"
                />
                <div className="relative flex shrink-0 items-center gap-1.5 rounded-full border border-[#D4D9E2] bg-white px-2.5 py-1.5 shadow-2xs">
                  <TokenBadge token={tokenIn} />
                  <select
                    value={tokenInSymbol}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (next === tokenOutSymbol) setTokenOutSymbol(tokenInSymbol);
                      setTokenInSymbol(next);
                    }}
                    aria-label="Pay token"
                    className="bg-transparent text-sm font-bold text-[#171C26] pr-1 focus:outline-none cursor-pointer"
                  >
                    {QMS_TOKENS.map((t) => (
                      <option key={t.symbol} value={t.symbol}>
                        {t.symbol}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {isConnected && (
                <div className="mt-2.5 flex items-center justify-end">
                  <PercentButtons
                    disabled={!tokenInBalanceRaw || tokenInBalanceRaw === 0n}
                    onSelect={handleSelectPayPct}
                  />
                </div>
              )}
            </div>

            {/* Flip Button */}
            <div className="relative z-10 -my-3 flex justify-center">
              <button
                type="button"
                onClick={handleFlipTokens}
                aria-label="Reverse swap pair"
                className="flex h-9 w-9 items-center justify-center rounded-[11px] border-[3px] border-white bg-white text-[#003579] ring-1 ring-[#DADFE7] transition hover:bg-[#F2F4F7] cursor-pointer"
              >
                <ArrowDownUp className="h-4 w-4" />
              </button>
            </div>

            {/* Receive Well */}
            <div className="rounded-[16px] border border-[#E3E7ED] bg-[#F7F8FA] p-4">
              <div className="flex items-center justify-between text-xs text-[#545963]">
                <span className="font-semibold">Receive (est.)</span>
                <span>
                  Balance:{" "}
                  <strong className="font-mono text-[#171C26]">
                    {tokenOutBalanceRaw !== undefined
                      ? formatTokenAmount(tokenOutBalanceRaw, tokenOut.decimals, 4)
                      : "—"}
                  </strong>{" "}
                  {tokenOut.symbol}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <div className="w-full font-mono text-2xl sm:text-3xl font-bold text-[#171C26]">
                  {quoteLoading ? (
                    <span className="text-base text-[#545963] inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" /> Quoting…
                    </span>
                  ) : quoteOutRaw !== null ? (
                    formatTokenAmount(quoteOutRaw, tokenOut.decimals, 6)
                  ) : (
                    <span className="text-[#171C26]/30">0.00</span>
                  )}
                </div>
                <div className="relative flex shrink-0 items-center gap-1.5 rounded-full border border-[#D4D9E2] bg-white px-2.5 py-1.5 shadow-2xs">
                  <TokenBadge token={tokenOut} />
                  <select
                    value={tokenOutSymbol}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (next === tokenInSymbol) setTokenInSymbol(tokenOutSymbol);
                      setTokenOutSymbol(next);
                    }}
                    aria-label="Receive token"
                    className="bg-transparent text-sm font-bold text-[#171C26] pr-1 focus:outline-none cursor-pointer"
                  >
                    {QMS_TOKENS.map((t) => (
                      <option key={t.symbol} value={t.symbol}>
                        {t.symbol}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Live Route, Rate & Price Impact % */}
            {quoteOutRaw !== null && minOutRaw !== null && (
              <div className="mt-3.5 rounded-[14px] border border-[#DDE1E9] bg-[#F2F4F7] p-3 text-xs space-y-1.5 text-[#545963]">
                {swapRateLabel && (
                  <div className="flex justify-between">
                    <span>Rate</span>
                    <span className="font-mono font-semibold text-[#171C26]">{swapRateLabel}</span>
                  </div>
                )}
                {priceImpactPct !== null && (
                  <div className="flex justify-between">
                    <span>Price Impact</span>
                    <span
                      className={cn(
                        "font-mono font-bold",
                        priceImpactPct < 1
                          ? "text-emerald-700"
                          : priceImpactPct < 5
                            ? "text-amber-700"
                            : "text-rose-700"
                      )}
                    >
                      {priceImpactPct < 0.01 ? "< 0.01%" : `${priceImpactPct.toFixed(2)}%`}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>{isWrapOrUnwrap ? "Conversion" : `Min. received (${slippage}% slippage)`}</span>
                  <span className="font-mono font-semibold text-[#171C26]">
                    {isWrapOrUnwrap
                      ? `1 ${tokenIn.symbol} = 1 ${tokenOut.symbol} (0% fee)`
                      : `${formatTokenAmount(minOutRaw, tokenOut.decimals, 6)} ${tokenOut.symbol}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Route</span>
                  <span className="font-semibold text-[#003579]">
                    {isWrapOrUnwrap
                      ? `${tokenIn.symbol} ↔ ${tokenOut.symbol} (WQMS Contract)`
                      : swapPath.length === 3
                        ? `${tokenIn.symbol} → WQMS → ${tokenOut.symbol}`
                        : `${tokenIn.symbol} → ${tokenOut.symbol}`}
                  </span>
                </div>
              </div>
            )}

            {(quoteError || localError || writeError) && (
              <div className="mt-3.5 rounded-[12px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {localError || quoteError || safeErrorMessage(writeError)}
              </div>
            )}

            <div className="mt-4">
              {!isConnected || wrongNetwork ? (
                <div className="flex justify-center">
                  <ConnectWalletButton />
                </div>
              ) : (
                <Button
                  size="lg"
                  className="w-full"
                  disabled={
                    isWriting ||
                    isConfirming ||
                    !amountInWei ||
                    insufficientBalance ||
                    (!needsApproval && quoteOutRaw === null)
                  }
                  onClick={handleSwapOrApprove}
                >
                  {isWriting || isConfirming ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {isConfirming ? "Confirming on-chain…" : "Approve in Wallet…"}
                    </>
                  ) : insufficientBalance ? (
                    `Insufficient ${tokenIn.symbol} Balance`
                  ) : !amountInWei ? (
                    "Enter an Amount"
                  ) : needsApproval ? (
                    `Approve ${tokenIn.symbol} for QWAP`
                  ) : isWrapOrUnwrap ? (
                    `${tokenIn.symbol === "QMS" ? "Wrap" : "Unwrap"} ${tokenIn.symbol} → ${tokenOut.symbol} (1:1)`
                  ) : (
                    `Swap ${tokenIn.symbol} for ${tokenOut.symbol}`
                  )}
                </Button>
              )}
            </div>
          </Card>

          {/* Right Column */}
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Verified QWAP Contracts</CardTitle>
                  <Badge variant="success">Live · Chain {QMS_NETWORK_CONFIG.chainId}</Badge>
                </div>
                <CardDescription>
                  Verified on-chain bytecode with {factoryPairCount ?? 192} deployed AMM pairs.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {[
                  { label: "QWAP Router", addr: QMS_DEFI_CONTRACTS.router },
                  { label: "QWAP Factory", addr: QMS_DEFI_CONTRACTS.factory },
                  { label: "WQMS (Wrapped QMS)", addr: QMS_DEFI_CONTRACTS.wqms },
                  { label: "USDC (6 dec)", addr: QMS_DEFI_CONTRACTS.usdc },
                  { label: "USDT (6 dec)", addr: QMS_DEFI_CONTRACTS.usdt },
                ].map((c) => (
                  <div
                    key={c.label}
                    className="flex items-center justify-between gap-2 rounded-[12px] border border-[#E0E4EB] bg-[#F7F8FA] px-3 py-2"
                  >
                    <span className="font-semibold text-[#545963]">{c.label}</span>
                    <a
                      href={getExplorerAddressUrl(c.addr)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[#003579] hover:underline"
                    >
                      {shortenAddress(c.addr, 6)} <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Live Contract Verifier</CardTitle>
                  <Badge variant="default">RPC Direct</Badge>
                </div>
                <CardDescription>
                  Verify any QMS Testnet contract via <code>eth_getCode</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <form onSubmit={handleProbeContract} className="flex gap-2">
                  <Input
                    placeholder="0x contract address on QMS Testnet"
                    value={probeAddr}
                    onChange={(e) => setProbeAddr(e.target.value)}
                    className="font-mono text-xs"
                  />
                  <Button type="submit" disabled={probing}>
                    {probing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    Verify
                  </Button>
                </form>
                {probeError && (
                  <p className="rounded-[12px] bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                    {probeError}
                  </p>
                )}
                {probeResult && (
                  <div className="rounded-[14px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#171C26]">Bytecode Status</span>
                      {probeResult.hasBytecode ? (
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3" /> Deployed ({probeResult.byteLength} bytes)
                        </Badge>
                      ) : (
                        <Badge variant="danger">No Contract Code (0x)</Badge>
                      )}
                    </div>
                    {probeResult.factory && (
                      <p className="font-mono text-[#545963] break-all">factory(): {probeResult.factory}</p>
                    )}
                    {probeResult.wqms && (
                      <p className="font-mono text-[#545963] break-all">WQMS(): {probeResult.wqms}</p>
                    )}
                    {probeResult.weth && (
                      <p className="font-mono text-[#545963] break-all">WETH(): {probeResult.weth}</p>
                    )}
                    {probeResult.symbol && (
                      <p className="text-[#171C26]">
                        ERC-20: <strong>{probeResult.symbol}</strong> ({probeResult.decimals ?? "?"} decimals)
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* LIQUIDITY TAB — FULL ADD + REMOVE WITH LIVE LP PREVIEW & % BUTTONS */}
      {tab === "liquidity" && (
        <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr] items-start">
          <Card className="p-5 sm:p-6">
            {/* Add | Remove toggle */}
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="inline-flex rounded-[12px] border border-[#DDE1E9] bg-[#F2F4F7] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setLiqMode("add");
                    setLocalError(null);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                    liqMode === "add"
                      ? "bg-[#003579] text-white shadow-xs"
                      : "text-[#171C26]/65 hover:text-[#171C26]"
                  )}
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLiqMode("remove");
                    setLocalError(null);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                    liqMode === "remove"
                      ? "bg-[#003579] text-white shadow-xs"
                      : "text-[#171C26]/65 hover:text-[#171C26]"
                  )}
                >
                  <Minus className="h-3.5 w-3.5" /> Remove
                </button>
              </div>

              <select
                value={liqTokenSymbol}
                onChange={(e) => {
                  setLiqTokenSymbol(e.target.value);
                  setLiqQmsAmount("");
                  setLiqTokenAmount("");
                  setRemoveLpAmount("");
                  setLocalError(null);
                }}
                aria-label="Select liquidity pair"
                className="rounded-[10px] border border-[#D4D9E2] bg-white px-3 py-1.5 text-xs font-bold text-[#003579] cursor-pointer"
              >
                {QMS_TOKENS.filter((t) => t.address !== "native" && !t.isWrappedNative).map((t) => (
                  <option key={t.symbol} value={t.symbol}>
                    QMS / {t.symbol}
                  </option>
                ))}
              </select>
            </div>

            {/* ADD LIQUIDITY FORM */}
            {liqMode === "add" && (
              <div className="space-y-3.5">
                {/* QMS Input */}
                <div className="rounded-[16px] border border-[#E0E4EB] bg-[#F2F4F7] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#545963]">
                    <span className="font-semibold">QMS Deposit</span>
                    <span>
                      Balance:{" "}
                      <strong className="font-mono text-[#171C26]">
                        {nativeBalance ? formatTokenAmount(nativeBalance.value, 18, 4) : "—"}
                      </strong>{" "}
                      QMS
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={liqQmsAmount}
                      onChange={(e) => handleLiqQmsChange(e.target.value)}
                      className="w-full bg-transparent font-mono text-2xl font-bold text-[#171C26] placeholder:text-[#171C26]/35 focus:outline-none"
                    />
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#D4D9E2] bg-white px-3 py-1 text-xs font-bold text-[#171C26]">
                      <TokenBadge token={QMS_TOKENS[0]!} /> QMS
                    </span>
                  </div>
                  {isConnected && (
                    <div className="flex justify-end">
                      <PercentButtons
                        disabled={!nativeBalance?.value}
                        onSelect={(pct) => {
                          const v = applyPercentAmount(
                            nativeBalance?.value,
                            18,
                            pct,
                            5000000000000000n
                          );
                          if (v) handleLiqQmsChange(v);
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Token Input (auto-matched two-way!) */}
                <div className="rounded-[16px] border border-[#E3E7ED] bg-[#F7F8FA] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#545963]">
                    <span className="font-semibold">{liqToken.symbol} Deposit</span>
                    <span>
                      Balance:{" "}
                      <strong className="font-mono text-[#171C26]">
                        {liqTokenBalanceRaw !== undefined
                          ? formatTokenAmount(liqTokenBalanceRaw, liqToken.decimals, 4)
                          : "—"}
                      </strong>{" "}
                      {liqToken.symbol}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={liqTokenAmount}
                      onChange={(e) => handleLiqTokenChange(e.target.value)}
                      className="w-full bg-transparent font-mono text-2xl font-bold text-[#171C26] placeholder:text-[#171C26]/35 focus:outline-none"
                    />
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#D4D9E2] bg-white px-3 py-1 text-xs font-bold text-[#171C26]">
                      <TokenBadge token={liqToken} /> {liqToken.symbol}
                    </span>
                  </div>
                  {isConnected && (
                    <div className="flex justify-end">
                      <PercentButtons
                        disabled={!liqTokenBalanceRaw || liqTokenBalanceRaw === 0n}
                        onSelect={(pct) => {
                          const v = applyPercentAmount(liqTokenBalanceRaw, liqToken.decimals, pct);
                          if (v) handleLiqTokenChange(v);
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Live Add Liquidity Preview & Approval Status */}
                <div className="rounded-[14px] border border-[#DDE1E9] bg-[#F2F4F7] p-3.5 text-xs space-y-1.5 text-[#545963]">
                  <div className="flex items-center justify-between">
                    <span>{liqToken.symbol} Allowance</span>
                    {liqAllowance > 0n ? (
                      <Badge variant="success">
                        <CheckCircle2 className="h-3 w-3" /> Approved (
                        {formatTokenAmount(liqAllowance, liqToken.decimals, 4)} {liqToken.symbol})
                      </Badge>
                    ) : (
                      <Badge variant="muted">Approval needed</Badge>
                    )}
                  </div>
                  {estLpMinted !== null && (
                    <>
                      <div className="flex justify-between">
                        <span>Est. LP Received</span>
                        <span className="font-mono font-bold text-[#003579]">
                          {formatTokenAmount(estLpMinted, 18, 6)} QWAP-LP
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Est. Pool Share</span>
                        <span className="font-mono font-semibold text-[#171C26]">
                          {estPoolSharePct !== null && estPoolSharePct < 0.0001
                            ? "< 0.0001%"
                            : `${(estPoolSharePct ?? 0).toFixed(4)}%`}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {(localError || writeError) && (
                  <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {localError || safeErrorMessage(writeError)}
                  </p>
                )}

                {!isConnected || wrongNetwork ? (
                  <div className="flex justify-center">
                    <ConnectWalletButton />
                  </div>
                ) : (
                  <Button
                    size="lg"
                    className="w-full"
                    disabled={
                      isWriting ||
                      isConfirming ||
                      !liqQmsWei ||
                      !liqTokWei ||
                      liqInsufficientQms ||
                      liqInsufficientTok
                    }
                    onClick={handleAddLiquidity}
                  >
                    {isWriting || isConfirming ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {isConfirming ? "Confirming on-chain…" : "Approve in Wallet…"}
                      </>
                    ) : liqInsufficientQms ? (
                      "Insufficient QMS Balance"
                    ) : liqInsufficientTok ? (
                      `Insufficient ${liqToken.symbol} Balance`
                    ) : !liqQmsWei || !liqTokWei ? (
                      "Enter Liquidity Amount"
                    ) : liqNeedsApprove ? (
                      `Step 1: Approve ${liqToken.symbol}`
                    ) : liqApprovedReady ? (
                      `Supply QMS / ${liqToken.symbol}`
                    ) : (
                      `Supply QMS / ${liqToken.symbol}`
                    )}
                  </Button>
                )}
              </div>
            )}

            {/* REMOVE LIQUIDITY FORM — LIVE ON-CHAIN removeLiquidityETH */}
            {liqMode === "remove" && (
              <div className="space-y-3.5">
                <div className="rounded-[16px] border border-[#E0E4EB] bg-[#F2F4F7] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#545963]">
                    <span className="font-semibold">QWAP-LP to Burn</span>
                    <span>
                      Your LP:{" "}
                      <strong className="font-mono text-[#003579]">
                        {activeLiqPool
                          ? formatTokenAmount(activeLiqPool.userLpBalance, 18, 6)
                          : "—"}
                      </strong>
                    </span>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={removeLpAmount}
                    onChange={(e) => setRemoveLpAmount(e.target.value)}
                    className="w-full bg-transparent font-mono text-2xl font-bold text-[#171C26] placeholder:text-[#171C26]/35 focus:outline-none"
                  />
                  {isConnected && (
                    <div className="flex justify-end">
                      <PercentButtons
                        disabled={!activeLiqPool || activeLiqPool.userLpBalance === 0n}
                        onSelect={(pct) => {
                          const v = applyPercentAmount(activeLiqPool?.userLpBalance, 18, pct);
                          if (v) setRemoveLpAmount(v);
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Live Estimated Tokens Returned */}
                <div className="rounded-[14px] border border-[#DDE1E9] bg-[#F7F8FA] p-4 space-y-2 text-xs">
                  <p className="font-bold text-[#171C26]">Estimated Returned</p>
                  <div className="flex justify-between">
                    <span className="text-[#545963]">QMS Returned</span>
                    <span className="font-mono font-bold text-[#003579]">
                      {removeOutQms !== null ? `${formatTokenAmount(removeOutQms, 18, 6)} QMS` : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#545963]">{liqToken.symbol} Returned</span>
                    <span className="font-mono font-bold text-[#003579]">
                      {removeOutTok !== null
                        ? `${formatTokenAmount(removeOutTok, liqToken.decimals, 6)} ${liqToken.symbol}`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-[#E0E4EB]">
                    <span className="text-[#545963]">LP Allowance</span>
                    <span className="font-mono font-semibold text-[#171C26]">
                      {formatTokenAmount(removeLpAllowance, 18, 6)} QWAP-LP
                    </span>
                  </div>
                </div>

                {(localError || writeError) && (
                  <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {localError || safeErrorMessage(writeError)}
                  </p>
                )}

                {!isConnected || wrongNetwork ? (
                  <div className="flex justify-center">
                    <ConnectWalletButton />
                  </div>
                ) : (
                  <Button
                    size="lg"
                    className="w-full"
                    disabled={
                      isWriting ||
                      isConfirming ||
                      !removeLpWei ||
                      removeInsufficientLp ||
                      !activeLiqPool ||
                      activeLiqPool.userLpBalance === 0n
                    }
                    onClick={handleRemoveLiquidity}
                  >
                    {isWriting || isConfirming ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {isConfirming ? "Confirming on-chain…" : "Approve in Wallet…"}
                      </>
                    ) : !activeLiqPool || activeLiqPool.userLpBalance === 0n ? (
                      `No QMS / ${liqToken.symbol} LP to Remove`
                    ) : removeInsufficientLp ? (
                      "Exceeds Your LP Balance"
                    ) : !removeLpWei ? (
                      "Enter LP Amount"
                    ) : removeNeedsApprove ? (
                      "Step 1: Approve QWAP-LP"
                    ) : (
                      `Remove QMS / ${liqToken.symbol} Liquidity`
                    )}
                  </Button>
                )}
              </div>
            )}
          </Card>

          {/* Right Column: Live Pools + User Position Underlying Value + Quick Add/Remove */}
          <Card>
            <CardHeader>
              <CardTitle>Live QWAP Liquidity Pools</CardTitle>
              <CardDescription>
                Real on-chain reserves & your live LP positions ({factoryPairCount ?? 192} total
                pairs).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {poolsLoading && pools.length === 0 ? (
                <p className="text-sm text-[#545963]">Loading live pool reserves…</p>
              ) : (
                pools.map((p) => {
                  const sharePct =
                    p.totalSupply > 0n && p.userLpBalance > 0n
                      ? Number((p.userLpBalance * 1000000n) / p.totalSupply) / 10000
                      : 0;
                  const userQms =
                    p.totalSupply > 0n ? (p.userLpBalance * p.reserveA) / p.totalSupply : 0n;
                  const userTok =
                    p.totalSupply > 0n ? (p.userLpBalance * p.reserveB) / p.totalSupply : 0n;

                  return (
                    <div
                      key={p.id}
                      className={cn(
                        "rounded-[16px] border p-4 space-y-2.5 transition",
                        p.userLpBalance > 0n
                          ? "border-[#C7DAFA] bg-[#EEF4FC]/70"
                          : "border-[#DDE1E9] bg-[#F7F8FA]"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="flex -space-x-1.5">
                            <TokenBadge token={p.tokenA} />
                            <TokenBadge token={p.tokenB} />
                          </div>
                          <span className="font-bold text-[#171C26]">
                            {p.tokenA.symbol} / {p.tokenB.symbol}
                          </span>
                          {p.userLpBalance > 0n && (
                            <Badge variant="success">Active Position</Badge>
                          )}
                        </div>
                        <a
                          href={getExplorerAddressUrl(p.pairAddress)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-[11px] text-[#003579] hover:underline"
                        >
                          {shortenAddress(p.pairAddress, 5)} ↗
                        </a>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-[10px] bg-white border border-[#E0E4EB] px-3 py-2">
                          <p className="text-[#545963]">Reserve {p.tokenA.symbol}</p>
                          <p className="font-mono font-bold text-[#171C26]">
                            {formatTokenAmount(p.reserveA, p.tokenA.decimals, 2)}
                          </p>
                        </div>
                        <div className="rounded-[10px] bg-white border border-[#E0E4EB] px-3 py-2">
                          <p className="text-[#545963]">Reserve {p.tokenB.symbol}</p>
                          <p className="font-mono font-bold text-[#171C26]">
                            {formatTokenAmount(p.reserveB, p.tokenB.decimals, 2)}
                          </p>
                        </div>
                      </div>

                      {isConnected && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                          <div className="text-[#545963]">
                            LP:{" "}
                            <strong className="font-mono text-[#003579]">
                              {formatTokenAmount(p.userLpBalance, 18, 6)}
                            </strong>
                            {p.userLpBalance > 0n && (
                              <span className="ml-2 text-[#171C26]">
                                ({sharePct < 0.0001 ? "<0.0001" : sharePct.toFixed(4)}% ·{" "}
                                {formatTokenAmount(userQms, 18, 4)} QMS +{" "}
                                {formatTokenAmount(userTok, p.tokenB.decimals, 4)} {p.tokenB.symbol})
                              </span>
                            )}
                          </div>
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setLiqTokenSymbol(p.tokenB.symbol);
                                setLiqMode("add");
                              }}
                            >
                              Add
                            </Button>
                            {p.userLpBalance > 0n && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setLiqTokenSymbol(p.tokenB.symbol);
                                  setLiqMode("remove");
                                }}
                              >
                                Remove
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* PORTFOLIO TAB — ALL LIVE TOKEN & LP BALANCES */}
      {tab === "portfolio" && (
        <Card>
          <CardHeader>
            <CardTitle>On-Chain Portfolio</CardTitle>
            <CardDescription>
              Live native, ERC-20, and QWAP-LP balances on QMS Testnet (Chain ID{" "}
              {QMS_NETWORK_CONFIG.chainId}).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {!isConnected ? (
              <div className="py-6 text-center space-y-4">
                <p className="text-sm text-[#545963]">
                  Connect your wallet to inspect live portfolio balances.
                </p>
                <ConnectWalletButton />
              </div>
            ) : (
              <>
                {QMS_TOKENS.map((t) => {
                  const raw = t.address === "native" ? nativeBalance?.value : erc20Balances[t.symbol];
                  return (
                    <div
                      key={t.symbol}
                      className="flex items-center justify-between rounded-[16px] border border-[#DDE1E9] bg-[#F7F8FA] px-4 py-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <TokenBadge token={t} size="md" />
                        <div>
                          <p className="text-sm font-bold text-[#171C26]">{t.symbol}</p>
                          <p className="text-xs text-[#545963]">{t.name}</p>
                        </div>
                      </div>
                      <p className="font-mono text-base font-bold text-[#003579]">
                        {raw !== undefined ? formatTokenAmount(raw, t.decimals, 6) : "—"}
                      </p>
                    </div>
                  );
                })}
                {pools.some((p) => p.userLpBalance > 0n) && (
                  <div className="pt-3 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#545963]">
                      LP Positions
                    </p>
                    {pools
                      .filter((p) => p.userLpBalance > 0n)
                      .map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-3 text-sm"
                        >
                          <span className="font-bold text-[#003579]">
                            {p.tokenA.symbol}/{p.tokenB.symbol} QWAP-LP
                          </span>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold text-[#003579]">
                              {formatTokenAmount(p.userLpBalance, 18, 6)}
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setLiqTokenSymbol(p.tokenB.symbol);
                                setLiqMode("remove");
                                setTab("liquidity");
                              }}
                            >
                              Manage
                            </Button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* LENDING / BORROWING / STAKING — Real Solidity Protocol Integration */}
      {(tab === "lending" || tab === "borrowing" || tab === "staking") && (
        <ProtocolModules mode={tab} />
      )}
    </div>
  );
}
