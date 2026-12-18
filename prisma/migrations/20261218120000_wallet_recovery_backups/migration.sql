CREATE TABLE "WalletRecoveryBackup" (
    "walletId" TEXT NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WalletRecoveryBackup_pkey" PRIMARY KEY ("walletId")
);

ALTER TABLE "WalletRecoveryBackup"
ADD CONSTRAINT "WalletRecoveryBackup_walletId_fkey"
FOREIGN KEY ("walletId") REFERENCES "User"("walletId")
ON DELETE CASCADE ON UPDATE CASCADE;
