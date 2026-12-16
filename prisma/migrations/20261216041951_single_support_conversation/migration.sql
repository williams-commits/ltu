BEGIN;

WITH ranked AS (
    SELECT
        "id",
        "userWalletId",
        FIRST_VALUE("id") OVER (
            PARTITION BY "userWalletId"
            ORDER BY "createdAt", "id"
        ) AS "keeperId"
    FROM "SupportConversation"
)
UPDATE "SupportMessage" AS message
SET "conversationId" = ranked."keeperId"
FROM ranked
WHERE message."conversationId" = ranked."id"
  AND ranked."id" <> ranked."keeperId";

WITH keepers AS (
    SELECT DISTINCT ON ("userWalletId")
        "id",
        "userWalletId"
    FROM "SupportConversation"
    ORDER BY "userWalletId", "createdAt", "id"
),
rollups AS (
    SELECT
        "userWalletId",
        BOOL_OR("status" = 'OPEN') AS "hasOpenConversation",
        MAX("updatedAt") AS "latestUpdatedAt"
    FROM "SupportConversation"
    GROUP BY "userWalletId"
)
UPDATE "SupportConversation" AS conversation
SET
    "subject" = 'Wallet support',
    "status" = CASE WHEN rollups."hasOpenConversation" THEN 'OPEN'::"SupportStatus" ELSE 'CLOSED'::"SupportStatus" END,
    "updatedAt" = rollups."latestUpdatedAt"
FROM keepers
JOIN rollups USING ("userWalletId")
WHERE conversation."id" = keepers."id";

WITH keepers AS (
    SELECT DISTINCT ON ("userWalletId")
        "id",
        "userWalletId"
    FROM "SupportConversation"
    ORDER BY "userWalletId", "createdAt", "id"
)
DELETE FROM "SupportConversation" AS duplicate
USING keepers
WHERE duplicate."userWalletId" = keepers."userWalletId"
  AND duplicate."id" <> keepers."id";

DROP INDEX "SupportConversation_userWalletId_updatedAt_idx";

CREATE UNIQUE INDEX "SupportConversation_userWalletId_key"
ON "SupportConversation"("userWalletId");

COMMIT;
