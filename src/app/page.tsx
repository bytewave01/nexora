"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useAccount, useBalance } from "wagmi";
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  Droplets,
  Gift,
  Sparkles,
  User,
  Wallet,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NexoraLogo } from "@/components/layout/nexora-logo";
import { NexoraFooter } from "@/components/layout/nexora-footer";
import { NexoraHeroStage } from "@/components/landing/nexora-hero-stage";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import { WalletEcosystemStrip } from "@/components/wallet/wallet-ecosystem-strip";
import { useQmsNetwork } from "@/hooks/use-qms-network";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";
import { cn, formatTokenAmount, shortenAddress } from "@/lib/utils";

const TOP_NAV = [
  { label: "Home", href: "/dashboard" },
  { label: "Wallet", href: "/wallet" },
  { label: "DeFi", href: "/defi" },
  { label: "Payments", href: "/payments" },
  { label: "AI Hub", href: "/ai-hub" },
  { label: "Profile", href: "/profile" },
];

const FEATURES = [
  {
    title: "Wallet & Transfers",
    description:
      "Live QMS, WQMS, USDC, USDT, WETH & WBTC balances, gas estimation, send/receive QR, and address book.",
    href: "/wallet",
    icon: Wallet,
    tag: "Live",
  },
  {
    title: "Live QWAP Swap",
    description:
      "Real on-chain token swaps, 1:1 QMS ↔ WQMS wrap/unwrap, percentage buttons, price impact, and slippage control.",
    href: "/defi",
    icon: ArrowLeftRight,
    tag: "192 Pairs",
  },
  {
    title: "Liquidity & Vaults",
    description:
      "Add or remove liquidity on verified QWAP pools plus 1-click deployable Lending, Borrowing & Staking contracts.",
    href: "/defi",
    icon: Droplets,
    tag: "Onchain",
  },
  {
    title: "QR, Links & Gifts",
    description:
      "Combined QR code & payment links, requests, group splits, and claimable front-run-protected Gift Links.",
    href: "/payments",
    icon: Gift,
    tag: "Verified",
  },
  {
    title: "AI Hub & Compute",
    description:
      "RPC-grounded blockchain assistant, block/tx/address explorer, diagnostics, and live node compute telemetry.",
    href: "/ai-hub",
    icon: Sparkles,
    tag: "Live RPC",
  },
  {
    title: "Persistent Profile",
    description:
      "Free signature-based wallet auth, permanent unique @username, display name, bio, and user preferences.",
    href: "/profile",
    icon: User,
    tag: "Auth Ready",
  },
];

const FAQ_ITEMS = [
  {
    question: "What is NEXORA?",
    answer:
      "NEXORA is a unified Web3 platform built specifically for QMS Testnet (Chain ID 19480). It combines wallet transfers, verified QWAP DEX swaps and liquidity, QR & claimable gift payments, live RPC/explorer tools, and persistent wallet-based profiles in one place.",
  },
  {
    question: "Does NEXORA store my private key or seed phrase?",
    answer:
      "No. NEXORA is strictly non-custodial. Sign-in uses a free EIP-191 signature challenge with a one-time nonce and an HTTP-only session cookie. Every transfer, swap, approval, or contract deployment must be reviewed and signed in your connected wallet.",
  },
  {
    question: "Which wallets work with NEXORA?",
    answer:
      "Any injected EVM browser wallet — including MetaMask, Rabby, Coinbase Wallet, Brave Wallet, Trust Wallet, and Rainbow — connects directly. WalletConnect QR pairing activates when a NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is configured.",
  },
  {
    question: "Are swaps and liquidity pools real on-chain?",
    answer:
      "Yes. Swaps, 1:1 QMS ↔ WQMS wrap/unwrap, and liquidity add/remove execute directly against the verified QWAP Router (0x59Ca…1cb1) and Factory (0x2654…646b) on QMS Testnet — no simulated swaps or fake reserves.",
  },
  {
    question: "How do Lending, Borrowing, and Staking work?",
    answer:
      "QMS Testnet does not publish official native lending or staking contracts. Instead of displaying fake APRs, NEXORA provides compiled Solidity 0.8.24 contracts (NexoraLendingPool and NexoraStakingVault) that you can deploy directly from your wallet and interact with on-chain.",
  },
  {
    question: "How do claimable Gift Links stay safe from front-running?",
    answer:
      "When you create a Gift Link, QMS is locked inside NexoraGiftVault against a one-time claim key kept strictly in the URL #k= fragment (never sent to the backend). The recipient signs an EIP-191 message binding their own wallet address before claiming on-chain.",
  },
  {
    question: "Where are my username and payment records stored?",
    answer:
      "Profiles, unique @usernames, payment links, requests, address books, and group splits persist server-side in PostgreSQL (Supabase when configured, with atomic local JSON storage for self-hosted deployments). Payments are only marked paid after verifying the on-chain receipt.",
  },
  {
    question: "Does it cost real money to use QMS Testnet?",
    answer:
      "No. Chain ID 19480 uses testnet QMS with no monetary value. On-chain history lives on the testnet ledger, while NEXORA keeps app metadata separated so testnet resets are handled cleanly.",
  },
];

