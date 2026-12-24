"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  useAccount,
  useBalance,
  useChainId,
  useConnect,
  useDisconnect,
  useSwitchChain,
} from "wagmi";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  LogOut,
  RefreshCw,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { QMS_NETWORK_CONFIG, getExplorerAddressUrl, isQmsChain } from "@/lib/qms/chain";
import { WalletEcosystemStrip } from "./wallet-ecosystem-strip";
import { formatTokenAmount, safeErrorMessage, shortenAddress } from "@/lib/utils";

export function ConnectWalletButton({ compact = false }: { compact?: boolean }) {
  const { address, isConnected, connector } = useAccount();
  const chainId = useChainId();
  const { connect, connectors, isPending: isConnecting, error: connectError } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();
  const { data: balance, isFetching } = useBalance({
    address,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: {
      enabled: Boolean(address),
      refetchInterval: 12_000,
    },
  });

  const [mounted, setMounted] = useState(false);
  const [walletDetected, setWalletDetected] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [wcInfoOpen, setWcInfoOpen] = useState(false);

  const wcProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim();

  useEffect(() => {
    setMounted(true);
    const hasInjected = Boolean(
      (window as unknown as { ethereum?: unknown }).ethereum
    );
    setWalletDetected(hasInjected);
  }, []);

  // Lock background scroll & close on Escape while modal open
  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const wrongNetwork = isConnected && !isQmsChain(chainId);

  const handleCopy = async () => {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleConnectBrowserWallet = () => {
    setLocalError(null);
    setWcInfoOpen(false);
    const target = connectors.find((c) => c.id === "injected") ?? connectors[0];
    if (!target || !walletDetected) {
      setLocalError(
        "No browser wallet detected in this window. Install MetaMask, Rabby, or OKX Wallet and refresh."
      );
      return;
    }
    connect(
      { connector: target, chainId: QMS_NETWORK_CONFIG.chainId },
      {
        onSuccess: () => setModalOpen(false),
        onError: (err) => setLocalError(safeErrorMessage(err)),
      }
    );
  };

  const handleWalletConnect = () => {
    setLocalError(null);
    const wcConnector = connectors.find(
      (c) => c.id.toLowerCase().includes("walletconnect")
    );
    if (wcConnector && wcProjectId) {
      connect(
        { connector: wcConnector, chainId: QMS_NETWORK_CONFIG.chainId },
        {
          onSuccess: () => setModalOpen(false),
          onError: (err) => setLocalError(safeErrorMessage(err)),
        }
      );
      return;
    }
    setWcInfoOpen(true);
  };

  const handleSwitchToQms = () => {
    setLocalError(null);
    switchChain(
      { chainId: QMS_NETWORK_CONFIG.chainId },
      {
        onError: async () => {
          const ethereum = (
            window as unknown as {
              ethereum?: {
                request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
              };
            }
          ).ethereum;
          if (!ethereum) {
            setLocalError("Could not switch network automatically. Add QMS Testnet manually.");
            return;
          }
          try {
            await ethereum.request({
              method: "wallet_addEthereumChain",
              params: [
                {
                  chainId: QMS_NETWORK_CONFIG.chainIdHex,
                  chainName: QMS_NETWORK_CONFIG.name,
                  nativeCurrency: {
                    name: QMS_NETWORK_CONFIG.symbol,
                    symbol: QMS_NETWORK_CONFIG.symbol,
                    decimals: QMS_NETWORK_CONFIG.decimals,
                  },
                  rpcUrls: [QMS_NETWORK_CONFIG.rpcHttp],
                  blockExplorerUrls: [QMS_NETWORK_CONFIG.explorerUrl],
                },
              ],
            });
          } catch (addErr) {
            setLocalError(safeErrorMessage(addErr));
          }
        },
      }
    );
  };

  if (isConnected && address) {
    return (
      <div className="relative">
        {wrongNetwork ? (
          <Button
            variant="danger"
            size={compact ? "sm" : "default"}
            onClick={handleSwitchToQms}
            disabled={isSwitching}
            className="rounded-full"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {isSwitching ? "Switching…" : "Switch to QMS"}
          </Button>
        ) : (
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-full border border-[#D4E2F7] bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 shadow-[0_2px_10px_-4px_rgba(15,45,107,0.14)] transition hover:border-[#8FAEE0] hover:bg-[#F7FAFF] cursor-pointer"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-tr from-violet-600 to-cyan-400 ring-2 ring-cyan-100" />
            {!compact && balance && (
              <span className="hidden sm:inline font-mono text-xs text-slate-600">
                {formatTokenAmount(balance.value, balance.decimals, 3)} {balance.symbol}
              </span>
            )}
            <span className="font-mono text-xs sm:text-[13px] text-[#0F2D6B]">
              {shortenAddress(address, 4)}
            </span>
            {isFetching ? (
              <RefreshCw className="h-3 w-3 animate-spin text-slate-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>
        )}

        {menuOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute right-0 top-12 z-50 w-72 rounded-2xl border border-[#DCE6F5] bg-white p-4 shadow-[0_18px_48px_-14px_rgba(15,45,107,0.22)]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Connected via {connector?.name ?? "Wallet"}
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
                    {shortenAddress(address, 6)}
                  </p>
                </div>
                <span className="rounded-full bg-[#EEF4FF] border border-[#D4E2F7] px-2 py-0.5 text-[10px] font-semibold text-[#0F2D6B]">
                  Chain {chainId}
                </span>
              </div>

              <div className="my-3 rounded-xl bg-[#F4F8FD] border border-[#E2EBF6] px-3 py-2.5">
                <p className="text-[11px] text-slate-500">Live QMS Balance</p>
                <p className="mt-0.5 font-mono text-base font-bold text-[#0F2D6B]">
                  {balance
                    ? `${formatTokenAmount(balance.value, balance.decimals, 6)} ${balance.symbol}`
                    : "Loading…"}
                </p>
              </div>

              <div className="grid gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-[#EEF4FF] hover:text-[#0F2D6B] cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-cyan-600" />
                  ) : (
                    <Copy className="h-4 w-4 text-slate-400" />
                  )}
                  {copied ? "Address copied" : "Copy address"}
                </button>
                <a
                  href={getExplorerAddressUrl(address)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-[#EEF4FF] hover:text-[#0F2D6B]"
                >
                  <ExternalLink className="h-4 w-4 text-slate-400" />
                  View on QMS Scan
                </a>
                <button
                  type="button"
                  onClick={() => {
                    disconnect();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  Disconnect wallet
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  const modalNode =
    mounted && modalOpen
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#060A18]/55 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Connect a wallet"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
          >
            <div className="w-full max-w-[440px] rounded-[28px] border border-[#E2EBF6] bg-white p-6 sm:p-7 shadow-[0_28px_80px_-20px_rgba(6,10,24,0.48)]">
              {/* Header */}
              <div className="flex items-start justify-between gap-4">
                <h2 className="text-[22px] font-extrabold tracking-tight text-[#0B1B3F]">
                  Connect a wallet
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F8FD] border border-[#E2EBF6] text-slate-500 transition hover:bg-[#E7F0FD] hover:text-[#0F2D6B] cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-2.5 text-[14px] leading-relaxed text-slate-600">
                Pick how you want to connect. You&apos;ll approve it in your wallet. Active network:{" "}
                <span className="inline-flex items-center gap-1.5 align-middle font-semibold text-[#171C26]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/tokens/qms.png"
                    alt="QMS"
                    className="h-4 w-4 rounded-[5px] object-cover"
                  />
                  <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                  {QMS_NETWORK_CONFIG.name}
                </span>{" "}
                (Chain ID {QMS_NETWORK_CONFIG.chainId}).
              </p>

              {/* Wallet Option Cards */}
              <div className="mt-5 space-y-3">
                {/* 1. Browser Wallet */}
                <button
                  type="button"
                  onClick={handleConnectBrowserWallet}
                  disabled={isConnecting}
                  className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-[#DCE6F5] bg-white p-4 text-left transition-all hover:border-[#6366F1]/50 hover:bg-[#F7FAFF] hover:shadow-[0_6px_22px_-10px_rgba(15,45,107,0.18)] disabled:opacity-60 cursor-pointer"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#F2F4F7] border border-[#DDE1E9]">
                      <Wallet className="h-6 w-6 text-[#003579]" strokeWidth={2} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold text-[#0B1B3F]">
                        Browser wallet
                      </p>
                      <span
                        className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          walletDetected
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {walletDetected ? "Detected" : "Not detected"}
                      </span>
                      <p className="mt-1 text-xs leading-snug text-slate-500">
                        Use the wallet installed in this browser
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0F2D6B]" />
                </button>

                {/* 2. WalletConnect */}
                <button
                  type="button"
                  onClick={handleWalletConnect}
                  disabled={isConnecting}
                  className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-[#DCE6F5] bg-white p-4 text-left transition-all hover:border-[#06B6D4]/60 hover:bg-[#F7FAFF] hover:shadow-[0_6px_22px_-10px_rgba(15,45,107,0.18)] disabled:opacity-60 cursor-pointer"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-[#3B99FC] shadow-[0_4px_14px_-4px_rgba(59,153,252,0.5)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/wallets/walletconnect.png"
                        alt="WalletConnect"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-[15px] font-bold text-[#0B1B3F]">
                          WalletConnect
                        </p>
                        {!wcProjectId && (
                          <span className="rounded-full bg-[#EEF4FF] border border-[#D4E2F7] px-2 py-0.5 text-[10px] font-semibold text-[#0F2D6B]">
                            Setup needed
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-snug text-slate-500">
                        Scan a QR code with MetaMask Mobile, Trust, Rainbow or any phone wallet
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0F2D6B]" />
                </button>
              </div>

              {/* WalletConnect setup notice if clicked without project ID */}
              {wcInfoOpen && !wcProjectId && (
                <div className="mt-3.5 rounded-2xl border border-[#D4E2F7] bg-[#F4F8FD] p-3.5 text-xs text-slate-600 leading-relaxed">
                  <p className="font-semibold text-[#0F2D6B]">
                    WalletConnect Cloud Project ID required
                  </p>
                  <p className="mt-1">
                    Add <code>NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID</code> to{" "}
                    <code>.env.local</code> to enable live QR pairing for mobile wallets. On mobile
                    right now, you can open NEXORA directly inside MetaMask or Trust Wallet&apos;s
                    in-app browser and tap <strong>Browser wallet</strong>.
                  </p>
                </div>
              )}

              {(localError || connectError) && (
                <div className="mt-3.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {localError || safeErrorMessage(connectError)}
                </div>
              )}

              {/* Ecosystem Strip */}
              <div className="mt-6 pt-5 border-t border-slate-100">
                <WalletEcosystemStrip />
                <p className="mt-3.5 text-center text-xs leading-relaxed text-slate-500">
                  New to wallets? Install{" "}
                  <a
                    href="https://metamask.io/download/"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[#0F2D6B] hover:text-indigo-600 underline decoration-[#D4E2F7] underline-offset-2"
                  >
                    MetaMask
                  </a>
                  , then come back and pick the first option.
                </p>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <Button
        size={compact ? "sm" : "default"}
        className="rounded-full px-4 sm:px-5"
        onClick={() => {
          setLocalError(null);
          setWcInfoOpen(false);
          setModalOpen(true);
        }}
        disabled={isConnecting}
      >
        <Wallet className="h-4 w-4" />
        <span>{isConnecting ? "Connecting…" : "Connect Wallet"}</span>
      </Button>
      {modalNode}
    </>
  );
}
