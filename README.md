# Ult Wallet Demo

A closed-loop wallet and ledger simulation using real BIP39 mnemonics, BIP44/SLIP-0010 derivation, ETH/CRO/BTC/SOL address formats, client signatures, and an internal double-entry PostgreSQL ledger. It never calls a blockchain RPC.

## Run locally

```bash
docker compose up -d postgres
npm i
npx prisma migrate dev
npx prisma db seed
npm run dev
```

In a second terminal:

```bash
npm run worker
```

Copy `.env.example` to `.env` before the first run. If `ADMIN_MNEMONIC` is empty, seed prints an admin mnemonic and uses a deterministic demo fallback.

## Architecture

```text
Browser
  | IndexedDB AES-256-GCM keystore
  | mnemonic + derived keys
  v
Next.js App Router
  | challenge / signature verification
  | Zod APIs / role checks / idempotency
  v
PostgreSQL
  | Accounts + JournalEntries + Transactions
  | Serializable ledger + SELECT FOR UPDATE
  v
Confirmation Worker
  | SimBlocks / confirmations / SSE activity
```

No user secret is sent to or stored by the server. The database stores wallet IDs, public addresses/public keys, sessions, and ledger records. Platform treasury signing is environment-derived for this demo.

## Custody and threat model

- Mnemonic and private keys exist in client memory and an AES-256-GCM PBKDF2 (310k iterations) IndexedDB keystore.
- 6-digit passcode gates unlock, sends, reveal, export, and demo admin actions.
- Server sessions are 24-hour HTTP-only JWT cookies.
- Addresses use real formats, but this app cannot detect or credit real on-chain deposits.
- Every transaction hash is `sim_` prefixed. Never send real funds to demo addresses.
- The only external market API is read-only CoinGecko with a 60-second cache and static fallback.

## Demo script

1. Open `/`; create a wallet and complete the backup quiz and 6-digit passcode.
2. Restore the seeded admin mnemonic in a second browser/profile through the same sign-in flow.
3. Open `/admin`; send assets to wallet A or submit a bulk airdrop CSV with `address,asset,amountBase` columns. Amounts are positive integer base units.
4. Users cannot top up or claim faucet funds; Top up buttons open Support, and balances are credited only by admin treasury sends.
5. Watch wallet A move Pending → Confirming → Confirmed.
6. Wallet A sends to wallet B and opens the transaction in `/terminal`.
7. Restore wallet A in a fresh/incognito profile; balances reappear.
8. Run reconciliation from the admin console and verify PASS.

The admin workspace groups Overview, Support, Treasury, and Access & Audit into URL-backed tabs, so the selected section survives refresh and browser back/forward. It also supports wallet freeze/unfreeze, audit history, and a live support inbox. Each wallet has one persistent support chat in PostgreSQL; users can see replies live while connected, and admins can reply or close/reopen chats from `/admin`. A user message reopens a closed chat, so the same thread can continue without creating another request. The app does not connect to an external support provider, so an operator must be signed in to the admin console to respond. Top up messages continue in the same chat and never credit funds.

## Commands

- `npm test` - derivation, address, signature, BigInt, and concurrency tests
- `npm run lint` - ESLint
- `npm run typecheck` - TypeScript
- `npm run build` - production build
- `npm run worker` - confirmation worker
