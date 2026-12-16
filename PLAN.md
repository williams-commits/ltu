# Ult Wallet Demo Implementation Plan

- [x] Phase 0: Baseline and acceptance traceability
  - [x] Read the full product specification and map deliverables to acceptance criteria.
  - [x] Scaffold repository state and implementation conventions.
- [x] Phase 1: Scaffold
  - [x] Create Next.js 14+ App Router project with TypeScript and Tailwind.
  - [x] Initialize git and add shadcn/ui-compatible project structure.
  - [x] Add dependencies: Prisma, PostgreSQL, ethers, BTC/SOL crypto, Zod, jose, Zustand, Vitest, cron, QR, cmdk.
  - [x] Add docker-compose.yml and `.env.example`.
  - Acceptance: AC7 clean setup can start from documented env.
- [x] Phase 2: Prisma, seed, and ledger engine
  - [x] Implement Prisma schema and migrations for users, wallets, accounts, journal entries, transactions, blocks, faucet claims, audits, prices.
  - [x] Implement seed genesis supply and treasury/admin key derivation.
  - [x] Implement integer BigInt ledger engine with serializable transactions, row locks, balances, nonce, fee, journal, and idempotency.
  - [x] Implement confirmation worker and simulated blocks.
  - [x] Add ledger unit/concurrency tests.
  - Acceptance: AC3 PASS, AC5 PASS, AC7 PASS, AC8 PASS.
- [x] Phase 3: Cryptography and wallet authentication
  - [x] Implement BIP39 derivation and BTC/ETH/CRO/SOL address formats.
  - [x] Implement IndexedDB encrypted keystore and passcode unlock.
  - [x] Implement challenge, signature verification, replay protection, JWT session, and restore.
  - Acceptance: AC1 PASS, AC2 PASS, AC6 PASS, AC8 PASS.
- [ ] Phase 4: User UI
  - [ ] Replace the provisional frontend with screenshot-matched designs.
  - [ ] Implement onboarding create/backup quiz/passcode/fund flow.
  - [ ] Implement Home, Markets, Feed, Wallet, Profile, Send, Receive, Activity, and Terminal.
  - [ ] Add final responsive mobile and desktop layouts.
  - Acceptance: blocked pending old screenshots; AC2, AC4, and AC6 require visual implementation verification.
- [x] Phase 5: Faucet, admin, and worker
  - [x] Implement faucet cooldown and configurable drips.
  - [x] Implement guarded admin overview, send, airdrop, freeze, audit, and reconciliation.
  - [x] Verify same-wallet admin authentication and treasury signatures.
  - Acceptance: AC3 PASS, AC4 PASS, AC5 PASS.
- [ ] Phase 6: Full acceptance pass
  - [x] Run lint, typecheck, migration, seed, Vitest, build, dev smoke, worker smoke, and Docker checks.
  - [x] Complete README threat model and demo script.
  - [x] Verify no TODO stubs and no user secret fields.
  - Acceptance: AC1 PASS, AC3 PASS, AC5 PASS, AC6 PASS, AC7 PASS, AC8 PASS; AC2 and AC4 pending restored frontend acceptance.

## Baseline Decisions

- Platform: Next.js 14+ App Router, TypeScript, Tailwind, Prisma/PostgreSQL.
- Money: canonical signed/unsigned base-unit strings and BigInt; no floats for ledger values.
- Security: mnemonic and keystore remain client-side; server secrets are limited to session and platform treasury configuration.
- Simulation: no blockchain RPC; all transactions use `sim_` hashes and an internal confirmation worker.

## NEXT STEPS

- Backend hardening pass in progress: fix genesis as a balanced journal, add server-side lock/rate-limit helpers, complete faucet/admin read/write API coverage, and add API/ledger acceptance tests.
- Backend is complete and passes live acceptance: challenge replay, faucet credit/cooldown, admin send, reconciliation, and confirmation worker.
- Frontend work is paused until old screenshots are provided.
- No TODO stubs or mocked balances remain in the backend.
