-- ============================================================================
-- NEXORA — Initial PostgreSQL / Supabase Schema with Row Level Security (RLS)
-- Network: QMS Testnet (Chain ID 19480)
-- Security: No private keys, no seed phrases, no profile/username deletion.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Auth Nonces (short-lived single-use SIWE-style challenges)
CREATE TABLE IF NOT EXISTS public.auth_nonces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_address TEXT NOT NULL,
  nonce TEXT NOT NULL UNIQUE,
  message TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT auth_nonces_wallet_lower CHECK (wallet_address = lower(wallet_address))
);

CREATE INDEX IF NOT EXISTS idx_auth_nonces_wallet ON public.auth_nonces (wallet_address, expires_at);

-- 2. User Profiles (persistent wallet identity — NO deletion allowed)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_address TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT,
  bio TEXT,
  avatar_color TEXT NOT NULL DEFAULT 'indigo-cyan',
  preferences JSONB NOT NULL DEFAULT '{"currencyDisplay":"QMS","explorerAlerts":true,"autoRefreshRpc":true,"slippageBps":50}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT profiles_wallet_lower CHECK (wallet_address = lower(wallet_address)),
  CONSTRAINT profiles_wallet_format CHECK (wallet_address ~ '^0x[a-f0-9]{40}$'),
  CONSTRAINT profiles_username_format CHECK (username ~ '^[a-z0-9_]{3,24}$'),
  CONSTRAINT profiles_bio_length CHECK (bio IS NULL OR char_length(bio) <= 280),
  CONSTRAINT profiles_display_name_length CHECK (display_name IS NULL OR char_length(display_name) <= 48)
);

CREATE OR REPLACE FUNCTION public.prevent_profile_username_clear()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.username IS NULL OR btrim(NEW.username) = '' THEN
    RAISE EXCEPTION 'Username cannot be removed or left empty';
  END IF;
  NEW.wallet_address := OLD.wallet_address; -- wallet address is immutable
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profiles_protect_update ON public.profiles;
CREATE TRIGGER trg_profiles_protect_update
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_username_clear();

-- 3. Address Book (scoped per wallet)
CREATE TABLE IF NOT EXISTS public.address_book (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_wallet TEXT NOT NULL,
  label TEXT NOT NULL,
  contact_address TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT address_book_owner_lower CHECK (owner_wallet = lower(owner_wallet)),
  CONSTRAINT address_book_contact_lower CHECK (contact_address = lower(contact_address)),
  CONSTRAINT address_book_contact_format CHECK (contact_address ~ '^0x[a-f0-9]{40}$'),
  CONSTRAINT address_book_unique_entry UNIQUE (owner_wallet, contact_address)
);

-- 4. Payment Requests & Payment Links
CREATE TABLE IF NOT EXISTS public.payment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  request_type TEXT NOT NULL CHECK (request_type IN ('request', 'link', 'qr')),
  creator_wallet TEXT NOT NULL,
  recipient_wallet TEXT NOT NULL,
  payer_wallet TEXT,
  amount_qms NUMERIC(36, 18) NOT NULL CHECK (amount_qms > 0),
  token_symbol TEXT NOT NULL DEFAULT 'QMS',
  memo TEXT,
  chain_id INTEGER NOT NULL DEFAULT 19480,
  network_genesis_hash TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verifying', 'paid', 'expired', 'failed')),
  tx_hash TEXT UNIQUE,
  block_number BIGINT,
  verified_at TIMESTAMPTZ,
  idempotency_key TEXT UNIQUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT pr_creator_lower CHECK (creator_wallet = lower(creator_wallet)),
  CONSTRAINT pr_recipient_lower CHECK (recipient_wallet = lower(recipient_wallet)),
  CONSTRAINT pr_recipient_format CHECK (recipient_wallet ~ '^0x[a-f0-9]{40}$'),
  CONSTRAINT pr_tx_hash_format CHECK (tx_hash IS NULL OR tx_hash ~ '^0x[a-fA-F0-9]{64}$')
);

CREATE INDEX IF NOT EXISTS idx_payment_requests_creator ON public.payment_requests (creator_wallet, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_requests_recipient ON public.payment_requests (recipient_wallet, status);

-- 5. Group Splits
CREATE TABLE IF NOT EXISTS public.group_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  memo TEXT,
  creator_wallet TEXT NOT NULL,
  recipient_wallet TEXT NOT NULL,
  total_amount_qms NUMERIC(36, 18) NOT NULL CHECK (total_amount_qms > 0),
  chain_id INTEGER NOT NULL DEFAULT 19480,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT gs_creator_lower CHECK (creator_wallet = lower(creator_wallet)),
  CONSTRAINT gs_recipient_lower CHECK (recipient_wallet = lower(recipient_wallet))
);

