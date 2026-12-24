"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAccount, useSignMessage } from "wagmi";
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  LogOut,
  Save,
  ShieldCheck,
  User,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import { getExplorerAddressUrl } from "@/lib/qms/chain";
import { safeErrorMessage, shortenAddress } from "@/lib/utils";

interface ProfileData {
  id: string;
  wallet_address: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_color: "indigo-cyan" | "violet-pink" | "blue-emerald" | "navy-sky";
  preferences: {
    currencyDisplay: "QMS";
    explorerAlerts: boolean;
    autoRefreshRpc: boolean;
    slippageBps: number;
  };
  updated_at: string;
}

const AVATAR_STYLES: Record<ProfileData["avatar_color"], string> = {
  "indigo-cyan": "from-[#003579] to-[#1973E6]",
  "violet-pink": "from-[#0C5BC0] to-[#38BDF8]",
  "blue-emerald": "from-[#04489F] to-[#10B981]",
  "navy-sky": "from-[#003579] to-[#38BDF8]",
};

export default function ProfilePage() {
  const { address, isConnected } = useAccount();
  const { signMessageAsync, isPending: isSigning } = useSignMessage();

  const [loading, setLoading] = useState(true);
  const [storageMode, setStorageMode] = useState<"supabase" | "local-server">("local-server");
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [sessionWallet, setSessionWallet] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileData | null>(null);

  // Form state
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarColor, setAvatarColor] = useState<ProfileData["avatar_color"]>("indigo-cyan");
  const [explorerAlerts, setExplorerAlerts] = useState(true);
  const [autoRefreshRpc, setAutoRefreshRpc] = useState(true);
  const [slippageBps, setSlippageBps] = useState(50);

  const [availability, setAvailability] = useState<null | boolean>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/profile");
      const data = (await res.json()) as {
        supabaseConfigured?: boolean;
        storageMode?: "supabase" | "local-server";
        authenticated?: boolean;
        walletAddress?: string;
        profile?: ProfileData | null;
      };
      setSupabaseConfigured(data.supabaseConfigured !== false);
      if (data.storageMode) setStorageMode(data.storageMode);
      setAuthenticated(Boolean(data.authenticated));
      setSessionWallet(data.walletAddress ?? null);
      if (data.profile) {
        setProfile(data.profile);
        setUsername(data.profile.username);
        setDisplayName(data.profile.display_name ?? "");
        setBio(data.profile.bio ?? "");
        setAvatarColor(data.profile.avatar_color ?? "indigo-cyan");
        setExplorerAlerts(data.profile.preferences?.explorerAlerts ?? true);
        setAutoRefreshRpc(data.profile.preferences?.autoRefreshRpc ?? true);
        setSlippageBps(data.profile.preferences?.slippageBps ?? 50);
      } else {
        setProfile(null);
      }
    } catch {
      setStatusMsg({ type: "err", text: "Unable to load profile state." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  // Live username availability check
  useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (!supabaseConfigured || clean.length < 3 || !/^[a-z0-9_]{3,24}$/.test(clean)) {
      setAvailability(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/profile?checkUsername=${encodeURIComponent(clean)}`);
        const data = (await res.json()) as { available?: boolean };
        setAvailability(Boolean(data.available));
      } catch {
        setAvailability(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [username, supabaseConfigured]);

  const handleWalletSignIn = async () => {
    if (!address) return;
    setStatusMsg(null);
    setAuthBusy(true);
    try {
      const nonceRes = await fetch("/api/auth/nonce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });
      const nonceData = (await nonceRes.json()) as {
        nonce?: string;
        message?: string;
        error?: string;
      };
      if (!nonceRes.ok || !nonceData.nonce || !nonceData.message) {
        setStatusMsg({
          type: "err",
          text: nonceData.error ?? "Failed to create authentication challenge.",
        });
        return;
      }

      const signature = await signMessageAsync({ message: nonceData.message });

      const verifyRes = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, nonce: nonceData.nonce, signature }),
      });
      const verifyData = (await verifyRes.json()) as { error?: string };
      if (!verifyRes.ok) {
        setStatusMsg({
          type: "err",
          text: verifyData.error ?? "Signature verification failed.",
        });
        return;
      }

      setStatusMsg({
        type: "ok",
        text: "Wallet verified and authenticated securely.",
      });
      await loadProfile();
    } catch (err) {
      setStatusMsg({ type: "err", text: safeErrorMessage(err) });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/session", { method: "DELETE" });
    setAuthenticated(false);
    setSessionWallet(null);
    setProfile(null);
    setStatusMsg({ type: "ok", text: "Signed out of server session." });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(clean)) {
      setStatusMsg({
        type: "err",
        text: "Username must be 3–24 characters: lowercase letters, numbers, or underscores.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: clean,
          displayName: displayName.trim() || null,
          bio: bio.trim() || null,
          avatarColor,
          preferences: {
            currencyDisplay: "QMS",
            explorerAlerts,
            autoRefreshRpc,
            slippageBps: Number(slippageBps) || 50,
          },
        }),
      });
      const data = (await res.json()) as { profile?: ProfileData; error?: string };
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error ?? "Could not save profile." });
        return;
      }
      if (data.profile) setProfile(data.profile);
      setStatusMsg({
        type: "ok",
        text: profile
          ? `Profile updated! Handle @${clean} saved persistently.`
          : `Welcome to NEXORA! Handle @${clean} created persistently.`,
      });
    } catch {
      setStatusMsg({ type: "err", text: "Network error while saving profile." });
    } finally {
      setSaving(false);
    }
  };

  const walletMismatch =
    authenticated &&
    isConnected &&
    address &&
    sessionWallet &&
    address.toLowerCase() !== sessionWallet.toLowerCase();

  return (
    <div className="space-y-6">
      <div className="rounded-[18px] border border-[#C7DAFA] bg-[#EEF4FC] px-4 py-3 text-xs text-[#003579] flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-semibold">
          <ShieldCheck className="h-4 w-4 text-[#1973E6]" />
          {storageMode === "supabase"
            ? "Connected to Cloud Supabase PostgreSQL (RLS enabled)"
            : "Active: Persistent Local Server Database (data/nexora-db.json) — survives refreshes, logouts & restarts."}
        </span>
        <Badge variant="default">
          {storageMode === "supabase" ? "Cloud Sync" : "Local Server DB"}
        </Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
        {/* Identity & Auth Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Wallet Identity</CardTitle>
              <Badge variant={authenticated ? "success" : "muted"}>
                {authenticated ? "Verified Session" : "Not Signed In"}
              </Badge>
            </div>
            <CardDescription>
              Authenticate via a zero-gas cryptographic wallet signature with single-use nonce protection.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4 rounded-2xl border border-[#DCE6F5] bg-[#F7FAFF] p-4">
              <div
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${AVATAR_STYLES[avatarColor]} text-lg font-extrabold text-white shadow-sm`}
              >
                {username ? username.slice(0, 2).toUpperCase() : <User className="h-6 w-6" />}
              </div>
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold text-[#0B1B3F]">
                  {profile?.display_name || (profile ? `@${profile.username}` : "Unclaimed Profile")}
                </p>
                <p className="text-xs font-semibold text-indigo-600">
                  {profile ? `@${profile.username}` : "Create your permanent handle"}
                </p>
                {address && (
                  <a
                    href={getExplorerAddressUrl(address)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 hover:text-[#0F2D6B]"
                  >
                    {shortenAddress(address, 6)} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

            {!isConnected ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-500">Step 1: Connect your QMS-compatible wallet.</p>
                <ConnectWalletButton />
              </div>
            ) : !authenticated || walletMismatch ? (
              <div className="space-y-2.5">
                {walletMismatch && (
                  <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                    Connected wallet differs from signed-in session. Sign in again to switch profiles.
                  </p>
                )}
                <Button
                  className="w-full"
                  variant="gradient"
                  onClick={() => void handleWalletSignIn()}
                  disabled={authBusy || isSigning || !supabaseConfigured}
                >
                  {authBusy || isSigning ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying Signature…
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" />
                      Sign In with Wallet (Free)
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                <span className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="h-4 w-4" />
                  Authenticated session active
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-900 hover:underline cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign Out
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-[#F4F8FD] border border-[#E2EBF6] p-3.5 text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-[#0F2D6B]">Persistence policy</p>
              <p>
                Profiles and usernames are permanent on your verified wallet record and survive
                refreshes, logouts, and device switches. Account and username deletion are disabled.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Edit / Create Profile Form */}
        <Card>
          <CardHeader>
            <CardTitle>{profile ? "Edit Profile & Preferences" : "Create Profile"}</CardTitle>
            <CardDescription>
              Pick a unique username (3–24 chars: lowercase letters, numbers, underscores).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-slate-500">Loading profile…</p>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-600">
                      Username <span className="text-rose-500">*</span>
                    </label>
                    {availability === true && (
                      <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Available
                      </span>
                    )}
                    {availability === false && (
                      <span className="text-[11px] font-semibold text-rose-600">
                        Already taken or invalid
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                      @
                    </span>
                    <Input
                      className="pl-8 font-mono"
                      placeholder="nexora_builder"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                      maxLength={24}
                      disabled={!authenticated || !supabaseConfigured}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Display Name
                  </label>
                  <Input
                    placeholder="Alex Rivera"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={48}
                    disabled={!authenticated || !supabaseConfigured}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">Bio</label>
                  <Textarea
                    placeholder="Building on QMS Network…"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={280}
                    disabled={!authenticated || !supabaseConfigured}
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-600">
                    Avatar Accent
                  </label>
                  <div className="flex flex-wrap gap-2.5">
                    {(Object.keys(AVATAR_STYLES) as Array<ProfileData["avatar_color"]>).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAvatarColor(key)}
                        disabled={!authenticated || !supabaseConfigured}
                        className={`h-9 w-9 rounded-xl bg-gradient-to-br ${AVATAR_STYLES[key]} transition cursor-pointer ${
                          avatarColor === key
                            ? "ring-2 ring-offset-2 ring-[#0F2D6B] scale-105"
                            : "opacity-75 hover:opacity-100"
                        }`}
                        aria-label={`Select ${key} avatar gradient`}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 rounded-2xl border border-[#DCE6F5] bg-[#F7FAFF] p-4">
                  <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRefreshRpc}
                      onChange={(e) => setAutoRefreshRpc(e.target.checked)}
                      disabled={!authenticated || !supabaseConfigured}
                      className="h-4 w-4 accent-[#0F2D6B]"
                    />
                    Auto-refresh RPC data
                  </label>
                  <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={explorerAlerts}
                      onChange={(e) => setExplorerAlerts(e.target.checked)}
                      disabled={!authenticated || !supabaseConfigured}
                      className="h-4 w-4 accent-[#0F2D6B]"
                    />
                    Show explorer confirmation alerts
                  </label>
                  <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs font-medium text-slate-600">
                      Default DeFi slippage tolerance
                    </span>
                    <select
                      value={slippageBps}
                      onChange={(e) => setSlippageBps(Number(e.target.value))}
                      disabled={!authenticated || !supabaseConfigured}
                      className="rounded-lg border border-[#D4E2F7] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F2D6B]"
                    >
                      <option value={10}>0.1%</option>
                      <option value={50}>0.5%</option>
                      <option value={100}>1.0%</option>
                      <option value={200}>2.0%</option>
                    </select>
                  </div>
                </div>

                {statusMsg && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                      statusMsg.type === "ok"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {statusMsg.text}
                  </div>
                )}

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={!authenticated || !supabaseConfigured || saving}
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      {profile ? "Save Profile Changes" : "Create Permanent Profile"}
                    </>
                  )}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
