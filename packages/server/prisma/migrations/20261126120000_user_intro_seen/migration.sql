-- Stage 74a: the „Jak działa VTT” board for a GM's first visit.
ALTER TABLE "User" ADD COLUMN "introSeenAt" DATETIME;

-- GMs who already run a campaign know the table — the board is for newcomers.
UPDATE "User" SET "introSeenAt" = CURRENT_TIMESTAMP
WHERE "role" = 'GM' AND (
  "owner" = 1 OR EXISTS (SELECT 1 FROM "Campaign" WHERE "Campaign"."gmId" = "User"."id")
);