CREATE TABLE IF NOT EXISTS public.group_split_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  split_id UUID NOT NULL REFERENCES public.group_splits(id) ON DELETE CASCADE,
  member_wallet TEXT NOT NULL,
  member_label TEXT,
  share_amount_qms NUMERIC(36, 18) NOT NULL CHECK (share_amount_qms > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  tx_hash TEXT UNIQUE,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT gsm_member_lower CHECK (member_wallet = lower(member_wallet)),
  CONSTRAINT gsm_unique_member UNIQUE (split_id, member_wallet)
);

-- 6. Transaction Metadata (application records linked to on-chain hashes)
CREATE TABLE IF NOT EXISTS public.tx_metadata (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_address TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  chain_id INTEGER NOT NULL DEFAULT 19480,
  network_genesis_hash TEXT,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('send', 'payment', 'split', 'swap', 'contract')),
  counterparty TEXT,
  amount_raw TEXT,
  token_symbol TEXT NOT NULL DEFAULT 'QMS',
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'reverted', 'reset_orphaned')),
  block_number BIGINT,
  gas_used TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT txm_wallet_lower CHECK (wallet_address = lower(wallet_address)),
  CONSTRAINT txm_unique_wallet_hash UNIQUE (wallet_address, tx_hash, chain_id)
);

CREATE INDEX IF NOT EXISTS idx_tx_metadata_wallet ON public.tx_metadata (wallet_address, created_at DESC);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Server routes use SUPABASE_SERVICE_ROLE_KEY after verifying wallet session.
-- Direct anon/public client access is strictly locked down.
-- ============================================================================

ALTER TABLE public.auth_nonces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.address_book ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_split_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tx_metadata ENABLE ROW LEVEL SECURITY;

-- auth_nonces: no direct client access (service role only)
DROP POLICY IF EXISTS "No direct nonce access" ON public.auth_nonces;
CREATE POLICY "No direct nonce access" ON public.auth_nonces
  FOR ALL USING (false) WITH CHECK (false);

-- profiles: public read of public handle/display fields; writes ONLY via verified server API or matching JWT wallet claim
DROP POLICY IF EXISTS "Profiles readable by anyone" ON public.profiles;
CREATE POLICY "Profiles readable by anyone" ON public.profiles
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Profiles insert by owner claim" ON public.profiles;
CREATE POLICY "Profiles insert by owner claim" ON public.profiles
  FOR INSERT WITH CHECK (
    wallet_address = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  );

DROP POLICY IF EXISTS "Profiles update by owner claim" ON public.profiles;
CREATE POLICY "Profiles update by owner claim" ON public.profiles
  FOR UPDATE USING (
    wallet_address = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  )
  WITH CHECK (
    wallet_address = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  );
-- Explicitly NO DELETE policy on profiles (account/username deletion disabled).

-- address_book: owner-only
DROP POLICY IF EXISTS "Address book owner policy" ON public.address_book;
CREATE POLICY "Address book owner policy" ON public.address_book
  FOR ALL USING (
    owner_wallet = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  )
  WITH CHECK (
    owner_wallet = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  );

-- payment_requests: readable by creator/recipient/payer or public slug lookup via server API
DROP POLICY IF EXISTS "Payment requests owner read" ON public.payment_requests;
CREATE POLICY "Payment requests owner read" ON public.payment_requests
  FOR SELECT USING (
    creator_wallet = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
    OR recipient_wallet = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
    OR payer_wallet = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  );

-- group_splits & members: owner/participant read
DROP POLICY IF EXISTS "Group splits participant read" ON public.group_splits;
CREATE POLICY "Group splits participant read" ON public.group_splits
  FOR SELECT USING (
    creator_wallet = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
    OR recipient_wallet = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  );

DROP POLICY IF EXISTS "Group split members read" ON public.group_split_members;
CREATE POLICY "Group split members read" ON public.group_split_members
  FOR SELECT USING (
    member_wallet = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  );

-- tx_metadata: owner-only
DROP POLICY IF EXISTS "Tx metadata owner policy" ON public.tx_metadata;
CREATE POLICY "Tx metadata owner policy" ON public.tx_metadata
  FOR ALL USING (
    wallet_address = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  )
  WITH CHECK (
    wallet_address = lower(coalesce(current_setting('request.jwt.claims', true)::json->>'wallet_address', ''))
  );
