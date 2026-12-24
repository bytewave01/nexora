"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ExternalLink,
  Menu,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import { QMS_NETWORK_CONFIG } from "@/lib/qms/chain";
import { useQmsNetwork } from "@/hooks/use-qms-network";
import { NEXORA_NAV_ITEMS } from "./nav-items";
import { NexoraLogo } from "./nexora-logo";
import { NexoraFooter } from "./nexora-footer";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";

function NetworkStatusPill() {
  const { status, blockNumber, isStale, transportMode, refreshNow } = useQmsNetwork();

  const meta = {
    connected: {
      dot: "bg-[#34D399]",
      label: "Live WS",
      className: "border-[#E2E4E9] bg-white/[0.92] text-[#171C26]",
    },
    polling: {
      dot: "bg-[#34D399]",
      label: "Live RPC",
      className: "border-[#E2E4E9] bg-white/[0.92] text-[#171C26]",
    },
    connecting: {
      dot: "bg-amber-400 animate-pulse",
      label: "Connecting",
      className: "border-[#E2E4E9] bg-white/[0.92] text-[#545963]",
    },
    degraded: {
      dot: "bg-amber-500",
      label: "Degraded",
      className: "border-amber-200 bg-amber-50 text-amber-800",
    },
    offline: {
      dot: "bg-rose-500",
      label: "Offline",
      className: "border-rose-200 bg-rose-50 text-rose-800",
    },
  }[status];

  return (
    <button
      type="button"
      onClick={() => void refreshNow()}
      title={`QMS Testnet (${transportMode.toUpperCase()}) — click to refresh`}
      className={cn(
        "hidden md:inline-flex items-center gap-2 rounded-[12px] border px-3 py-1.5 text-xs font-semibold backdrop-blur-md shadow-[0_2px_10px_rgba(15,23,42,0.04)] transition hover:bg-[#F7F8FA] cursor-pointer",
        meta.className
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", meta.dot)} />
      <span>QMS Testnet</span>
      <span className="text-[#CBD5E1]">·</span>
      <span className="font-mono text-[11px] text-[#003579]">
        {blockNumber !== null ? `#${formatNumber(blockNumber)}` : meta.label}
      </span>
      {isStale && (
        <span className="rounded bg-amber-200/80 px-1 text-[10px] text-amber-900">
          stale
        </span>
      )}
    </button>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { status, blockNumber, latencyMs, chainIdVerified, isStale, refreshNow } =
    useQmsNetwork();

  return (
    <div className="flex h-full flex-col justify-between p-4 sm:p-5">
      <div>
        <div className="flex items-center justify-between px-1 pb-6 pt-1">
          <Link href="/" onClick={onNavigate} className="focus:outline-none">
            <NexoraLogo />
          </Link>
          {onNavigate && (
            <button
              type="button"
              onClick={onNavigate}
              className="rounded-[10px] p-2 text-[#545963] hover:bg-[#F2F4F7] hover:text-[#171C26] lg:hidden cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <p className="px-3 pb-2.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#545963]/75">
          Platform
        </p>

        <nav className="grid gap-1.5" aria-label="Main navigation">
          {NEXORA_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard" || pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "group relative flex items-center justify-between rounded-[14px] px-4 py-3 text-[14px] font-medium transition-all duration-200",
                  active
                    ? "nexora-nav-active text-white font-semibold"
                    : "border border-transparent text-[#545963] hover:bg-[#F2F4F7] hover:text-[#171C26]"
                )}
              >
                <span className="flex items-center gap-3.5">
                  <Icon
                    className={cn(
                      "h-[18px] w-[18px] transition-colors",
                      active
                        ? "text-[#38BDF8]"
                        : "text-[#545963]/80 group-hover:text-[#003579]"
                    )}
                    strokeWidth={active ? 2.2 : 1.9}
                  />
                  <span>{item.label}</span>
                </span>
                {active && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_8px_1px_rgba(56,189,248,0.85)]" />
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Live QMS Network status footer card — AchSwap crisp white card */}
      <div className="mt-6 rounded-[18px] border border-[#DDE1E9] bg-white/[0.96] p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {status === "offline" ? (
              <WifiOff className="h-3.5 w-3.5 text-rose-500" />
            ) : (
              <Wifi
                className={cn(
                  "h-3.5 w-3.5",
                  status === "connected" || status === "polling"
                    ? "text-[#34D399]"
                    : "text-amber-500"
                )}
              />
            )}
            <span className="text-xs font-bold text-[#171C26]">
              QMS Testnet
            </span>
          </div>
          <button
            type="button"
            onClick={() => void refreshNow()}
            className="rounded-[8px] p-1 text-[#545963] hover:bg-[#F2F4F7] hover:text-[#003579] cursor-pointer"
            title="Refresh RPC status"
            aria-label="Refresh RPC status"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-[12px] bg-[#F2F4F7] px-2.5 py-2 border border-[#E0E4EB]">
            <p className="text-[#545963]">Block</p>
            <p className="mt-0.5 font-mono font-bold text-[#003579]">
              {blockNumber !== null ? `#${formatNumber(blockNumber)}` : "—"}
            </p>
          </div>
          <div className="rounded-[12px] bg-[#F7F8FA] px-2.5 py-2 border border-[#E3E7ED]">
            <p className="text-[#545963]">Latency</p>
            <p className="mt-0.5 font-mono font-bold text-[#171C26]">
              {latencyMs !== null ? `${latencyMs} ms` : "—"}
            </p>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 text-[#545963]">
            <Activity className="h-3 w-3 text-[#1973E6]" />
            ID {QMS_NETWORK_CONFIG.chainId}
            {chainIdVerified ? " · verified" : isStale ? " · stale" : ""}
          </span>
          <a
            href={QMS_NETWORK_CONFIG.explorerUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#003579] hover:text-[#1973E6]"
          >
            Scan
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Full-screen standalone landing page at "/" (no sidebar shell)
  if (pathname === "/") {
    return <>{children}</>;
  }

  const currentItem =
    NEXORA_NAV_ITEMS.find((i) =>
      i.href === "/dashboard"
        ? pathname === "/dashboard" || pathname === "/"
        : pathname.startsWith(i.href)
    ) ?? NEXORA_NAV_ITEMS[0]!;

  return (
    <div className="min-h-screen flex nexora-canvas">
      {/* Desktop Fixed Light Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-[264px] lg:flex-col nexora-sidebar border-r border-[#E2E4E9]">
        <SidebarContent />
      </aside>

      {/* Mobile Light Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#171C26]/35 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-[280px] max-w-[85vw] nexora-sidebar border-r border-[#E2E4E9] shadow-2xl">
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-[264px]">
        {/* Crisp Frosted Top Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[#E2E4E9]/80 bg-[#F9FAFB]/85 px-4 sm:px-6 lg:px-8 backdrop-blur-xl">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[#E2E4E9] bg-white text-[#171C26] hover:bg-[#F2F4F7] lg:hidden cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base sm:text-lg font-extrabold tracking-tight text-[#171C26]">
                  {currentItem.label}
                </h1>
                <span className="hidden sm:inline-flex rounded-[10px] bg-[#F2F4F7] border border-[#DADFE7] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#003579] uppercase">
                  NEXORA
                </span>
              </div>
              <p className="hidden sm:block truncate text-xs text-[#545963]">
                {currentItem.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <NetworkStatusPill />
            <ConnectWalletButton compact />
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 px-4 pb-8 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-10">
          <div className="mx-auto w-full max-w-[1260px]">{children}</div>
        </main>

        {/* Shared 4-Column Footer inside App Shell */}
        <NexoraFooter className="pb-16 lg:pb-0" />

        {/* Mobile Bottom Navigation Bar — Exact AchSwap style */}
        <nav
          aria-label="Mobile bottom navigation"
          className="fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-[#E2E4E9] bg-[#F9FAFB]/95 px-1 py-1.5 backdrop-blur-md lg:hidden"
        >
          {NEXORA_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard" || pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-1 flex-col items-center gap-0.5 rounded-[12px] py-1.5 text-[10px] font-semibold transition-colors",
                  active
                    ? "text-[#171C26]"
                    : "text-[#545963] hover:text-[#171C26]"
                )}
              >
                <Icon
                  className={cn(
                    "h-[19px] w-[19px]",
                    active ? "text-[#38BDF8]" : "text-[#545963]"
                  )}
                  strokeWidth={active ? 2.3 : 1.9}
                />
                <span className="truncate max-w-[58px]">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
