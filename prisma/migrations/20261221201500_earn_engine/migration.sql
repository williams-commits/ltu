ALTER TYPE "AccountKind" ADD VALUE 'EARN_POOL';
ALTER TYPE "TransactionType" ADD VALUE 'EARN_DEPOSIT';
ALTER TYPE "TransactionType" ADD VALUE 'EARN_WITHDRAW';
ALTER TYPE "TransactionType" ADD VALUE 'EARN_REWARD';

CREATE TABLE "EarnPool" (
    "asset" "Asset" NOT NULL,
    "apyBps" INTEGER NOT NULL,
    "maxTvlBase" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EarnPool_pkey" PRIMARY KEY ("asset")
);

CREATE TABLE "EarnPosition" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "asset" "Asset" NOT NULL,
    "principalBase" TEXT NOT NULL,
    "accruedRewardsBase" TEXT NOT NULL DEFAULT '0',
    "lastAccruedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EarnPosition_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EarnPosition_walletId_closedAt_createdAt_idx" ON "EarnPosition"("walletId", "closedAt", "createdAt");
CREATE INDEX "EarnPosition_asset_closedAt_idx" ON "EarnPosition"("asset", "closedAt");

ALTER TABLE "EarnPosition" ADD CONSTRAINT "EarnPosition_asset_fkey"
FOREIGN KEY ("asset") REFERENCES "EarnPool"("asset") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "EarnPosition" ADD CONSTRAINT "EarnPosition_walletId_fkey"
FOREIGN KEY ("walletId") REFERENCES "User"("walletId") ON DELETE CASCADE ON UPDATE CASCADE;
