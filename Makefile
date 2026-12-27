.DEFAULT_GOAL := help

SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c

NPM ?= npm
PRISMA ?= npx prisma
ifneq ($(origin COMPOSE),command line)
COMPOSE_REQUESTED := $(COMPOSE)
COMPOSE := $(shell if [ -n '$(COMPOSE_REQUESTED)' ] && $(COMPOSE_REQUESTED) --env-file /dev/null version >/dev/null 2>&1; then \
	printf '%s' '$(COMPOSE_REQUESTED)'; \
elif docker compose --env-file /dev/null version >/dev/null 2>&1; then \
	printf '%s' 'docker compose'; \
elif command -v docker-compose >/dev/null 2>&1 && docker-compose --env-file /dev/null version >/dev/null 2>&1; then \
	printf '%s' 'docker-compose'; \
else \
	printf '%s' 'docker compose'; \
fi)
endif
PROD_ENV_FILE ?= .env.production
PROD_COMPOSE_FILE ?= docker-compose.production.yml
BACKUP_DIR ?= $(HOME)/ult-wallet-backups

LOCAL_COMPOSE = $(COMPOSE) -f docker-compose.yml
PROD_COMPOSE = $(COMPOSE) --env-file "$(PROD_ENV_FILE)" -f "$(PROD_COMPOSE_FILE)"

.PHONY: help dev-env prod-env prod-env-populate setup local-init dev start worker install \
	lint typecheck test test-db build verify \
	db-up db-stop db-down db-logs db-shell db-migrate db-deploy db-seed db-status db-reset \
	db-backup db-backup-verify db-restore backup-list \
	prod-preflight prod-build prod-db-up prod-migrate prod-seed prod-up prod-deploy prod-update \
	prod-stop prod-down prod-ps prod-logs prod-db-shell prod-backup prod-backup-verify prod-restore

help: ## Show available commands
	@awk 'BEGIN { FS = ":.*##" } /^[[:alnum:]_.-]+:.*##/ { printf "  %-22s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

dev-env: ## Create .env from the development template without overwriting an existing file
	@if [ -e .env ]; then \
		echo "Keeping existing .env"; \
	else \
		cp .env.example .env; \
		chmod 600 .env; \
		echo "Created .env; review development secrets before use."; \
	fi

prod-env: ## Create .env.production from its template without overwriting an existing file
	@if [ -e "$(PROD_ENV_FILE)" ]; then \
		echo "Keeping existing $(PROD_ENV_FILE)"; \
	else \
		cp .env.production.example "$(PROD_ENV_FILE)"; \
		chmod 600 "$(PROD_ENV_FILE)"; \
		echo "Created $(PROD_ENV_FILE); run make prod-env-populate to configure it."; \
	fi

prod-env-populate: prod-env ## Generate production secrets and securely enter wallet phrases
	python3 scripts/populate_production_env.py "$(PROD_ENV_FILE)"

setup: dev-env ## Install locked dependencies and generate Prisma Client
	$(NPM) ci
	$(PRISMA) generate

local-init: ## Set up the local database, apply development migrations, and seed demo accounts
	$(MAKE) setup
	$(MAKE) db-up
	$(PRISMA) migrate dev
	$(PRISMA) db seed

install: ## Install dependencies from package-lock.json
	$(NPM) ci

dev: ## Run the local Next.js development server
	$(NPM) run dev

start: ## Start the production Next.js server
	$(NPM) run start

worker: ## Run the ledger confirmation worker
	$(NPM) run worker

lint: ## Run ESLint
	$(NPM) run lint

typecheck: ## Run the TypeScript check
	$(NPM) run typecheck

test: ## Run Vitest (database integration tests require local Postgres)
	$(NPM) test

test-db: ## Start local Postgres, apply migrations, and run the full test suite
	$(MAKE) dev-env
	$(MAKE) db-up
	$(PRISMA) migrate deploy
	$(NPM) test

build: ## Build the production Next.js app
	$(NPM) run build

verify: ## Run lint, typecheck, database-backed tests, and a production build
	$(MAKE) lint
	$(MAKE) typecheck
	$(MAKE) test-db
	$(MAKE) build

db-up: ## Start local Postgres and wait until it is healthy
	$(LOCAL_COMPOSE) up -d --wait postgres

db-stop: ## Stop local Postgres while preserving its data volume
	$(LOCAL_COMPOSE) stop postgres

db-down: ## Remove local containers and network while preserving the database volume
	$(LOCAL_COMPOSE) down

db-logs: ## Follow local Postgres logs
	$(LOCAL_COMPOSE) logs -f postgres

db-shell: ## Open a psql shell in local Postgres
	$(LOCAL_COMPOSE) exec postgres sh -c 'exec psql -U "$$POSTGRES_USER" "$$POSTGRES_DB"'

db-migrate: ## Create/apply local development migrations
	$(PRISMA) migrate dev

db-deploy: ## Apply committed migrations to the local database
	$(PRISMA) migrate deploy

