# VPS deployment with Docker Compose

This deployment runs the Next.js app, PostgreSQL, the confirmation worker, and Caddy on one VPS. Caddy obtains and renews HTTPS certificates automatically. PostgreSQL is only reachable on Docker's private network; only ports 80 and 443 are published.

The app's own wallet transfers are internal records; they are not submitted to a blockchain, and external on-chain deposits are not credited. `/terminal` separately reads public Bitcoin, Ethereum, and Solana mainnet data for display only. Hosting it does not make it a real-funds wallet.

## 1. Prepare a VPS and domain

- Create an Ubuntu LTS VPS. For an initial small deployment, 2 vCPU and 4 GB RAM is a practical starting point; monitor memory and disk and resize as needed.
- Register a domain and point its `A`/`AAAA` records to the VPS. Ensure the provider does not leave an incorrect `AAAA` record.
- Allow inbound TCP ports 22, 80, and 443, plus UDP port 443 in the cloud firewall. UDP 443 enables HTTP/3; HTTPS over TCP 443 remains available without it. Restrict SSH to trusted IPs when possible; use SSH keys and disable password SSH login.
- Install Docker Engine and the Docker Compose plugin from Docker's official Ubuntu installation instructions. The Makefile detects either `docker compose` or a compatible standalone `docker-compose` command; the selected CLI must support `--env-file`. Do not expose the Docker socket or PostgreSQL to the public internet.

On Ubuntu, configure UFW as a host-level firewall as well. Run this from an SSH session, allow your actual SSH port before enabling the firewall, and review existing rules first. If SSH uses a non-standard port, replace `22` below:

```sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp comment 'SSH'
sudo ufw allow 80/tcp comment 'HTTP for Caddy'
sudo ufw allow 443/tcp comment 'HTTPS for Caddy'
sudo ufw allow 443/udp comment 'HTTP/3 for Caddy'
sudo ufw enable
sudo ufw status verbose
```

The cloud firewall and UFW are separate layers; allow the same public ports in both. Do not add a public rule for PostgreSQL (5432) or the app (3000).

## 2. Configure secrets

Clone this repository on the VPS, then create the ignored secrets file:

```sh
cp .env.production.example .env.production
chmod 600 .env.production
```

Edit `.env.production`:

- Set `DOMAIN` to the wallet host, `ROOT_REDIRECT_URL` to the absolute URL that the bare host (`https://DOMAIN/`) should redirect to, and `NEXT_PUBLIC_APP_URL` to the wallet host plus `/mem` (for example, `https://wallet.example.com/mem`).
- Generate a unique secret for `JWT_SECRET`, for example `openssl rand -hex 32`.
- Generate `WALLET_BACKUP_ENCRYPTION_KEY` with `openssl rand -hex 32`. Keep it server-only and back it up in a secret manager separate from the database; losing it permanently makes existing server recovery backups unreadable. The production Compose app service passes this value into the application; if you add it after the app has started, recreate the app container for the setting to take effect.
- Replace the database password and update both `POSTGRES_PASSWORD` and the password in `DATABASE_URL`. URL-encode special characters in the URL password, or use a password consisting of URL-safe characters.
- Set a unique `TREASURY_PASSPHRASE`.
- The Explorer uses public, read-only providers for Bitcoin (`BTC_ESPLORA_URL`), Ethereum (`ETH_RPC_URL`), and Solana (`SOL_RPC_URL`). The defaults are already set in `docker-compose.production.yml`; optionally replace them with providers you operate or have permission to use. Keep any provider credentials in these server-only variables, never in `NEXT_PUBLIC_*` settings. Public providers may rate-limit or change availability; affected networks will show degraded/unavailable status rather than fabricated chain data. No provider is used to sign or broadcast transactions.
- Generate separate, secure BIP39 phrases for `ADMIN_MNEMONIC` and `SUPPORT_MNEMONIC`. Optionally set `USER_MNEMONIC` to pre-provision a regular user wallet; it must be different from both privileged wallet phrases. Store all phrases in an appropriate offline password manager or secret store. Never use example/demo phrases, share them in chat, or commit `.env.production`.
- Back up the admin and support secrets securely. Losing them can prevent access to the corresponding seeded accounts.
- After signing in as ADMIN, open Wallets and generate the admin recovery passphrase. Save it in an offline password manager; it is shown once and is required for server-side wallet recovery. The ADMIN session can rotate it if lost.

The provided environment template is deliberately not a source of production secrets. Check that the values are real and unique before continuing.

## 3. Initial deployment

From the repository directory on the VPS, create the production environment file once and edit it with real values:

```sh
make prod-env
```

Then deploy with:

```sh
make prod-deploy CONFIRM_PROD_SEED=SEED_PRODUCTION
```

The Make target validates Compose configuration without printing secrets, builds the image, waits for Postgres, migrates, runs the seed, and starts the app, worker, and Caddy. Seed only after configuring both mnemonics. The seed command is idempotent for platform wallets and initial ledger setup, but run it deliberately and inspect its output. It does not print generated phrases when explicit mnemonics are set.

