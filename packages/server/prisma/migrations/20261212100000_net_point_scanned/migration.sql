-- 12.12.2026: a socket the Scanner found keeps its marker on the players' map
-- even while it lies outside their sight (s. 199: the Scanner finds the place).
ALTER TABLE "NetAccessPoint" ADD COLUMN "scanned" BOOLEAN NOT NULL DEFAULT false;
