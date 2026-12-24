import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getSupabaseAdmin, isSupabaseServerConfigured } from "@/lib/supabase/server";

/**
 * Unified real server-side persistence layer for NEXORA.
 * - Uses Supabase PostgreSQL automatically when SUPABASE env vars are set.
 * - Falls back to an atomic local server JSON database (data/nexora-db.json)
 *   so Auth, Profiles, Usernames, Address Book, Tx Metadata, Payment Links,
 *   Payment Requests, and Group Splits work 100% persistently out of the box
 *   (survives page refresh, browser restart, logout/login, and server restart).
 * - Never stores private keys, seed phrases, or wallet secrets.
 * - Never allows profile deletion or username deletion.
 */

export interface AuthNonceRecord {
  id: string;
  wallet_address: string;
  nonce: string;
  message: string;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

export interface ProfileRecord {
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
  created_at: string;
  updated_at: string;
}

export interface AddressBookRecord {
  id: string;
  owner_wallet: string;
  label: string;
  contact_address: string;
  note: string | null;
  created_at: string;
}

export interface PaymentRequestRecord {
  id: string;
  slug: string;
  request_type: "request" | "link" | "qr";
  creator_wallet: string;
  recipient_wallet: string;
  payer_wallet: string | null;
  amount_qms: string;
  token_symbol: string;
  memo: string | null;
  chain_id: number;
  status: "pending" | "verifying" | "paid" | "expired" | "failed";
  tx_hash: string | null;
  block_number: number | null;
  verified_at: string | null;
  idempotency_key: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupSplitMemberRecord {
  id: string;
  split_id: string;
  member_wallet: string;
  member_label: string | null;
  share_amount_qms: string;
  status: "pending" | "paid";
  tx_hash: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface GroupSplitRecord {
  id: string;
  slug: string;
  title: string;
  memo: string | null;
  creator_wallet: string;
  recipient_wallet: string;
  total_amount_qms: string;
  chain_id: number;
  status: "open" | "settled" | "cancelled";
  created_at: string;
  updated_at: string;
  group_split_members?: GroupSplitMemberRecord[];
}

export interface TxMetadataRecord {
  id: string;
  wallet_address: string;
  tx_hash: string;
  chain_id: number;
  tx_type: "send" | "payment" | "split" | "swap" | "contract";
  counterparty: string | null;
  amount_raw: string | null;
  token_symbol: string;
  note: string | null;
  status: "pending" | "confirmed" | "reverted" | "reset_orphaned";
  block_number: number | null;
  gas_used: string | null;
  created_at: string;
  updated_at: string;
}

interface LocalDbSchema {
  auth_nonces: AuthNonceRecord[];
  profiles: ProfileRecord[];
  address_book: AddressBookRecord[];
  payment_requests: PaymentRequestRecord[];
  group_splits: GroupSplitRecord[];
  group_split_members: GroupSplitMemberRecord[];
  tx_metadata: TxMetadataRecord[];
}

const DB_DIR = path.resolve(process.cwd(), "data");
const DB_FILE = path.join(DB_DIR, "nexora-db.json");

function emptyDb(): LocalDbSchema {
  return {
    auth_nonces: [],
    profiles: [],
    address_book: [],
    payment_requests: [],
    group_splits: [],
    group_split_members: [],
    tx_metadata: [],
  };
}

function readLocalDb(): LocalDbSchema {
  try {
    if (!fs.existsSync(DB_FILE)) return emptyDb();
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalDbSchema>;
    return {
      auth_nonces: parsed.auth_nonces ?? [],
      profiles: parsed.profiles ?? [],
      address_book: parsed.address_book ?? [],
      payment_requests: parsed.payment_requests ?? [],
      group_splits: parsed.group_splits ?? [],
      group_split_members: parsed.group_split_members ?? [],
      tx_metadata: parsed.tx_metadata ?? [],
    };
  } catch {
    return emptyDb();
  }
}

function writeLocalDb(db: LocalDbSchema): void {
  fs.mkdirSync(DB_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpFile, DB_FILE);
}

export function getStorageMode(): "supabase" | "local-server" {
  return isSupabaseServerConfigured() ? "supabase" : "local-server";
}

export const dbStore = {
  // ---- Auth Nonces ----
  async createNonce(input: { walletAddress: string; nonce: string; message: string; expiresAt: string }) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { error } = await supabase.from("auth_nonces").insert({
        wallet_address: input.walletAddress,
        nonce: input.nonce,
        message: input.message,
        expires_at: input.expiresAt,
      });
      if (error) throw new Error("Failed to store authentication nonce.");
      return;
    }
    const db = readLocalDb();
    const now = new Date().toISOString();
    // Prune expired nonces to keep DB compact
    db.auth_nonces = db.auth_nonces.filter(
      (n) => new Date(n.expires_at).getTime() > Date.now()
    );
    db.auth_nonces.push({
      id: crypto.randomUUID(),
      wallet_address: input.walletAddress,
      nonce: input.nonce,
      message: input.message,
      expires_at: input.expiresAt,
      consumed_at: null,
      created_at: now,
    });
    writeLocalDb(db);
  },

