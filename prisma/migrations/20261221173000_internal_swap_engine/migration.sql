-- AlterEnum
ALTER TYPE "TransactionType" ADD VALUE 'SWAP';

-- CreateTable
CREATE TABLE "SwapQuote" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "fromAsset" "Asset" NOT NULL,
    "toAsset" "Asset" NOT NULL,
    "amountInBase" TEXT NOT NULL,
    "amountOutBase" TEXT NOT NULL,
    "fromPriceUsd" TEXT NOT NULL,
    "toPriceUsd" TEXT NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SwapQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SwapExecution" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "inputTransactionId" TEXT NOT NULL,
    "outputTransactionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SwapExecution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SwapQuote_walletId_createdAt_idx" ON "SwapQuote"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "SwapQuote_expiresAt_idx" ON "SwapQuote"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SwapExecution_quoteId_key" ON "SwapExecution"("quoteId");

-- CreateIndex
CREATE UNIQUE INDEX "SwapExecution_inputTransactionId_key" ON "SwapExecution"("inputTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "SwapExecution_outputTransactionId_key" ON "SwapExecution"("outputTransactionId");

-- AddForeignKey
ALTER TABLE "SwapExecution" ADD CONSTRAINT "SwapExecution_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "SwapQuote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SwapExecution" ADD CONSTRAINT "SwapExecution_inputTransactionId_fkey" FOREIGN KEY ("inputTransactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SwapExecution" ADD CONSTRAINT "SwapExecution_outputTransactionId_fkey" FOREIGN KEY ("outputTransactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
