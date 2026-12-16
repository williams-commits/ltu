-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "Chain" AS ENUM ('ETH', 'CRO', 'BTC', 'SOL');

-- CreateEnum
CREATE TYPE "Asset" AS ENUM ('ETH', 'BTC', 'SOL', 'CRO', 'USDC');

-- CreateEnum
CREATE TYPE "AccountKind" AS ENUM ('USER', 'FAUCET_TREASURY', 'ADMIN_TREASURY', 'FEE_COLLECTOR');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('FAUCET', 'TRANSFER', 'ADMIN_SEND', 'FEE');

-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('PENDING', 'CONFIRMED', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "walletId" TEXT NOT NULL,
    "handle" TEXT,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("walletId")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Challenge" (
    "nonce" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Challenge_pkey" PRIMARY KEY ("nonce")
);

-- CreateTable
CREATE TABLE "Wallet" (
    "walletId" TEXT NOT NULL,
    "chain" "Chain" NOT NULL,
    "address" TEXT NOT NULL,
    "publicKey" TEXT,
    "derivationPath" TEXT NOT NULL,
    "frozen" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("walletId","chain")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "walletId" TEXT,
    "kind" "AccountKind" NOT NULL,
    "asset" "Asset" NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalEntry" (
    "id" TEXT NOT NULL,
    "txId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amountBase" TEXT NOT NULL,
    "asset" "Asset" NOT NULL,

    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "simHash" TEXT NOT NULL,
    "type" "TransactionType" NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "asset" "Asset" NOT NULL,
    "amountBase" TEXT NOT NULL,
    "feeBase" TEXT NOT NULL,
    "nonce" INTEGER NOT NULL,
    "status" "TransactionStatus" NOT NULL DEFAULT 'PENDING',
    "signedPayload" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "blockHeight" INTEGER,
    "confirmations" INTEGER NOT NULL DEFAULT 0,
    "ts" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimBlock" (
    "id" TEXT NOT NULL,
    "chain" "Chain" NOT NULL,
    "height" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "ts" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaucetClaim" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "asset" "Asset" NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FaucetClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaucetConfig" (
    "asset" "Asset" NOT NULL,
    "dripBase" TEXT NOT NULL,
    "cooldownSec" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FaucetConfig_pkey" PRIMARY KEY ("asset")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorWalletId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "meta" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceCache" (
    "id" TEXT NOT NULL,
    "prices" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceCache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_walletId_idx" ON "Session"("walletId");

-- CreateIndex
CREATE INDEX "Challenge_address_idx" ON "Challenge"("address");

-- CreateIndex
CREATE UNIQUE INDEX "Wallet_address_key" ON "Wallet"("address");

-- CreateIndex
CREATE INDEX "Wallet_address_idx" ON "Wallet"("address");

-- CreateIndex
CREATE INDEX "Account_kind_asset_idx" ON "Account"("kind", "asset");

-- CreateIndex
CREATE UNIQUE INDEX "Account_walletId_kind_asset_key" ON "Account"("walletId", "kind", "asset");

-- CreateIndex
CREATE INDEX "JournalEntry_txId_idx" ON "JournalEntry"("txId");

-- CreateIndex
CREATE INDEX "JournalEntry_accountId_asset_idx" ON "JournalEntry"("accountId", "asset");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_simHash_key" ON "Transaction"("simHash");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_idempotencyKey_key" ON "Transaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Transaction_status_createdAt_idx" ON "Transaction"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Transaction_from_asset_idx" ON "Transaction"("from", "asset");

-- CreateIndex
CREATE INDEX "Transaction_to_asset_idx" ON "Transaction"("to", "asset");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_from_asset_nonce_key" ON "Transaction"("from", "asset", "nonce");

-- CreateIndex
CREATE UNIQUE INDEX "SimBlock_chain_height_key" ON "SimBlock"("chain", "height");

-- CreateIndex
CREATE INDEX "FaucetClaim_walletId_asset_claimedAt_idx" ON "FaucetClaim"("walletId", "asset", "claimedAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "User"("walletId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "User"("walletId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "User"("walletId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_txId_fkey" FOREIGN KEY ("txId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaucetClaim" ADD CONSTRAINT "FaucetClaim_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "User"("walletId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorWalletId_fkey" FOREIGN KEY ("actorWalletId") REFERENCES "User"("walletId") ON DELETE RESTRICT ON UPDATE CASCADE;
