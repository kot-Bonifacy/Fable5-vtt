-- 28.11.2026 (MG): the faces of the example scenes' figures got token crops in
-- the sample portrait set — the centre of a tall portrait cut off the forehead
-- (Malcolm) or the whole head. Pools seeded earlier hold them centred on the
-- file; the size pins each row to the sample copy. A crop the GM already set
-- by hand stays, as with Avatar 34 (20261121200000).

-- Avatar 02: Kucharz
UPDATE "PortraitAsset" SET "cropX" = 0.6, "cropY" = 0.37, "cropZoom" = 1.2
WHERE "name" = 'Avatar 02' AND "width" = 418 AND "height" = 419
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 10: Gwint
UPDATE "PortraitAsset" SET "cropX" = 0.55, "cropY" = 0.42, "cropZoom" = 1.3
WHERE "name" = 'Avatar 10' AND "width" = 625 AND "height" = 738
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 13: Mały
UPDATE "PortraitAsset" SET "cropX" = 0.5, "cropY" = 0.26, "cropZoom" = 1.25
WHERE "name" = 'Avatar 13' AND "width" = 438 AND "height" = 781
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 14: Wektor
UPDATE "PortraitAsset" SET "cropX" = 0.5, "cropY" = 0.25, "cropZoom" = 1.3
WHERE "name" = 'Avatar 14' AND "width" = 502 AND "height" = 900
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 16: Malcolm
UPDATE "PortraitAsset" SET "cropX" = 0.47, "cropY" = 0.22, "cropZoom" = 1.35
WHERE "name" = 'Avatar 16' AND "width" = 503 AND "height" = 895
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 21: Bury
UPDATE "PortraitAsset" SET "cropX" = 0.45, "cropY" = 0.4, "cropZoom" = 1.1
WHERE "name" = 'Avatar 21' AND "width" = 627 AND "height" = 627
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 24: Kolec
UPDATE "PortraitAsset" SET "cropX" = 0.5, "cropY" = 0.36, "cropZoom" = 1.15
WHERE "name" = 'Avatar 24' AND "width" = 625 AND "height" = 626
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 25: Tadeusz Grzyb
UPDATE "PortraitAsset" SET "cropX" = 0.45, "cropY" = 0.37, "cropZoom" = 1.2
WHERE "name" = 'Avatar 25' AND "width" = 624 AND "height" = 626
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 39: Mira
UPDATE "PortraitAsset" SET "cropX" = 0.45, "cropY" = 0.28, "cropZoom" = 1.5
WHERE "name" = 'Avatar 39' AND "width" = 853 AND "height" = 1024
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 41: Doktor Wróbel
UPDATE "PortraitAsset" SET "cropX" = 0.47, "cropY" = 0.3, "cropZoom" = 1.5
WHERE "name" = 'Avatar 41' AND "width" = 853 AND "height" = 1024
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 44: Kamień
UPDATE "PortraitAsset" SET "cropX" = 0.5, "cropY" = 0.2, "cropZoom" = 1.7
WHERE "name" = 'Avatar 44' AND "width" = 819 AND "height" = 1024
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 45: Gil
UPDATE "PortraitAsset" SET "cropX" = 0.5, "cropY" = 0.26, "cropZoom" = 1.4
WHERE "name" = 'Avatar 45' AND "width" = 786 AND "height" = 1024
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 47: Jannet
UPDATE "PortraitAsset" SET "cropX" = 0.5, "cropY" = 0.24, "cropZoom" = 1.5
WHERE "name" = 'Avatar 47' AND "width" = 810 AND "height" = 1024
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;

-- Avatar 49: Szpak
UPDATE "PortraitAsset" SET "cropX" = 0.5, "cropY" = 0.2, "cropZoom" = 1.7
WHERE "name" = 'Avatar 49' AND "width" = 819 AND "height" = 1024
  AND "cropX" = 0.5 AND "cropY" = 0.5 AND "cropZoom" = 1;
