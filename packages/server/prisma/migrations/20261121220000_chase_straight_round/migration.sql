-- „Mistrz prostej” (21.11): runda, w której kierowca nie rzuca Wyścigu.
ALTER TABLE "SceneVehicle" ADD COLUMN "straightRound" INTEGER NOT NULL DEFAULT 0;
