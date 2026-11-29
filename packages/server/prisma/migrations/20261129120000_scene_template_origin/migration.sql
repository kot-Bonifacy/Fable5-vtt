-- 29.11.2026 (MG): "Resetuj scenę" — a scene remembers the example template it
-- came from and the rows the template created outside the scene (NPC cards,
-- vehicles, Net architectures), so a reset can remove them with the scene.
ALTER TABLE "Scene" ADD COLUMN "templateId" TEXT;
ALTER TABLE "Scene" ADD COLUMN "templateRows" TEXT;