If `make prod-preflight` reports `unknown flag: --env-file`, the diagnostic shows which Compose command was selected. Update the Docker Compose plugin or, if a compatible standalone `docker-compose` command is installed, select it explicitly with `make COMPOSE=docker-compose prod-preflight`. Automatic detection probes the actual `--env-file` option rather than relying on the help text.

If seeding reports `Invalid mnemonic`, check that each configured `ADMIN_MNEMONIC`, `SUPPORT_MNEMONIC`, and `USER_MNEMONIC` in `.env.production` is a valid BIP39 phrase (word list and checksum). Keep them secret; do not paste them into chat or logs. Fix the invalid value and rerun the seed command before starting the app and worker.

Check service health and logs:

```sh
make prod-ps
make prod-logs
```

Open `https://your-domain/mem`. The application and all of its routes are mounted below `/mem`; only the exact host root (`https://your-domain/`) permanently redirects to `ROOT_REDIRECT_URL`. Other paths are proxied to Next.js. Caddy needs correct public DNS and reachable ports 80/443 before it can issue a certificate.

## 4. Deploy updates

Push changes to the Git remote, then pull the intended release on the VPS. Review database migrations before applying them. Back up the database before schema or application changes.

```sh
make prod-update CONFIRM_PROD_SEED=SEED_PRODUCTION
```

`prod-update` creates and verifies a database backup before building, applies `prisma migrate deploy`, reruns the seed after explicit confirmation, and starts the app, worker, and Caddy. It operates on the currently checked-out code; select or pull the intended release first. Each asset's configured simulated-genesis target is 10^31 whole units. Existing databases receive only the positive difference in an idempotent supplemental ledger transaction; initial genesis records are retained. Earn pool caps match the target supply after decimal scaling, and faucet splits still follow the configured drip settings. The app and worker only start after migrations complete successfully.
This release includes the internal swap quote/execution and swap-fee migrations. No new secrets are required; swaps use the existing CoinGecko market feed and ADMIN_TREASURY ledger inventory, and do not broadcast on-chain. Swaps charge 0.30% of the input amount in that asset, in addition to the amount swapped, and credit it to FEE_COLLECTOR atomically. The seed creates finite internal-genesis reserves for all wallet-supported assets while leaving zero-drip faucet assets disabled. On an existing database, rerun the configured seed once after deployment to provision these treasury reserves; this creates simulated ledger entries, not real or redeemable crypto.
This release also adds the internal Earn pools and positions migration. The seed configures a demo pool for each wallet-supported asset and initializes its ledger pool account; APYs are illustrative only, and user rewards are payable only from available treasury inventory. Earn is not external staking or real yield. The migration and seed are part of the deployment block above; rerun the configured seed after deploying this release to an existing database.

To populate the chain-shaped display metadata for eligible historical transfers, first take a database backup, then run a dry-run report from the release checkout:

```sh
docker compose --env-file .env.production -f docker-compose.production.yml run --rm --no-deps \
  --entrypoint npm app run backfill:protocol-data
```

If the eligible and skipped counts look correct, apply the metadata-only backfill:

```sh
docker compose --env-file .env.production -f docker-compose.production.yml run --rm --no-deps \
  --entrypoint npm app run backfill:protocol-data -- --apply
```

The script is idempotent and only writes the nullable `Transaction.protocolData` field. It does not modify signed payloads, transaction IDs, nonces, statuses, journal entries, balances, or timestamps. Genesis, wallet-reset, invalid, and inconsistent records are reported and skipped. The generated fields are illustrative Ult templates, not recovered real-chain data.

## 5. Backups and operations

- Before exposing this publicly, review `npm audit --omit=dev`. At the time this guide was prepared, it reported four high-severity advisories in the Prisma 6 CLI dependency chain (`deepmerge-ts` and `effect`); the suggested automatic fix is a Prisma major upgrade, so it needs a deliberate compatibility upgrade rather than `npm audit fix --force`. The full audit also reports issues in the development test toolchain. This deployment is not security-cleared for real-value use.
- Create a verified production archive with:

  ```sh
  make prod-backup
  ```

- Archives are custom-format Postgres dumps saved under `~/ult-wallet-backups/production` with owner-only permissions. They are **not encrypted** by Make: encrypt and copy them off-host, keep encryption keys separate, and schedule retention.
- Restore an archive with `make prod-restore BACKUP=/secure/path/backup.dump CONFIRM_PROD_RESTORE=REPLACE_PRODUCTION_DATABASE`. The target verifies the archive, creates a safety backup, stops app/worker/Caddy, restores transactionally, reapplies migrations, and starts services. If restore or migration fails, the app remains stopped for operator review.
- A named Docker volume is persistent storage, not a backup. `make prod-down` preserves named volumes; never use `docker compose down -v` on production.
- Monitor free disk space, container health, worker logs, database backups, and certificate renewal.
- Update the OS and Docker regularly. Keep `.env.production` readable only by the deployment operator.

## Vercel alternative

Next.js can also run on Vercel with managed PostgreSQL, but this project's `npm run worker` is a continuous process. It cannot be treated as a normal short-lived Vercel function. If using Vercel, host the worker as a separate always-on service with secure access to the same database, and configure production environment variables for both services. Apply migrations with `npx prisma migrate deploy` and seed a new database once from a controlled environment. Verify the selected database provider's pooled/direct connection requirements for Prisma before deployment.