db-seed: ## Seed local demo accounts and initial ledger configuration
	$(PRISMA) db seed

db-status: ## Show local Prisma migration status
	$(PRISMA) migrate status

db-reset: ## Destructively reset the local database (requires CONFIRM_LOCAL_RESET=RESET_LOCAL_ULT_WALLET)
	@test "$(CONFIRM_LOCAL_RESET)" = "RESET_LOCAL_ULT_WALLET" || { echo "Refusing reset. Set CONFIRM_LOCAL_RESET=RESET_LOCAL_ULT_WALLET."; exit 1; }
	@test -f .env || { echo "Missing .env; run make dev-env first."; exit 1; }
	@grep -Eq '^DATABASE_URL="?postgresql://[^@"]+@(localhost|127\.0\.0\.1):54329/ult_wallet([?"]|$$)' .env || { echo "Refusing reset: .env DATABASE_URL must target local ult_wallet on port 54329."; exit 1; }
	$(PRISMA) migrate reset --force

db-backup: ## Create and verify a local custom-format Postgres backup
	@set -euo pipefail; \
		umask 077; \
		dir="$(BACKUP_DIR)/local"; \
		mkdir -p "$$dir"; \
		chmod 700 "$$dir"; \
		backup="$$dir/ult-wallet-local-$$(date -u +%Y%m%dT%H%M%SZ)-$$$$.dump"; \
		trap 'rm -f "$$backup"' EXIT; \
		$(LOCAL_COMPOSE) exec -T postgres sh -c 'pg_dump -Fc -U "$$POSTGRES_USER" "$$POSTGRES_DB"' > "$$backup"; \
		test -s "$$backup"; \
		$(LOCAL_COMPOSE) exec -T postgres sh -c 'pg_restore --list' < "$$backup" >/dev/null; \
		trap - EXIT; \
		printf 'Verified local backup: %s\n' "$$backup"

db-backup-verify: ## Verify a local custom-format backup (requires BACKUP=/path/to/file.dump)
	@test -n "$(BACKUP)" || { echo "Set BACKUP=/path/to/file.dump."; exit 1; }
	@test -s "$(BACKUP)" || { echo "Backup file is missing or empty: $(BACKUP)"; exit 1; }
	$(LOCAL_COMPOSE) exec -T postgres sh -c 'pg_restore --list' < "$(BACKUP)" >/dev/null
	@echo "Backup archive is readable."

db-restore: ## Replace local database data from BACKUP (requires CONFIRM_LOCAL_RESTORE=RESTORE_LOCAL_ULT_WALLET)
	@test -n "$(BACKUP)" || { echo "Set BACKUP=/path/to/file.dump."; exit 1; }
	@test -s "$(BACKUP)" || { echo "Backup file is missing or empty: $(BACKUP)"; exit 1; }
	@test "$(CONFIRM_LOCAL_RESTORE)" = "RESTORE_LOCAL_ULT_WALLET" || { echo "Refusing restore. Set CONFIRM_LOCAL_RESTORE=RESTORE_LOCAL_ULT_WALLET."; exit 1; }
	$(LOCAL_COMPOSE) exec -T postgres sh -c 'pg_restore --list' < "$(BACKUP)" >/dev/null
	$(LOCAL_COMPOSE) exec -T postgres sh -c 'pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --single-transaction -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"' < "$(BACKUP)"

backup-list: ## List available local and production backup archives
	@if [ -d "$(BACKUP_DIR)" ]; then \
		find "$(BACKUP_DIR)" -type f -name 'ult-wallet-*.dump' -print; \
	else \
		echo "No backup directory: $(BACKUP_DIR)"; \
	fi

prod-preflight: ## Validate production env and Compose configuration without printing secrets
	@test -f "$(PROD_ENV_FILE)" || { echo "Missing $(PROD_ENV_FILE); run make prod-env-populate and configure it."; exit 1; }
	@if grep -q 'replace_with_' "$(PROD_ENV_FILE)"; then \
		echo "$(PROD_ENV_FILE) still contains template values; configure secrets and domain first."; \
		exit 1; \
	fi
	@if ! $(PROD_COMPOSE) config -q; then \
		echo "Production Compose validation failed (selected command: $(COMPOSE)). Ensure it supports --env-file; install/update the Docker Compose plugin, or set COMPOSE=docker-compose if a compatible standalone CLI is installed."; \
		exit 1; \
	fi
	@echo "Production Compose configuration is valid."

prod-build: prod-preflight ## Build the production application image
	$(PROD_COMPOSE) build app

prod-db-up: prod-preflight ## Start production Postgres and wait until healthy
	$(PROD_COMPOSE) up -d --wait db

prod-migrate: prod-preflight ## Apply production Prisma migrations
	$(PROD_COMPOSE) run --rm migrate

