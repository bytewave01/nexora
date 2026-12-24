import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth/session";
import { dbStore, getStorageMode } from "@/lib/db/store";

const usernameRegex = /^[a-z0-9_]{3,24}$/;

const profileWriteSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      usernameRegex,
      "Username must be 3–24 characters using lowercase letters, numbers, or underscores."
    ),
  displayName: z.string().trim().max(48).optional().nullable(),
  bio: z.string().trim().max(280).optional().nullable(),
  avatarColor: z
    .enum(["indigo-cyan", "violet-pink", "blue-emerald", "navy-sky"])
    .optional(),
  preferences: z
    .object({
      currencyDisplay: z.enum(["QMS"]).default("QMS"),
      explorerAlerts: z.boolean().default(true),
      autoRefreshRpc: z.boolean().default(true),
      slippageBps: z.number().int().min(5).max(500).default(50),
    })
    .optional(),
});

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const checkUsername = searchParams.get("checkUsername")?.trim().toLowerCase();

  if (checkUsername) {
    if (!usernameRegex.test(checkUsername)) {
      return NextResponse.json({ available: false, reason: "Invalid username format" });
    }
    const session = await getServerSession();
    const existing = await dbStore.getProfileByUsername(checkUsername);
    const available =
      !existing || Boolean(session && existing.wallet_address === session.walletAddress);
    return NextResponse.json({ available });
  }

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({
      supabaseConfigured: true,
      storageMode: getStorageMode(),
      authenticated: false,
      profile: null,
    });
  }

  const profile = await dbStore.getProfileByWallet(session.walletAddress);
  return NextResponse.json({
    supabaseConfigured: true,
    storageMode: getStorageMode(),
    authenticated: true,
    walletAddress: session.walletAddress,
    profile,
  });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: "Please sign in with your wallet signature first." },
      { status: 401 }
    );
  }

  try {
    const json = await req.json();
    const parsed = profileWriteSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid profile data." },
        { status: 400 }
      );
    }

    const { username, displayName, bio, avatarColor, preferences } = parsed.data;
    const taken = await dbStore.getProfileByUsername(username);
    if (taken && taken.wallet_address !== session.walletAddress) {
      return NextResponse.json(
        { error: `Username "@${username}" is already taken.` },
        { status: 409 }
      );
    }

    const { profile, created } = await dbStore.upsertProfile({
      walletAddress: session.walletAddress,
      username,
      displayName: displayName || null,
      bio: bio || null,
      avatarColor,
      preferences,
    });

    return NextResponse.json({ profile, created, updated: !created }, { status: created ? 201 : 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save profile." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  return POST(req);
}
// Account deletion and username deletion are intentionally NOT supported.