  async getNonce(walletAddress: string, nonce: string): Promise<AuthNonceRecord | null> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("auth_nonces")
        .select("*")
        .eq("nonce", nonce)
        .eq("wallet_address", walletAddress)
        .maybeSingle();
      return (data as AuthNonceRecord | null) ?? null;
    }
    const db = readLocalDb();
    return (
      db.auth_nonces.find(
        (n) => n.nonce === nonce && n.wallet_address === walletAddress
      ) ?? null
    );
  },

  async consumeNonce(id: string) {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    if (supabase) {
      const { error } = await supabase
        .from("auth_nonces")
        .update({ consumed_at: now })
        .eq("id", id)
        .is("consumed_at", null);
      if (error) throw new Error("Failed to finalize challenge.");
      return;
    }
    const db = readLocalDb();
    const target = db.auth_nonces.find((n) => n.id === id && !n.consumed_at);
    if (!target) throw new Error("Nonce already consumed.");
    target.consumed_at = now;
    writeLocalDb(db);
  },

  // ---- Profiles (no deletion allowed!) ----
  async getProfileByWallet(walletAddress: string): Promise<ProfileRecord | null> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("wallet_address", walletAddress)
        .maybeSingle();
      return (data as ProfileRecord | null) ?? null;
    }
    const db = readLocalDb();
    return db.profiles.find((p) => p.wallet_address === walletAddress) ?? null;
  },

  async getProfileByUsername(username: string): Promise<ProfileRecord | null> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("username", username)
        .maybeSingle();
      return (data as ProfileRecord | null) ?? null;
    }
    const db = readLocalDb();
    return db.profiles.find((p) => p.username === username) ?? null;
  },

  async upsertProfile(input: {
    walletAddress: string;
    username: string;
    displayName: string | null;
    bio: string | null;
    avatarColor?: ProfileRecord["avatar_color"];
    preferences?: ProfileRecord["preferences"];
  }): Promise<{ profile: ProfileRecord; created: boolean }> {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    const defaultPrefs: ProfileRecord["preferences"] = {
      currencyDisplay: "QMS",
      explorerAlerts: true,
      autoRefreshRpc: true,
      slippageBps: 50,
    };

    if (supabase) {
      const existing = await this.getProfileByWallet(input.walletAddress);
      if (existing) {
        const { data, error } = await supabase
          .from("profiles")
          .update({
            username: input.username,
            display_name: input.displayName,
            bio: input.bio,
            ...(input.avatarColor ? { avatar_color: input.avatarColor } : {}),
            ...(input.preferences ? { preferences: input.preferences } : {}),
          })
          .eq("wallet_address", input.walletAddress)
          .select("*")
          .single();
        if (error) throw new Error("Failed to update profile.");
        return { profile: data as ProfileRecord, created: false };
      }
      const { data, error } = await supabase
        .from("profiles")
        .insert({
          wallet_address: input.walletAddress,
          username: input.username,
          display_name: input.displayName,
          bio: input.bio,
          avatar_color: input.avatarColor ?? "indigo-cyan",
          preferences: input.preferences ?? defaultPrefs,
        })
        .select("*")
        .single();
      if (error) throw new Error("Failed to create profile.");
      return { profile: data as ProfileRecord, created: true };
    }

    const db = readLocalDb();
    const existing = db.profiles.find((p) => p.wallet_address === input.walletAddress);
    if (existing) {
      existing.username = input.username;
      existing.display_name = input.displayName;
      existing.bio = input.bio;
      if (input.avatarColor) existing.avatar_color = input.avatarColor;
      if (input.preferences) existing.preferences = input.preferences;
      existing.updated_at = now;
      writeLocalDb(db);
      return { profile: existing, created: false };
    }
    const created: ProfileRecord = {
      id: crypto.randomUUID(),
      wallet_address: input.walletAddress,
      username: input.username,
      display_name: input.displayName,
      bio: input.bio,
      avatar_color: input.avatarColor ?? "indigo-cyan",
      preferences: input.preferences ?? defaultPrefs,
      created_at: now,
      updated_at: now,
    };
    db.profiles.push(created);
    writeLocalDb(db);
    return { profile: created, created: true };
  },

  // ---- Address Book ----
  async listContacts(ownerWallet: string): Promise<AddressBookRecord[]> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("address_book")
        .select("*")
        .eq("owner_wallet", ownerWallet)
        .order("created_at", { ascending: false });
      return (data as AddressBookRecord[] | null) ?? [];
    }
    const db = readLocalDb();
    return db.address_book
      .filter((c) => c.owner_wallet === ownerWallet)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async saveContact(input: {
    ownerWallet: string;
    label: string;
    contactAddress: string;
    note: string | null;
  }): Promise<AddressBookRecord> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data, error } = await supabase
        .from("address_book")
        .upsert(
          {
            owner_wallet: input.ownerWallet,
            label: input.label,
            contact_address: input.contactAddress,
            note: input.note,
          },
          { onConflict: "owner_wallet,contact_address" }
        )
        .select("*")
        .single();
      if (error) throw new Error("Failed to save contact.");
      return data as AddressBookRecord;
    }
    const db = readLocalDb();
    const existing = db.address_book.find(
      (c) => c.owner_wallet === input.ownerWallet && c.contact_address === input.contactAddress
    );
    if (existing) {
      existing.label = input.label;
      existing.note = input.note;
      writeLocalDb(db);
      return existing;
    }
    const row: AddressBookRecord = {
      id: crypto.randomUUID(),
      owner_wallet: input.ownerWallet,
      label: input.label,
      contact_address: input.contactAddress,
      note: input.note,
      created_at: new Date().toISOString(),
    };
    db.address_book.push(row);
    writeLocalDb(db);
    return row;
  },

  async deleteContact(ownerWallet: string, id: string) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      await supabase
        .from("address_book")
        .delete()
        .eq("id", id)
        .eq("owner_wallet", ownerWallet);
      return;
    }
    const db = readLocalDb();
    db.address_book = db.address_book.filter(
      (c) => !(c.id === id && c.owner_wallet === ownerWallet)
    );
    writeLocalDb(db);
  },

  // ---- Transaction Metadata ----
  async listTxMetadata(walletAddress: string, chainId: number): Promise<TxMetadataRecord[]> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("tx_metadata")
        .select("*")
        .eq("wallet_address", walletAddress)
        .eq("chain_id", chainId)
        .order("created_at", { ascending: false })
        .limit(50);
      return (data as TxMetadataRecord[] | null) ?? [];
    }
    const db = readLocalDb();
    return db.tx_metadata
      .filter((t) => t.wallet_address === walletAddress && t.chain_id === chainId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
  },

  async upsertTxMetadata(
    input: Omit<TxMetadataRecord, "id" | "created_at" | "updated_at">
  ): Promise<TxMetadataRecord> {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    if (supabase) {
      const { data, error } = await supabase
        .from("tx_metadata")
        .upsert(input, { onConflict: "wallet_address,tx_hash,chain_id" })
        .select("*")
        .single();
      if (error) throw new Error("Failed to persist transaction metadata.");
      return data as TxMetadataRecord;
    }
    const db = readLocalDb();
    const existing = db.tx_metadata.find(
      (t) =>
        t.wallet_address === input.wallet_address &&
        t.tx_hash === input.tx_hash &&
        t.chain_id === input.chain_id
    );
    if (existing) {
      Object.assign(existing, input, { updated_at: now });
      writeLocalDb(db);
      return existing;
    }
    const row: TxMetadataRecord = {
      id: crypto.randomUUID(),
      ...input,
      created_at: now,
      updated_at: now,
    };
    db.tx_metadata.push(row);
    writeLocalDb(db);
    return row;
  },

  // ---- Payment Requests & Links ----
  async listPayments(walletAddress: string): Promise<PaymentRequestRecord[]> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("payment_requests")
        .select("*")
        .or(
          `creator_wallet.eq.${walletAddress},recipient_wallet.eq.${walletAddress},payer_wallet.eq.${walletAddress}`
        )
        .order("created_at", { ascending: false })
        .limit(50);
      return (data as PaymentRequestRecord[] | null) ?? [];
    }
    const db = readLocalDb();
    return db.payment_requests
      .filter(
        (p) =>
          p.creator_wallet === walletAddress ||
          p.recipient_wallet === walletAddress ||
          p.payer_wallet === walletAddress
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
  },

  async findPaymentByIdempotency(
    creatorWallet: string,
    key: string
  ): Promise<PaymentRequestRecord | null> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("payment_requests")
        .select("*")
        .eq("idempotency_key", key)
        .eq("creator_wallet", creatorWallet)
        .maybeSingle();
      return (data as PaymentRequestRecord | null) ?? null;
    }
    const db = readLocalDb();
    return (
      db.payment_requests.find(
        (p) => p.idempotency_key === key && p.creator_wallet === creatorWallet
      ) ?? null
    );
  },

  async getPaymentBySlug(slug: string): Promise<PaymentRequestRecord | null> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("payment_requests")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();
      return (data as PaymentRequestRecord | null) ?? null;
    }
    const db = readLocalDb();
    return db.payment_requests.find((p) => p.slug === slug) ?? null;
  },

  async getPaymentByTxHash(txHash: string): Promise<PaymentRequestRecord | null> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("payment_requests")
        .select("*")
        .eq("tx_hash", txHash)
        .maybeSingle();
      return (data as PaymentRequestRecord | null) ?? null;
    }
    const db = readLocalDb();
    return db.payment_requests.find((p) => p.tx_hash === txHash) ?? null;
  },

  async createPayment(
    input: Omit<
      PaymentRequestRecord,
      "id" | "payer_wallet" | "tx_hash" | "block_number" | "verified_at" | "created_at" | "updated_at"
    >
  ): Promise<PaymentRequestRecord> {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    if (supabase) {
      const { data, error } = await supabase
        .from("payment_requests")
        .insert(input)
        .select("*")
        .single();
      if (error) throw new Error("Failed to save payment request.");
      return data as PaymentRequestRecord;
    }
    const db = readLocalDb();
    const row: PaymentRequestRecord = {
      id: crypto.randomUUID(),
      ...input,
      payer_wallet: null,
      tx_hash: null,
      block_number: null,
      verified_at: null,
      created_at: now,
      updated_at: now,
    };
    db.payment_requests.push(row);
    writeLocalDb(db);
    return row;
  },

  async updatePayment(
    id: string,
    patch: Partial<PaymentRequestRecord>
  ): Promise<PaymentRequestRecord> {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    if (supabase) {
      const { data, error } = await supabase
        .from("payment_requests")
        .update({ ...patch, updated_at: now })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw new Error("Failed to update payment record.");
      return data as PaymentRequestRecord;
    }
    const db = readLocalDb();
    const row = db.payment_requests.find((p) => p.id === id);
    if (!row) throw new Error("Payment not found.");
    Object.assign(row, patch, { updated_at: now });
    writeLocalDb(db);
    return row;
  },

  // ---- Group Splits ----
  async listSplits(walletAddress: string): Promise<GroupSplitRecord[]> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("group_splits")
        .select("*, group_split_members(*)")
        .or(`creator_wallet.eq.${walletAddress},recipient_wallet.eq.${walletAddress}`)
        .order("created_at", { ascending: false })
        .limit(25);
      return (data as GroupSplitRecord[] | null) ?? [];
    }
    const db = readLocalDb();
    return db.group_splits
      .filter((s) => {
        const isMember = db.group_split_members.some(
          (m) => m.split_id === s.id && m.member_wallet === walletAddress
        );
        return (
          s.creator_wallet === walletAddress ||
          s.recipient_wallet === walletAddress ||
          isMember
        );
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 25)
      .map((s) => ({
        ...s,
        group_split_members: db.group_split_members.filter((m) => m.split_id === s.id),
      }));
  },

  async createSplit(input: {
    slug: string;
    title: string;
    memo: string | null;
    creatorWallet: string;
    recipientWallet: string;
    totalAmountQms: string;
    chainId: number;
    members: Array<{ wallet: string; label: string | null; shareQms: string }>;
  }): Promise<GroupSplitRecord> {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    if (supabase) {
      const { data: split, error: sErr } = await supabase
        .from("group_splits")
        .insert({
          slug: input.slug,
          title: input.title,
          memo: input.memo,
          creator_wallet: input.creatorWallet,
          recipient_wallet: input.recipientWallet,
          total_amount_qms: input.totalAmountQms,
          chain_id: input.chainId,
          status: "open",
        })
        .select("*")
        .single();
      if (sErr || !split) throw new Error("Failed to create group split.");
      const { data: members, error: mErr } = await supabase
        .from("group_split_members")
        .insert(
          input.members.map((m) => ({
            split_id: split.id,
            member_wallet: m.wallet.toLowerCase(),
            member_label: m.label,
            share_amount_qms: m.shareQms,
            status: "pending",
          }))
        )
        .select("*");
      if (mErr) throw new Error("Failed to save split members.");
      return { ...(split as GroupSplitRecord), group_split_members: (members as GroupSplitMemberRecord[]) ?? [] };
    }

    const db = readLocalDb();
    const split: GroupSplitRecord = {
      id: crypto.randomUUID(),
      slug: input.slug,
      title: input.title,
      memo: input.memo,
      creator_wallet: input.creatorWallet,
      recipient_wallet: input.recipientWallet,
      total_amount_qms: input.totalAmountQms,
      chain_id: input.chainId,
      status: "open",
      created_at: now,
      updated_at: now,
    };
    db.group_splits.push(split);
    const createdMembers: GroupSplitMemberRecord[] = input.members.map((m) => ({
      id: crypto.randomUUID(),
      split_id: split.id,
      member_wallet: m.wallet.toLowerCase(),
      member_label: m.label,
      share_amount_qms: m.shareQms,
      status: "pending",
      tx_hash: null,
      paid_at: null,
      created_at: now,
    }));
    db.group_split_members.push(...createdMembers);
    writeLocalDb(db);
    return { ...split, group_split_members: createdMembers };
  },

  async getSplitById(id: string): Promise<GroupSplitRecord | null> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("group_splits")
        .select("*, group_split_members(*)")
        .eq("id", id)
        .maybeSingle();
      return (data as GroupSplitRecord | null) ?? null;
    }
    const db = readLocalDb();
    const split = db.group_splits.find((s) => s.id === id);
    if (!split) return null;
    return {
      ...split,
      group_split_members: db.group_split_members.filter((m) => m.split_id === split.id),
    };
  },

  async markSplitMemberPaid(splitId: string, memberId: string, txHash: string): Promise<boolean> {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    if (supabase) {
      await supabase
        .from("group_split_members")
        .update({ status: "paid", tx_hash: txHash, paid_at: now })
        .eq("id", memberId);
      const { data: all } = await supabase
        .from("group_split_members")
        .select("status")
        .eq("split_id", splitId);
      const allPaid = Boolean(all?.length && all.every((m) => m.status === "paid"));
      if (allPaid) {
        await supabase.from("group_splits").update({ status: "settled", updated_at: now }).eq("id", splitId);
      }
      return allPaid;
    }
    const db = readLocalDb();
    const mem = db.group_split_members.find((m) => m.id === memberId && m.split_id === splitId);
    if (mem) {
      mem.status = "paid";
      mem.tx_hash = txHash;
      mem.paid_at = now;
    }
    const all = db.group_split_members.filter((m) => m.split_id === splitId);
    const allPaid = all.length > 0 && all.every((m) => m.status === "paid");
    if (allPaid) {
      const split = db.group_splits.find((s) => s.id === splitId);
      if (split) {
        split.status = "settled";
        split.updated_at = now;
      }
    }
    writeLocalDb(db);
    return allPaid;
  },
};
