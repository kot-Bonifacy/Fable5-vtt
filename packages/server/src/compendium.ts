import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import {
  CPRED_ANIMAL_COMPENDIUM_FILE,
  CPRED_OPTICS_COMPENDIUM_FILE,
  CPRED_PHARMA_COMPENDIUM_FILE,
  EMPTY_COMPENDIUM,
  buildCompendium,
  cpredScaleCatalogPrices,
  parseCyberwareIcons,
  parseVehicleModels,
  parseWeaponIcons,
  withCpredOptics,
  withVehicleModels,
  withoutRetiredVehicles,
  withCyberwareIcons,
  withVehicleUpgradeEntries,
  withWeaponIcons,
  type CompendiumRegistry,
  type CpredVehicleModel,
} from '@vtt/shared';

/**
 * Loads the item compendium from JSON files (stage 13).
 *
 * Two directories: `data/public/cpred/compendium` ships invented sample
 * entries with the repository, `data/private/cpred/compendium` holds whatever
 * the group imported from their own rulebook material and is gitignored.
 * **One or the other, never both** (#5, 26.09.2026): the samples exist so that
 * a fresh clone starts, and next to the rulebook they were a shop shelf with
 * „Zgrzyt 9" beside real guns. A private directory with at least one readable
 * data file replaces the samples whole.
 */
export async function loadCompendium(
  dataPublicDir: string,
  dataPrivateDir: string,
  log: FastifyBaseLogger,
): Promise<CompendiumRegistry> {
  const dirs = [
    join(dataPrivateDir, 'cpred', 'compendium'),
    join(dataPublicDir, 'cpred', 'compendium'),
  ];
  let files: unknown[] = [];

  for (const [index, dir] of dirs.entries()) {
    files = await readCompendiumDir(dir, log);
    if (files.length === 0) continue;
    // 24.10: farmaceutyki Medyka z `shared` — do kupienia z zasady domowej MG.
    // Tylko obok danych grupy: próbka z repo zostaje w całości wymyślona.
    if (index === 0) files.push(CPRED_PHARMA_COMPENDIUM_FILE);
    // Etap 85: celownik termowizyjny, wszczepy i gogle — też tylko obok danych grupy.
    if (index === 0) files.push(CPRED_OPTICS_COMPENDIUM_FILE);
    // Etap 83c1: pies bojowy — zasada domowa MG z 11.12, treść własna (podręcznik
    // psa nie zna), więc półka „Zwierzęta” stoi obok danych grupy i obok próbki.
    files.push(CPRED_ANIMAL_COMPENDIUM_FILE);
    // Z1 (26.09.2026, kryterium etapu 28): on production the sample is a quiet
    // slide into invented gear, so the fallback is said out loud, once.
    if (index > 0) {
      log.warn(
        { privateDir: dirs[0] },
        'compendium missing from data/private — running on the repo sample',
      );
    }
    break;
  }

  if (files.length === 0) {
    log.warn({ dirs }, 'compendium is empty');
    return EMPTY_COMPENDIUM;
  }
  // Etap 47a: katalog z plików mówi cenami podręcznika, a stół płaci cennikiem
  // domowym. Przelicza się tu, raz — wpisy MG z bazy są już w nowej walucie.
  // 10.11 (MG): jacht, żyrokopter, helikopter, aerodyny i Aerozep wycięte z gry.
  // Etap 76a: ikony cyborgizacji z `cyberware-icons.json`, tak jak miniatury broni.
  const withIcons = withCyberwareIcons(
    withWeaponIcons(
      cpredScaleCatalogPrices(withCpredOptics(withoutRetiredVehicles(buildCompendium(files)))),
      await loadIconFile('weapon-icons.json', parseWeaponIcons, dataPublicDir, dataPrivateDir, log),
    ),
    await loadIconFile(
      'cyberware-icons.json',
      parseCyberwareIcons,
      dataPublicDir,
      dataPrivateDir,
      log,
    ),
  );
  // Etap 67: modele aut po przeliczeniu cen — ich ceny są już w cenniku domowym.
  const models = withVehicleModels(
    withIcons,
    await loadVehicleModels(dataPublicDir, dataPrivateDir, log),
  );
  if (models.skipped.length > 0) {
    log.warn({ models: models.skipped }, 'vehicle models without a class in the catalogue');
  }
  // Etap 68: ulepszenia pojazdów do kupienia — też po cenniku (cena pasma × 3).
  const registry = withVehicleUpgradeEntries(models.registry);
  log.info(
    { weaponTypes: registry.weaponTypes.length, entries: registry.entries.length },
    'compendium loaded',
  );
  return registry;
}