export default function LandingPage() {
  const { address, isConnected } = useAccount();
  const { status } = useQmsNetwork();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const { data: balance } = useBalance({
    address,
    chainId: QMS_NETWORK_CONFIG.chainId,
    query: {
      enabled: Boolean(address),
      refetchInterval: 12_000,
    },
  });

  const liveDotClass =
    status === "offline"
      ? "bg-rose-500"
      : status === "connected" || status === "polling"
        ? "bg-[#34D399]"
        : "bg-amber-400 animate-pulse";

  return (
    <div className="min-h-screen flex flex-col nexora-canvas nexora-page-lines">
      {/* Standalone Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#E2E4E9]/85 bg-[#F9FAFB]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 sm:h-[72px] max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="shrink-0 focus:outline-none">
            <NexoraLogo />
          </Link>

          <nav
            aria-label="Primary landing navigation"
            className="hidden lg:flex items-center gap-1 rounded-full border border-[#DDE1E9] bg-white/90 p-1 shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
          >
            {TOP_NAV.map((item, idx) => (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "rounded-full px-4 py-1.5 text-[13px] font-semibold transition-all",
                  idx === 0
                    ? "nexora-nav-active text-white"
                    : "text-[#545963] hover:bg-[#F2F4F7] hover:text-[#003579]"
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="hidden sm:block">
              <ConnectWalletButton compact />
            </div>
            <Link href="/dashboard">
              <Button
                size="sm"
                className="rounded-full px-4 sm:px-5 h-9 sm:h-10 bg-gradient-to-r from-[#003579] via-[#0C5BC0] to-[#1973E6] shadow-[0_6px_18px_-6px_rgba(25,115,230,0.5)] hover:brightness-105"
              >
                Launch App
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Standalone Landing Canvas */}
      <main className="flex-1 nexora-frame-rails">
        {/* Hero Section */}
        <section className="relative overflow-hidden">
          {/* Ultra-soft drifting ambient sky orbs */}
          <div
            aria-hidden="true"
            className="nexora-drift pointer-events-none absolute -top-16 left-[8%] h-72 w-72 rounded-full bg-[#38BDF8]/12 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="nexora-pulse-halo pointer-events-none absolute bottom-0 right-[10%] h-64 w-64 rounded-full bg-[#1973E6]/10 blur-3xl"
          />

          <div className="relative mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-14 sm:pb-20 lg:pt-16 lg:pb-20">
            <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
              <div className="space-y-6">
                <div className="nexora-rise inline-flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C7DAFA] bg-[#EEF4FC]/95 px-3.5 py-1 text-xs font-semibold text-[#003579] shadow-xs">
                    <span className={cn("h-2 w-2 rounded-full", liveDotClass)} />
                    QMS Testnet Live
                  </span>
                  {isConnected && address && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DDE1E9] bg-white px-3 py-1 font-mono text-xs font-semibold text-[#171C26]">
                      {balance
                        ? `${formatTokenAmount(balance.value, balance.decimals, 3)} QMS`
                        : shortenAddress(address, 4)}
                    </span>
                  )}
                </div>

                <h1 className="nexora-rise nexora-rise-delay-1 text-4xl sm:text-5xl lg:text-[60px] font-extrabold tracking-[-0.032em] leading-[1.06] bg-gradient-to-r from-[#003579] via-[#0C5BC0] to-[#1973E6] bg-clip-text text-transparent">
                  Your QMS wallet,
                  <br />
                  <span className="bg-gradient-to-r from-[#0C5BC0] via-[#1973E6] to-[#38BDF8] bg-clip-text text-transparent">
                    all in one place.
                  </span>
                </h1>

                <div className="nexora-rise nexora-rise-delay-2 max-w-xl space-y-3 text-[15px] sm:text-base lg:text-[17px] leading-relaxed text-[#545963]">
                  <p>
                    NEXORA brings your QMS wallet and onchain tools together in one place. Check your
                    balance, swap tokens, send and receive payments, and explore network activity
                    without jumping between different apps.
                  </p>
                  <p className="text-[#171C26]/85 font-medium">
                    You stay in control. Review each transaction and approve it with your connected
                    wallet.
                  </p>
                </div>

                <div className="nexora-rise nexora-rise-delay-3 flex flex-wrap items-center gap-3 pt-2">
                  <Link href="/dashboard">
                    <Button
                      size="lg"
                      className="nexora-shimmer rounded-full px-7 h-12 text-[15px] bg-gradient-to-r from-[#003579] via-[#0C5BC0] to-[#1973E6] shadow-[0_12px_28px_-8px_rgba(25,115,230,0.55)] hover:brightness-105"
                    >
                      <Wallet className="h-4 w-4" />
                      Launch NEXORA Wallet
                    </Button>
                  </Link>
                  <a href="#features">
                    <Button
                      size="lg"
                      variant="outline"
                      className="rounded-full px-6 h-12 text-[15px] bg-white/90"
                    >
                      Explore Features
                    </Button>
                  </a>
                </div>
              </div>

              <div className="nexora-rise nexora-rise-delay-2 flex items-center justify-center">
                <NexoraHeroStage />
              </div>
            </div>
          </div>
        </section>

        {/* Subtle Animated Light-Beam Line Divider */}
        <div aria-hidden="true" className="nexora-divider-beam" />

        {/* Feature Grid Section */}
        <section
          id="features"
          className="scroll-mt-24 bg-white/45 backdrop-blur-[1.5px] py-16 sm:py-20"
        >
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center space-y-2">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#171C26]">
                Everything your wallet needs
              </h2>
              <p className="text-sm sm:text-base text-[#545963]">
                Real, working features — no placeholders.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <Link key={feat.title} href={feat.href} className="group">
                    <Card className="h-full p-5 sm:p-6 hover:-translate-y-0.5 hover:border-[#C7DAFA]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-[#003579] to-[#1973E6] text-white shadow-sm">
                          <Icon className="h-5 w-5" />
                        </div>
                        <Badge variant="default">{feat.tag}</Badge>
                      </div>
                      <h3 className="mt-4 text-[16px] font-bold text-[#171C26] group-hover:text-[#003579]">
                        {feat.title}
                      </h3>
                      <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-[#545963]">
                        {feat.description}
                      </p>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        <div aria-hidden="true" className="nexora-divider-beam" />

        {/* Non-Custodial Wallet Compatibility Card (Reference Card Layout) */}
        <section id="security" className="scroll-mt-24 mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="relative rounded-[28px] border border-[#DDE1E9] bg-white p-7 sm:p-10 lg:p-12 shadow-[0_8px_32px_-16px_rgba(15,23,42,0.09)]">
            {/* Crisp blueprint corner crosshair accents */}
            <span aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-3 w-3 border-l border-t border-[#1973E6]/40 rounded-tl-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute right-3 top-3 h-3 w-3 border-r border-t border-[#1973E6]/40 rounded-tr-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute left-3 bottom-3 h-3 w-3 border-l border-b border-[#1973E6]/40 rounded-bl-sm" />
            <span aria-hidden="true" className="pointer-events-none absolute right-3 bottom-3 h-3 w-3 border-r border-b border-[#1973E6]/40 rounded-br-sm" />
            <div className="max-w-2xl space-y-4">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#003579]">
                Non-Custodial
              </p>
              <h2 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight leading-[1.16] text-[#171C26]">
                Your wallet signs every move.
              </h2>
              <p className="text-sm sm:text-[15px] leading-relaxed text-[#545963]">
                NEXORA never stores private keys or seed phrases. Connect any EVM browser wallet —
                every transfer, swap, gift link, and contract deploy is reviewed and approved
                directly in your wallet on QMS Testnet (Chain ID {QMS_NETWORK_CONFIG.chainId}).
              </p>
              <div className="pt-2">
                <WalletEcosystemStrip showLabel={false} size="lg" align="start" />
              </div>
            </div>
          </div>
        </section>

        <div aria-hidden="true" className="nexora-divider-beam" />

        {/* Clean Collapsible FAQ Section */}
        <section
          id="faq"
          className="scroll-mt-24 bg-white/45 backdrop-blur-[1.5px] py-16 sm:py-20"
        >
          <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="text-center space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#003579]">
                FAQ
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171C26]">
                Frequently asked questions
              </h2>
              <p className="text-sm sm:text-[15px] text-[#545963]">
                Straight answers about how NEXORA works on QMS Testnet.
              </p>
            </div>

            <div className="divide-y divide-[#E2E4E9] rounded-[22px] border border-[#DDE1E9] bg-white shadow-[0_4px_20px_-10px_rgba(15,23,42,0.06)] overflow-hidden">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.question}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 px-5 sm:px-7 py-4 sm:py-5 text-left transition hover:bg-[#F7F8FA] cursor-pointer"
                    >
                      <span className="text-sm sm:text-[15px] font-bold text-[#171C26]">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-[#545963] transition-transform duration-200",
                          isOpen && "rotate-180 text-[#003579]"
                        )}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 sm:px-7 pb-5 text-[13px] sm:text-sm leading-relaxed text-[#545963]">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <NexoraFooter onLanding />
    </div>
  );
}
