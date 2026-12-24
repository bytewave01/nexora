# NEXORA — Everything Onchain. One Place.

Unified Web3 platform built for **QMS Network** (Testnet Chain ID `19480`).

## Architecture & Design

- **Dark Navy Sidebar / Drawer**: Deep midnight navy sidebar with purple/cyan active pill indicator and live QMS Testnet telemetry card.
- **White & Light-Blue Workspace**: Crisp white rounded cards over a soft ice-blue canvas with deep navy primary actions and purple-to-cyan gradient highlights.
- **Mobile Navigation**: Responsive drawer menu plus compact bottom tab bar across all 6 core sections (`Home`, `Wallet`, `DeFi`, `Payments`, `AI Hub`, `Profile`).
- **Central QMS Config**: Single source of truth in `src/lib/qms/chain.ts`. No hardcoded RPC URLs in components.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   Copy `.env.example` to `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` (required for persistent profiles, usernames, payment requests, group splits, address book, and tx metadata).
   - `NEXORA_SESSION_SECRET` (32+ random bytes for signing HTTP-only wallet auth cookies).
   - `GEMINI_API_KEY` (optional server-side key for conversational AI Hub explanations; without it, AI Hub still provides direct live QMS RPC inspection).
   - `NEXT_PUBLIC_QMS_DEX_ROUTER` (optional; only set after verifying live bytecode on `testnet.qmsscan.io`).

3. **Apply Supabase Schema & RLS**
   Run `supabase/migrations/001_initial_schema.sql` in your Supabase SQL Editor.

4. **Run checks & dev server**
   ```bash
   npm run test:rpc     # Verify live QMS Testnet RPC (Chain ID 19480)
   npm run typecheck    # TypeScript strict check
   npm run lint         # ESLint check
   npm run test         # Vitest unit tests
   npm run build        # Production build
   npm run dev          # Start local dev server
   ```

## Security Guarantees

- Wallet authentication uses single-use nonces + cryptographic signature verification (`viem.verifyMessage`) + HMAC-signed HTTP-only cookies.
- Supabase Row Level Security (RLS) isolates user records; `profiles` has no DELETE policy and a database trigger prevents clearing usernames.
- Payment requests and group splits are NEVER marked `paid` until the server independently verifies the on-chain receipt (`status === "success"`, recipient match, minimum value, unique `tx_hash`).
- DeFi routes block unverified contracts via live `eth_getCode` checks.
- Private keys, seed phrases, and wallet secrets are never requested or stored.
- AI Hub is strictly read-only and never executes transactions without explicit wallet approval.

## Smart Contracts (`contracts/`)

`contracts/src/NexoraPaymentReceipt.sol` is included as a Foundry-ready non-custodial payment receipt relay. Install Foundry (`forge`) to compile, test, and deploy to QMS Testnet (`https://rpc.testnet.qms.finance`).
