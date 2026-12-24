"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { NexoraLogo } from "@/components/layout/nexora-logo";
import { WalletEcosystemStrip } from "@/components/wallet/wallet-ecosystem-strip";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";
import { cn } from "@/lib/utils";

export function NexoraFooter({
  onLanding = false,
  className,
}: {
  onLanding?: boolean;
  className?: string;
}) {
  const anchorPrefix = onLanding ? "" : "/";

  return (
    <footer
      className={cn(
        "border-t border-[#E2E4E9] bg-gradient-to-b from-[#F9FAFB]/80 to-[#EEF4FC]/75 backdrop-blur-[2px]",
        className
      )}
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-12 pb-8 sm:pt-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          {/* Brand Column */}
          <div className="space-y-4">
            <Link href="/" className="inline-block focus:outline-none">
              <NexoraLogo />
            </Link>
            <p className="max-w-xs text-[13px] leading-relaxed text-[#545963]">
              A non-custodial Web3 workspace built on QMS Testnet (Chain ID:{" "}
              {QMS_NETWORK_CONFIG.chainId}). Manage your wallet, swap tokens through QWAP, send and
              receive payments, and access QMS network tools — all from one place.
            </p>
            <WalletEcosystemStrip showLabel={false} size="sm" align="start" className="pt-1" />
            <div className="flex items-center gap-2 pt-0.5">
              <a
                href={QMS_NETWORK_CONFIG.xUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="QMS Network on X"
                title="QMS Network on X"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#DDE1E9] bg-white text-[#171C26] shadow-xs transition hover:border-[#C7DAFA] hover:text-[#003579]"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </a>
            </div>
          </div>

          {/* Platform Column */}
          <div className="space-y-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#171C26]">
              Platform
            </p>
            <ul className="space-y-2.5 text-[13px] text-[#545963]">
              <li>
                <Link href="/dashboard" className="hover:text-[#003579] transition-colors">
                  Dashboard
                </Link>
              </li>
              <li>
                <Link href="/wallet" className="hover:text-[#003579] transition-colors">
                  Wallet
                </Link>
              </li>
              <li>
                <Link href="/defi" className="hover:text-[#003579] transition-colors">
                  DeFi &amp; Swap
                </Link>
              </li>
              <li>
                <Link href="/payments" className="hover:text-[#003579] transition-colors">
                  Payments &amp; Gifts
                </Link>
              </li>
              <li>
                <Link href="/ai-hub" className="hover:text-[#003579] transition-colors">
                  AI Hub
                </Link>
              </li>
              <li>
                <Link href="/profile" className="hover:text-[#003579] transition-colors">
                  Profile
                </Link>
              </li>
            </ul>
          </div>

          {/* About Column */}
          <div className="space-y-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#171C26]">
              About
            </p>
            <ul className="space-y-2.5 text-[13px] text-[#545963]">
              <li>
                <Link
                  href={`${anchorPrefix}#features`}
                  className="hover:text-[#003579] transition-colors"
                >
                  Features
                </Link>
              </li>
              <li>
                <Link
                  href={`${anchorPrefix}#security`}
                  className="hover:text-[#003579] transition-colors"
                >
                  Non-custodial security
                </Link>
              </li>
              <li>
                <Link
                  href={`${anchorPrefix}#faq`}
                  className="hover:text-[#003579] transition-colors"
                >
                  FAQ
                </Link>
              </li>
              <li>
                <Link href="/ai-hub" className="hover:text-[#003579] transition-colors">
                  Network explorer
                </Link>
              </li>
              <li>
                <Link href="/ai-hub" className="hover:text-[#003579] transition-colors">
                  Useful-Work telemetry
                </Link>
              </li>
            </ul>
          </div>

          {/* Network Column */}
          <div className="space-y-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#171C26]">
              Network
            </p>
            <ul className="space-y-2.5 text-[13px] text-[#545963]">
              <li>
                <a
                  href={QMS_NETWORK_CONFIG.faucetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[#003579] transition-colors"
                >
                  Testnet faucet
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </li>
              <li>
                <a
                  href={QMS_NETWORK_CONFIG.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[#003579] transition-colors"
                >
                  QMS Scan
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </li>
              <li>
                <Link href="/ai-hub" className="hover:text-[#003579] transition-colors">
                  RPC Status
                </Link>
              </li>
              <li>
                <a
                  href={QMS_NETWORK_CONFIG.xUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[#003579] transition-colors"
                >
                  X · @QMSNetwork
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </li>
              <li className="font-mono text-xs text-[#545963]">
                QMS Testnet · {QMS_NETWORK_CONFIG.chainId}
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E4E9] pt-6 text-xs text-[#545963]">
          <span>© 2026 NEXORA · QMS Testnet ({QMS_NETWORK_CONFIG.chainId})</span>
          <a
            href={QMS_NETWORK_CONFIG.xUrl}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#003579] hover:text-[#1973E6] transition-colors"
          >
            @QMSNetwork
          </a>
        </div>
      </div>
    </footer>
  );
}
