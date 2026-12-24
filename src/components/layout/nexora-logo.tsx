"use client";

import React from "react";
import { cn } from "@/lib/utils";

export function NexoraLogo({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-3 select-none", className)}>
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-[#EEF4FC] border border-[#DDE1E9] shadow-[0_2px_10px_rgba(0,53,121,0.12)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/nexora-logo.jpg"
          alt="NEXORA"
          className="h-full w-full scale-[1.18] object-cover"
        />
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-[17px] font-extrabold tracking-[0.05em] text-[#171C26]">
            NEX<span className="text-[#003579]">ORA</span>
          </span>
          <span className="mt-1 text-[9.5px] font-semibold tracking-[0.18em] text-[#545963] uppercase">
            Everything Onchain
          </span>
        </div>
      )}
    </div>
  );
}
