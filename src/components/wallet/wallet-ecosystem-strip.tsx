"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface WalletIconItem {
  name: string;
  src: string;
  containerClass: string;
  imgClass: string;
}

const SUPPORTED_WALLETS: WalletIconItem[] = [
  {
    name: "MetaMask",
    src: "/wallets/metamask.png",
    containerClass: "bg-white border border-[#E2E4E9]",
    imgClass: "h-full w-full object-contain p-[13%]",
  },
  {
    name: "Rabby",
    src: "/wallets/rabby.png",
    containerClass: "bg-[#8697FF]",
    imgClass: "h-full w-full object-cover",
  },
  {
    name: "WalletConnect",
    src: "/wallets/walletconnect.png",
    containerClass: "bg-[#3B99FC]",
    imgClass: "h-full w-full object-cover",
  },
  {
    name: "Coinbase Wallet",
    src: "/wallets/coinbase.png",
    containerClass: "bg-[#0052FF]",
    imgClass: "h-full w-full object-cover",
  },
  {
    name: "Brave Wallet",
    src: "/wallets/brave.png",
    containerClass: "bg-white border border-[#E2E4E9]",
    imgClass: "h-full w-full object-contain p-[13%]",
  },
  {
    name: "Trust Wallet",
    src: "/wallets/trust.png",
    containerClass: "bg-white border border-[#E2E4E9]",
    imgClass: "h-full w-full object-contain p-[14%]",
  },
  {
    name: "Rainbow",
    src: "/wallets/rainbow.png",
    containerClass: "bg-[#0B2353]",
    imgClass: "h-full w-full object-cover",
  },
];

export function WalletEcosystemStrip({
  showLabel = true,
  size = "md",
  align = "center",
  className,
}: {
  showLabel?: boolean;
  size?: "sm" | "md" | "lg";
  align?: "center" | "start";
  className?: string;
}) {
  const sizeClass =
    size === "sm"
      ? "h-6 w-6"
      : size === "lg"
        ? "h-9 w-9"
        : "h-7 w-7";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2",
        align === "center" ? "justify-center" : "justify-start",
        className
      )}
    >
      {showLabel && (
        <span className="mr-1 text-xs font-medium text-[#545963]">Works with</span>
      )}
      {SUPPORTED_WALLETS.map((w) => (
        <span
          key={w.name}
          title={w.name}
          aria-label={w.name}
          className={cn(
            "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full shadow-[0_1px_4px_rgba(15,23,42,0.12)] transition-transform duration-150 hover:scale-110",
            sizeClass,
            w.containerClass
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={w.src} alt={w.name} className={w.imgClass} loading="lazy" />
        </span>
      ))}
    </div>
  );
}
