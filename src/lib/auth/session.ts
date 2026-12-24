import crypto from "crypto";
import { cookies } from "next/headers";
import { FALLBACK_EPHEMERAL_SECRET } from "./local-secret";

export const SESSION_COOKIE_NAME = "nexora_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface NexoraSession {
  walletAddress: string;
  chainId: number;
  issuedAt: number;
  expiresAt: number;
}

function getSessionSecret(): string {
  const secret = process.env.NEXORA_SESSION_SECRET?.trim();
  if (secret && secret.length >= 24) return secret;
  return FALLBACK_EPHEMERAL_SECRET;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  return Buffer.from(mod ? padded + "=".repeat(4 - mod) : padded, "base64");
}

export function signSessionToken(session: NexoraSession): string | null {
  const secret = getSessionSecret();
  if (!secret) return null;
  const payload = base64UrlEncode(JSON.stringify(session));
  const sig = crypto.createHmac("sha256", secret).update(payload).digest();
  return `${payload}.${base64UrlEncode(sig)}`;
}

export function verifySessionToken(token: string | undefined): NexoraSession | null {
  if (!token) return null;
  const secret = getSessionSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sigB64] = parts;
  if (!payload || !sigB64) return null;

  const expectedSig = crypto.createHmac("sha256", secret).update(payload).digest();
  const actualSig = base64UrlDecode(sigB64);
  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(payload).toString("utf8")) as NexoraSession;
    if (
      !parsed.walletAddress ||
      !/^0x[a-f0-9]{40}$/.test(parsed.walletAddress) ||
      typeof parsed.expiresAt !== "number" ||
      Date.now() > parsed.expiresAt
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<NexoraSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function createSessionPayload(walletAddress: string, chainId: number): NexoraSession {
  const now = Date.now();
  return {
    walletAddress: walletAddress.toLowerCase(),
    chainId,
    issuedAt: now,
    expiresAt: now + SESSION_TTL_SECONDS * 1000,
  };
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // Allow HTTP cookies on localhost / local IP; enforce Secure on real HTTPS deployments
    secure:
      process.env.NODE_ENV === "production" &&
      Boolean(process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://")),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function buildSignInMessage(args: {
  domain: string;
  address: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
}): string {
  return [
    `${args.domain} wants you to sign in with your wallet.`,
    "",
    `Address: ${args.address}`,
    `Chain ID: ${args.chainId}`,
    `Nonce: ${args.nonce}`,
    `Issued At: ${args.issuedAt}`,
    "",
    "This signature verifies wallet ownership for NEXORA. It costs zero gas and grants no transaction permissions.",
  ].join("\n");
}
