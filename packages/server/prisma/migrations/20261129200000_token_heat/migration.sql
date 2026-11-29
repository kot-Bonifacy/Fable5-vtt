-- Stage 75b: how warm a figure is for thermal sight. NULL = automatic
-- (from the device glyph and container card), else 'cold' | 'warm' | 'hot'.
ALTER TABLE "Token" ADD COLUMN "heat" TEXT;
