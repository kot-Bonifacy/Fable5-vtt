-- Stage 87: animals for sale are individual specimens (own portrait and
-- temperament), not endless catalogue entries. A bought one leaves the list.
ALTER TABLE "Merchant" ADD COLUMN "animals" TEXT NOT NULL DEFAULT '[]';
