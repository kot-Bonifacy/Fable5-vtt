-- Stage 90: the admin's AI choice for the running session (`on` / `off`), cleared
-- when a session starts and when it ends.
ALTER TABLE "Campaign" ADD COLUMN "aiSession" TEXT;