/** Every data file of one compendium directory; a missing directory is empty. */
async function readCompendiumDir(dir: string, log: FastifyBaseLogger): Promise<unknown[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return []; // Missing directory is normal: private data is optional.
  }
  const files: unknown[] = [];
  for (const name of names.sort()) {
    // The importers' reports sit next to the data but are not data itself.
    if (!name.endsWith('.json') || name.startsWith('import-report')) continue;
    try {
      files.push(JSON.parse(await readFile(join(dir, name), 'utf8')));
    } catch (error) {
      log.warn({ err: error, file: join(dir, name) }, 'compendium file skipped');
    }
  }
  return files;
}

/**
 * `cpred/weapon-icons.json` (24.09.2026) — modele, którym sylwetka typu kłamie
 * (rewolwery) — i `cpred/cyberware-icons.json` (etap 76a) — przydział
 * cyborgizacji do grup ikon. Te same dwa katalogi i ta sama kolejność, co przy
 * `shop-tiers.json`: publiczna próbka nazywa wymyślone wpisy, prywatny plik
 * grupy wygrywa po id. Brak obu jest normalny — wpis rysuje wtedy ikonę z pól.
 */
async function loadIconFile<T>(
  name: string,
  parse: (raw: unknown) => { icons: Record<string, T>; issues: string[] },
  dataPublicDir: string,
  dataPrivateDir: string,
  log: FastifyBaseLogger,
): Promise<Record<string, T>> {
  let icons: Record<string, T> = {};
  for (const dir of [dataPublicDir, dataPrivateDir]) {
    const file = join(dir, 'cpred', name);
    let raw: string;
    try {
      raw = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    try {
      const parsed = parse(JSON.parse(raw));
      if (parsed.issues.length > 0) {
        log.warn({ file, issues: parsed.issues }, 'icons: entries skipped');
      }
      icons = { ...icons, ...parsed.icons };
    } catch (error) {
      log.warn({ err: error, file }, 'icons file skipped');
    }
  }
  return icons;
}

/**
 * `cpred/vehicle-models.json` (etap 67) — modele aut do kupienia: nazwa,
 * grafika MG, fotele, cena, a liczby z klasy katalogu. Kolejność jak przy
 * miniaturach: plik z repo, potem prywatny plik grupy wygrywa po id.
 */
async function loadVehicleModels(
  dataPublicDir: string,
  dataPrivateDir: string,
  log: FastifyBaseLogger,
): Promise<CpredVehicleModel[]> {
  const byId = new Map<string, CpredVehicleModel>();
  for (const dir of [dataPublicDir, dataPrivateDir]) {
    const file = join(dir, 'cpred', 'vehicle-models.json');
    let raw: string;
    try {
      raw = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    try {
      const parsed = parseVehicleModels(JSON.parse(raw));
      if (parsed.issues.length > 0) {
        log.warn({ file, issues: parsed.issues }, 'vehicle models: entries skipped');
      }
      for (const model of parsed.models) byId.set(model.id, model);
    } catch (error) {
      log.warn({ err: error, file }, 'vehicle models file skipped');
    }
  }
  return [...byId.values()];
}