prod-seed: prod-preflight ## Seed production accounts/configuration (requires CONFIRM_PROD_SEED=SEED_PRODUCTION)
	@test "$(CONFIRM_PROD_SEED)" = "SEED_PRODUCTION" || { echo "Refusing production seed. Set CONFIRM_PROD_SEED=SEED_PRODUCTION."; exit 1; }
	$(PROD_COMPOSE) run --rm --no-deps app npx prisma db seed

prod-up: prod-preflight ## Start production app, worker, database, and Caddy
	$(PROD_COMPOSE) up -d db app worker caddy

prod-deploy: ## First production deployment: build, migrate, seed, and start all services
	@test "$(CONFIRM_PROD_SEED)" = "SEED_PRODUCTION" || { echo "Set CONFIRM_PROD_SEED=SEED_PRODUCTION for the initial seed."; exit 1; }
	$(MAKE) prod-preflight
	$(MAKE) prod-build
	$(MAKE) prod-db-up
	$(MAKE) prod-migrate
	$(MAKE) prod-seed CONFIRM_PROD_SEED="$(CONFIRM_PROD_SEED)"
	$(MAKE) prod-up
	$(MAKE) prod-ps

prod-update: ## Back up production, build, migrate, seed, and deploy the current checkout
	@test "$(CONFIRM_PROD_SEED)" = "SEED_PRODUCTION" || { echo "Set CONFIRM_PROD_SEED=SEED_PRODUCTION to rerun the idempotent platform seed."; exit 1; }
	$(MAKE) prod-preflight
	$(MAKE) prod-db-up
	$(MAKE) prod-backup
	$(MAKE) prod-build
	$(MAKE) prod-migrate
	$(MAKE) prod-seed CONFIRM_PROD_SEED="$(CONFIRM_PROD_SEED)"
	$(MAKE) prod-up
	$(MAKE) prod-ps

prod-stop: prod-preflight ## Stop production app, worker, and proxy while leaving Postgres running
	$(PROD_COMPOSE) stop app worker caddy

prod-down: prod-preflight ## Stop/remove production containers and network; preserve named volumes
	$(PROD_COMPOSE) down

prod-ps: prod-preflight ## Show production service status
	$(PROD_COMPOSE) ps

prod-logs: prod-preflight ## Follow production app, worker, database, and proxy logs
	$(PROD_COMPOSE) logs --tail=100 -f app worker db caddy

prod-db-shell: prod-preflight ## Open a psql shell in production Postgres
	$(PROD_COMPOSE) exec db sh -c 'exec psql -U "$$POSTGRES_USER" "$$POSTGRES_DB"'

prod-backup: prod-preflight ## Create and verify a production custom-format Postgres backup
	@set -euo pipefail; \
		umask 077; \
		dir="$(BACKUP_DIR)/production"; \
		mkdir -p "$$dir"; \
		chmod 700 "$$dir"; \
		backup="$$dir/ult-wallet-production-$$(date -u +%Y%m%dT%H%M%SZ)-$$$$.dump"; \
		trap 'rm -f "$$backup"' EXIT; \
		$(PROD_COMPOSE) exec -T db sh -c 'pg_dump -Fc -U "$$POSTGRES_USER" "$$POSTGRES_DB"' > "$$backup"; \
		test -s "$$backup"; \
		$(PROD_COMPOSE) exec -T db sh -c 'pg_restore --list' < "$$backup" >/dev/null; \
		trap - EXIT; \
		printf 'Verified production backup: %s\n' "$$backup"

prod-backup-verify: prod-preflight ## Verify a production backup archive (requires BACKUP=/path/to/file.dump)
	@test -n "$(BACKUP)" || { echo "Set BACKUP=/path/to/file.dump."; exit 1; }
	@test -s "$(BACKUP)" || { echo "Backup file is missing or empty: $(BACKUP)"; exit 1; }
	$(PROD_COMPOSE) exec -T db sh -c 'pg_restore --list' < "$(BACKUP)" >/dev/null
	@echo "Backup archive is readable."

prod-restore: ## Replace production data from BACKUP (requires exact confirmation; makes a safety backup first)
	@test -n "$(BACKUP)" || { echo "Set BACKUP=/path/to/file.dump."; exit 1; }
	@test -s "$(BACKUP)" || { echo "Backup file is missing or empty: $(BACKUP)"; exit 1; }
	@test "$(CONFIRM_PROD_RESTORE)" = "REPLACE_PRODUCTION_DATABASE" || { echo "Refusing production restore. Set CONFIRM_PROD_RESTORE=REPLACE_PRODUCTION_DATABASE."; exit 1; }
	$(MAKE) prod-preflight
	$(MAKE) prod-db-up
	$(MAKE) prod-backup-verify BACKUP="$(BACKUP)"
	$(MAKE) prod-backup
	$(PROD_COMPOSE) stop app worker caddy
	$(PROD_COMPOSE) exec -T db sh -c 'pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --single-transaction -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"' < "$(BACKUP)"
	$(MAKE) prod-migrate
	$(MAKE) prod-up
	$(MAKE) prod-ps
