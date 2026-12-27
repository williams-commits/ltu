# VPS deployment with Docker Compose

This deployment runs the Next.js app, PostgreSQL, the confirmation worker, and Caddy on one VPS. Caddy obtains and renews HTTPS certificates automatically. PostgreSQL is only reachable on Docker's private network; only ports 80 and 443 are published.

The app's own wallet transfers are internal records; they are not submitted to a blockchain, and external on-chain deposits are not credited. `/terminal` separately reads public Bitcoin, Ethereum, and Solana mainnet data for display only. Hosting it does not make it a real-funds wallet.

## 1. Prepare a VPS and domain

- Create an Ubuntu LTS VPS. For an initial small deployment, 2 vCPU and 4 GB RAM is a practical starting point; monitor memory and disk and resize as needed.
- Register a domain and point its `A`/`AAAA` records to the VPS. Ensure the provider does not leave an incorrect `AAAA` record.
- Allow inbound TCP ports 22, 80, and 443, plus UDP port 443 in the cloud firewall. UDP 443 enables HTTP/3; HTTPS over TCP 443 remains available without it. Restrict SSH to trusted IPs when possible; use SSH keys and disable password SSH login.
- Install Docker Engine and the Docker Compose plugin using the steps below. The Makefile detects either `docker compose` or a compatible standalone `docker-compose` command; the selected CLI must support `--env-file`. Do not expose the Docker socket or PostgreSQL to the public internet.

### Install Docker Engine and Compose on Ubuntu

These commands use Docker's official APT repository and install both the Engine and Compose V2 plugin. They are for supported Ubuntu releases; for Debian or another distribution, follow that distribution's instructions in Docker's [Engine installation guide](https://docs.docker.com/engine/install/) and then install the [Compose plugin](https://docs.docker.com/compose/install/linux/).

```sh
sudo apt update
sudo apt install ca-certificates curl python3
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker run hello-world
docker compose version
```

The `docker` group grants root-equivalent access. For a trusted deployment account that should run `make` without `sudo`, add only that account to the group and reconnect over SSH before continuing:

```sh
sudo usermod -aG docker "$USER"
```

Then verify `docker run hello-world` and `docker compose version` work without `sudo`. If you do not want to grant Docker-group access, keep using `sudo` and pass the Compose command to Make, for example:

```sh
make COMPOSE='sudo docker compose' prod-preflight
```

### Clone the repository

Create the deployment directory as the SSH user, then clone the Git remote into it. Replace the URL placeholder with the repository's actual clone URL; if the checkout already exists at `/opt/ltu`, skip the clone and update it to the intended release instead.

```sh
sudo install -d -o "$USER" -g "$(id -gn)" /opt/ltu
REPOSITORY_URL='https://github.com/williams-commits/ltu.git'
git clone "$REPOSITORY_URL" /opt/ltu
cd /opt/ltu
```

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

From the repository directory, create and populate the ignored production environment file:

```sh
make prod-env-populate
```

The command creates `.env.production` from the example if needed, keeps its permissions at `0600`, generates random values for `JWT_SECRET`, `WALLET_BACKUP_ENCRYPTION_KEY`, `TREASURY_PASSPHRASE`, and the Postgres password, and writes a matching `DATABASE_URL`. It asks for the wallet domain and root redirect URL, then prompts without echoing for the admin and support BIP39 phrases. Secret values are not printed. On reruns, already-populated values are preserved; the script only fills template placeholders.

Generate the admin and support phrases separately using a trusted wallet or offline BIP39 generator before running the command. The script checks that each has a valid BIP39 word count, but the production seed verifies the word list and checksum. Never use example/demo phrases or paste wallet phrases into command-line arguments. Review the completed `.env.production` without sharing it, and securely back up the generated recovery key and wallet phrases.

The script fills the main required settings. Review any optional settings in `.env.production` as needed:

- `DOMAIN` is the wallet hostname; `ROOT_REDIRECT_URL` is the HTTPS destination for the bare domain; `NEXT_PUBLIC_APP_URL` is set to `https://DOMAIN/mem`.
- `WALLET_BACKUP_ENCRYPTION_KEY` must remain server-only and should be backed up in a secret manager separate from the database; losing it permanently makes existing server recovery backups unreadable. The production Compose app service passes this value into the application.
- The Explorer uses public, read-only providers for Bitcoin (`BTC_ESPLORA_URL`), Ethereum (`ETH_RPC_URL`), and Solana (`SOL_RPC_URL`). The defaults are already set in `docker-compose.production.yml`; optionally replace them with providers you operate or have permission to use. Keep any provider credentials in these server-only variables, never in `NEXT_PUBLIC_*` settings. Public providers may rate-limit or change availability; affected networks will show degraded/unavailable status rather than fabricated chain data. No provider is used to sign or broadcast transactions.
- Optionally set `USER_MNEMONIC` to pre-provision a regular user wallet; it must be a separate valid BIP39 phrase from both privileged wallet phrases. Keep it in an appropriate offline password manager or secret store.
- Back up the admin and support secrets securely. Losing them can prevent access to the corresponding seeded accounts.
- After signing in as ADMIN, open Wallets and generate the admin recovery passphrase. Save it in an offline password manager; it is shown once and is required for server-side wallet recovery. The ADMIN session can rotate it if lost.

The provided environment template is deliberately not a source of production secrets. Check that the values are real and unique before continuing.

## 3. Initial deployment

After reviewing and securely backing up `.env.production`, deploy with:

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
