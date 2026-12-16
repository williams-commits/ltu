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
- [x] Phase 4: User UI
  - [x] Analyze provided Ult screenshots and record design anchor.
  - [x] Replace the provisional frontend with the screenshot-matched dark mobile shell.
  - [x] Implement onboarding create/backup quiz/passcode flow; user funding actions removed.
  - [x] Implement Home, Markets, Earn, Wallet, Profile, Send, Receive, Activity, Perps demo, Swap, Support, and Terminal entry.
  - [x] Add the floating 5-tab mobile dock and responsive desktop constraints.
  - Acceptance: screenshot implementation pass complete; runtime visual verification and final interaction pass remain.
- [x] Phase 5: Faucet, admin, and worker
  - [x] Legacy faucet implementation disabled; user funding and Top up UI removed.
  - [x] Restrict funding to seeded/admin treasury sends; user-facing faucet and Top up routes are disabled.
    - [x] Restore visible Top up affordances; all Top up actions open Support and never mutate balances.
  - [x] Implement guarded admin overview, send, airdrop, freeze, audit, and reconciliation.
  - [x] Verify same-wallet admin authentication and treasury signatures.
  - Acceptance: AC3 PASS, AC4 PASS, AC5 PASS.
- [x] Phase 6: Full acceptance pass
  - [x] Run lint, typecheck, migration, seed, Vitest, build, dev smoke, worker smoke, and Docker checks.
  - [x] Complete README threat model and demo script.
  - [x] Verify no TODO stubs and no user secret fields.
  - Acceptance: AC1 PASS, AC2 PASS, AC3 PASS, AC4 PASS, AC5 PASS, AC6 PASS, AC7 PASS, AC8 PASS.
  - Live browser/API pass: wallet A restored, wallet B restored/registered, admin ETH send returned `sim_...`, reconciliation PASS.
  - Admin reconciliation crash repaired: forbidden responses are handled, valid `results` arrays are guarded, and seeded-admin reconciliation displays PASS for all assets.
  - Hard simulation labels verified in browser: auth/network/earn views use `SIMULATION · NO REAL FUNDS` only.
- [ ] Phase 7: Close admin operations and funding workflows
  - [ ] Expose bulk airdrop, wallet freeze/unfreeze, and recent audit records in the admin console.
  - [ ] Keep all funding controls admin-only and retain simulation-only disclosure.
  - Acceptance: each existing admin endpoint is reachable from the console and reports success/failure clearly.
- [ ] Phase 8: Expand wallet security and transfer acceptance
  - [ ] Add focused BTC/SOL signature verification and tampering tests.
  - [ ] Add focused API authorization/replay/tampering acceptance coverage.
  - [ ] Verify reveal/export/passcode-change flows and frozen-wallet send rejection.
  - Acceptance: invalid or replayed requests do not create ledger entries; valid chain signatures verify; passcode-gated actions and frozen-wallet behavior are confirmed.
- [ ] Phase 9: Harden worker and transaction concurrency
  - [ ] Make confirmation progression safe against overlapping worker ticks and retried updates.
  - [ ] Add focused confirmation and nonce/idempotency concurrency coverage.
  - Acceptance: a pending transaction advances at most once per block height and duplicate submissions spend at most once.
- [ ] Phase 10: Final acceptance and handoff
  - [ ] Run targeted tests, lint, typecheck, production build, and available database/API acceptance checks.
  - [ ] Reconcile documentation and this plan with the implemented behavior.
  - Acceptance: all checks that can run in the current environment pass; any unavailable external-service checks are explicitly recorded.

## Baseline Decisions

- Platform: Next.js 14+ App Router, TypeScript, Tailwind, Prisma/PostgreSQL.
- Money: canonical signed/unsigned base-unit strings and BigInt; no floats for ledger values.
- Security: mnemonic and keystore remain client-side; server secrets are limited to session and platform treasury configuration.
- Simulation: no blockchain RPC; all transactions use `sim_` hashes and an internal confirmation worker.

## NEXT STEPS

- Phase 7 is in progress: implement the admin console controls for existing airdrop, freeze/unfreeze, and audit APIs.
- Then proceed through Phases 8–10 in order and update each checklist after its acceptance checks.
