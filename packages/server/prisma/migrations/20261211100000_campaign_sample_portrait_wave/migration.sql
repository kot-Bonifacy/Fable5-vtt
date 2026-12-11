-- Stage 83a: sample portraits appended after the set was cut (dog portraits 56–57)
-- reach existing campaigns once, by wave.
ALTER TABLE "Campaign" ADD COLUMN "samplePortraitsWave" INTEGER NOT NULL DEFAULT 0;
