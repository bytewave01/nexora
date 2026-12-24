import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatUnits, isAddress, getAddress, type Address } from "viem";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function isValidEvmAddress(value: string): value is Address {
  if (!value || typeof value !== "string") return false;
  return isAddress(value.trim(), { strict: false });
}

export function normalizeAddress(value: string): Address | null {
  const trimmed = value.trim();
  if (!isAddress(trimmed, { strict: false })) return null;
  return getAddress(trimmed);
}

export function shortenAddress(address: string, chars = 4): string {
  if (!address || address.length < chars * 2 + 4) return address;
  return `${address.slice(0, chars + 2)}…${address.slice(-chars)}`;
}

export function shortenHash(hash: string, chars = 6): string {
  if (!hash || hash.length < chars * 2 + 4) return hash;
  return `${hash.slice(0, chars + 2)}…${hash.slice(-chars)}`;
}

export function formatTokenAmount(
  raw: bigint | undefined | null,
  decimals = 18,
  maxFractionDigits = 4
): string {
  if (raw === undefined || raw === null) return "—";
  const formatted = formatUnits(raw, decimals);
  const num = Number(formatted);
  if (!Number.isFinite(num)) return formatted;
  if (num === 0) return "0";
  if (Math.abs(num) < 1 / 10 ** maxFractionDigits) {
    return `< ${1 / 10 ** maxFractionDigits}`;
  }
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: maxFractionDigits,
    minimumFractionDigits: 0,
  }).format(num);
}

export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 5) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatNumber(value: number | bigint | undefined | null): string {
  if (value === undefined || value === null) return "—";
  return new Intl.NumberFormat("en-US").format(value);
}

export function parseSafePositiveDecimal(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return null;
  return trimmed;
}

export function safeErrorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    const msg = error.message;
    if (/user rejected|user denied|rejected the request/i.test(msg)) {
      return "Transaction or signature rejected in wallet.";
    }
    if (/insufficient funds/i.test(msg)) {
      return "Insufficient QMS balance for amount and gas fee.";
    }
    if (/rate limit|429/i.test(msg)) {
      return "RPC rate limit reached. Retrying automatically shortly.";
    }
    if (/timeout|timed out|abort/i.test(msg)) {
      return "Network request timed out. Please check your connection.";
    }
    if (msg.length > 180) {
      return `${msg.slice(0, 177)}…`;
    }
    return msg;
  }
  return fallback;
}
