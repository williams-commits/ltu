-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Chain" ADD VALUE 'LINK';
ALTER TYPE "Chain" ADD VALUE 'UNI';
ALTER TYPE "Chain" ADD VALUE 'PUMP';
ALTER TYPE "Chain" ADD VALUE 'WLFI';
ALTER TYPE "Chain" ADD VALUE 'PAXG';
ALTER TYPE "Chain" ADD VALUE 'XAUT';
ALTER TYPE "Chain" ADD VALUE 'ONDO';
ALTER TYPE "Chain" ADD VALUE 'AAVE';
ALTER TYPE "Chain" ADD VALUE 'MKR';
ALTER TYPE "Chain" ADD VALUE 'COMP';
ALTER TYPE "Chain" ADD VALUE 'CRV';
ALTER TYPE "Chain" ADD VALUE 'ONEINCH';
ALTER TYPE "Chain" ADD VALUE 'PEPE';
