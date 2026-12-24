"use client";

import React from "react";

interface OrbitCoin {
  src: string;
  alt: string;
  left: string;
  top: string;
  ring: string;
}

// Outer track (clockwise 32s) — 3 coins spaced evenly at 120° apart
const OUTER_COINS: OrbitCoin[] = [
  {
    src: "/tokens/qms.png",
    alt: "QMS",
    left: "50%",
    top: "0%",
    ring: "ring-[#38BDF8]/45",
  },
  {
    src: "/tokens/wbtc.png",
    alt: "WBTC",
    left: "93.3%",
    top: "75%",
    ring: "ring-amber-400/45",
  },
  {
    src: "/tokens/usdt.png",
    alt: "USDT",
    left: "6.7%",
    top: "75%",
    ring: "ring-emerald-400/45",
  },
];

// Inner track (counter-clockwise 24s) — 2 coins opposite at 180° apart
const INNER_COINS: OrbitCoin[] = [
  {
    src: "/tokens/usdc.png",
    alt: "USDC",
    left: "85.35%",
    top: "14.65%",
    ring: "ring-[#1973E6]/40",
  },
  {
    src: "/tokens/weth.png",
    alt: "WETH",
    left: "14.65%",
    top: "85.35%",
    ring: "ring-[#003579]/30",
  },
];

function OrbitCoinBadge({
  coin,
  counterClass,
}: {
  coin: OrbitCoin;
  counterClass: string;
}) {
  return (
    <div
      style={{ left: coin.left, top: coin.top }}
      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2"
    >
      <div
        title={coin.alt}
        aria-label={coin.alt}
        className={`${counterClass} flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-white bg-white/95 p-1 shadow-[0_10px_24px_-6px_rgba(0,53,121,0.3)] ring-2 ${coin.ring} backdrop-blur-md transition-transform hover:scale-110`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={coin.src}
          alt={coin.alt}
          className="h-full w-full rounded-full object-cover"
        />
      </div>
    </div>
  );
}

export function NexoraHeroStage() {
  return (
    <div className="relative mx-auto flex h-[320px] w-[320px] sm:h-[410px] sm:w-[410px] lg:h-[448px] lg:w-[448px] items-center justify-center select-none">
      {/* Breathing sky/cobalt glow halo */}
      <div
        aria-hidden="true"
        className="nexora-pulse-halo pointer-events-none absolute inset-8 rounded-full bg-gradient-to-tr from-[#003579]/18 via-[#1973E6]/22 to-[#38BDF8]/26 blur-3xl"
      />

      {/* Frosted concentric glass backdrop disc */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[12%] rounded-full border border-[#C7DAFA]/65 bg-gradient-to-b from-white/55 via-[#EEF4FC]/30 to-white/40 shadow-[inset_0_1px_28px_rgba(255,255,255,0.92)] backdrop-blur-[2px]"
      />

      {/* Outer orbital track + 3 revolving upright coins (QMS, WBTC, USDT) */}
      <div className="nexora-orbit-cw pointer-events-none absolute inset-[4%] z-20">
        <svg
          viewBox="0 0 400 400"
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
          fill="none"
        >
          <circle
            cx="200"
            cy="200"
            r="198"
            stroke="#1973E6"
            strokeOpacity="0.22"
            strokeWidth="1.25"
            strokeDasharray="6 10"
          />
          <path
            d="M200 2 A198 198 0 0 1 372 101"
            stroke="#38BDF8"
            strokeOpacity="0.72"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M200 398 A198 198 0 0 1 28 299"
            stroke="#003579"
            strokeOpacity="0.42"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        {OUTER_COINS.map((coin) => (
          <OrbitCoinBadge
            key={coin.alt}
            coin={coin}
            counterClass="nexora-counter-cw"
          />
        ))}
      </div>

      {/* Inner orbital track + 2 counter-revolving upright coins (USDC, WETH) */}
      <div className="nexora-orbit-ccw pointer-events-none absolute inset-[14%] z-20">
        <svg
          viewBox="0 0 400 400"
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
          fill="none"
        >
          <circle
            cx="200"
            cy="200"
            r="198"
            stroke="#003579"
            strokeOpacity="0.18"
            strokeWidth="1.2"
          />
          <path
            d="M200 2 A198 198 0 0 0 60 60"
            stroke="#1973E6"
            strokeOpacity="0.65"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="340" cy="340" r="4" fill="#38BDF8" />
        </svg>
        {INNER_COINS.map((coin) => (
          <OrbitCoinBadge
            key={coin.alt}
            coin={coin}
            counterClass="nexora-counter-ccw"
          />
        ))}
      </div>

      {/* Floating center NEXORA shield emblem */}
      <div className="relative z-10 nexora-float">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/nexora-logo.jpg"
          alt="NEXORA Shield Logo"
          className="h-44 w-44 sm:h-56 sm:w-56 lg:h-[250px] lg:w-[250px] rounded-[36px] object-cover [mask-image:radial-gradient(closest-side,#000_78%,transparent_100%)] drop-shadow-[0_24px_42px_rgba(0,53,121,0.28)]"
        />
      </div>
    </div>
  );
}
