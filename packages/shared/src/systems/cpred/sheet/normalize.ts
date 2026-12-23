import { cpredAmmoPatternCounted } from '../ammo.js';
import { cpredAnimalBody } from '../animals.js';
import { cpredWithBareHands } from '../barehands.js';
import { cpredWithChromePlating } from '../chromeplating.js';
import { cpredWithChromeShields } from '../chromeshield.js';
import { cpredChromeWithStamps } from '../chromestamps.js';
import { cpredWithSettledStashes } from '../chromestash.js';
import { HUMANITY_MIN, humanityMaxWith } from '../cyberware.js';
import { cpredWithChromeWeapons } from '../cyberweapons.js';
import { cpredLegacyPharmaPicks } from '../pharma.js';
import { cpredSheetHpMax } from '../statblock.js';
import { createDefaultCharacterData, type CpredCharacterData } from './data.js';
import { CPRED_SCHEMA_VERSION, DEATH_SAVES_MAX } from './limits.js';
import { collectCharacterDataPatch } from './patch.js';
import type { CpredRegistry } from './registry.js';
import type { CpredArmorRow } from './rows.js';

/**
 * Wiersz pancerza po zapisie: OB bieżące nie ponad pełne, a ślad zużytej
 * Prowizorki (`fieldRepairSpent`) schodzi, gdy sztuka znów ma pełne OB i nie
 * trzyma jej łata — to jest pełna naprawa z s. 147 (etap 71c0).
 */
export function cpredSettledArmorRow(row: CpredArmorRow): CpredArmorRow {
  const spCurrent = Math.min(row.spCurrent, row.sp);
  const repaired = row.fieldRepairSpent === true && !row.fieldRepair && spCurrent >= row.sp;
  if (spCurrent === row.spCurrent && !repaired) return row;
  const { fieldRepairSpent: _spent, ...rest } = row;
  return { ...(repaired ? rest : row), spCurrent };
}

/**
 * Clamps stat-dependent pools after a merge: changing BC/SW/SZ/EMP must never
 * leave current HP, luck or humanity above their recomputed maximums.
 */
export function normalizeCharacterData(input: CpredCharacterData): CpredCharacterData {
  // Etap 83b: zwierzę ma tylko Kły — pancerz, chrom, Wyposażenie i dek znikają
  // przed resztą normalizacji, a Kły dokłada `cpredWithBareHands` niżej.
  const body = input.creature ? { ...input, ...cpredAnimalBody() } : input;
  // Stempel Ulepszania cyberbroni i pancerza z chromu mieszka na wszczepie (16.12).
  const data = { ...body, cyberware: cpredChromeWithStamps(body) };
  // Etap 38a: sufitem jest maksimum **tej karty**, a nie liczba z BC i SW.
  // Funkcjonariusz Wsparcia z wydrukowanymi PW 35 przy BC 4 tracił tu
  // piętnaście punktów przy pierwszym zapisie.
  // Etap 59a: i z wszczepami, które podnoszą BC — wyjęty przeszczep splotu
  // ścina tu PW do nowego maksimum, jak BC zmieniona ręką MG.
  const hpCurrent = Math.min(data.hpCurrent, cpredSheetHpMax(data));
  // Etap 47b: Bijatyka (i Sztuki walki z Umiejętnością) z urzędu, na końcu listy.
  // Etap 79e1: przed nimi wiersze cyberbroni zgodne z ciałem (`cyberweapons.ts`).
  const armed = cpredWithBareHands({ ...data, ...cpredWithChromeWeapons(data) });
  // Etap 79h2 (G13): schowki zgodne z ciałem — wyjęta Kieszeń wysypuje zawartość.
  const stashed = cpredWithSettledStashes({
    cyberware: data.cyberware,
    weapons: armed.weapons,
    // Zasada domowa MG z 23.10.2026: kule, śrut i strzały się nie kończą, więc
    // ich pudełek nie ma w ekwipunku — te sprzed zmiany znikają przy odczycie
    // (także z kopii i półek handlarzy, bo półka to ekwipunek karty).
    gear: data.gear.filter((row) => !row.ammo || cpredAmmoPatternCounted(row.ammo.pattern)),
  });
  return {
    ...data,
    hpCurrent,
    luckCurrent: Math.min(data.luckCurrent, data.stats.luck),
    // The ceiling moves with the chrome (s. 230), so pulling a piece out raises
    // it and installing one lowers it — the current value follows either way.
    humanityCurrent: Math.max(
      HUMANITY_MIN,
      Math.min(data.humanityCurrent, humanityMaxWith(data.stats, data.cyberware)),
    ),
    ...armed,
    weapons: stashed.weapons,
    // Etap 79e2: dek „wbudowany” we wszczep, którego w ciele już nie ma, to
    // zwykły podpięty dek — zawartość gniazd zostaje (niszczy go tylko
    // wyjęcie u Medyka, `cpredDestroyBuiltInDeck`).
    cyberdeck:
      data.cyberdeck?.builtIn && !data.cyberware.some((row) => row.id === data.cyberdeck?.builtIn)
        ? (({ builtIn: _gone, ...deck }) => deck)(data.cyberdeck)
        : data.cyberdeck,
    // Ablation can never leave a piece of armor above its undamaged SP.
    // Etap 71c0: pełne OB bez trwającej łaty to „zupełna naprawa” (s. 147) —
    // ślad zużytej Prowizorki schodzi tu, przy każdym zapisie i odczycie.
    // Etap 79e2: tarcze z ręki (Wysuwana tarcza) zgodne z ciałem — `chromeshield.ts`.
    // Etap 79g1: pancerz z chromu (głowa i korpus) — `chromeplating.ts`.
    armor: cpredWithChromePlating({
      cyberware: data.cyberware,
      armor: cpredWithChromeShields(data),
    }).map((row) => cpredSettledArmorRow(row)),
    gear: stashed.gear,
    // RAW: the Death Save modifiers accumulate „dopóki nie zostaniesz
    // ustabilizowany" — a single regained HP wipes the counter.
    deathSaves: hpCurrent >= 1 ? 0 : Math.min(data.deathSaves, DEATH_SAVES_MAX),
    deathSaveHits: hpCurrent >= 1 ? 0 : Math.min(data.deathSaveHits, DEATH_SAVES_MAX),
    // Komplet PW kończy proces naturalnego leczenia — niezależnie od drogi
    // (dzień odpoczynku, leczenie w klinice, wpis ręką MG). Bez tego karta
    // zdrowej postaci dalej pokazywała panel „Rekonwalescencja".
    recovery:
      data.recovery.stabilized && hpCurrent >= cpredSheetHpMax(data)
        ? { ...data.recovery, stabilized: false }
        : data.recovery,
    // Etap 59b: trucizna schodzi z ostrza, którego już nie ma (oddane, sprzedane).
    // Etap 79e1: także z cyberbroni po wyjętym wszczepie — stąd lista po normalizacji.
    chems: data.chems.coatings.every((row) => armed.weapons.some((w) => w.id === row.weaponRowId))
      ? data.chems
      : {
          ...data.chems,
          coatings: data.chems.coatings.filter((row) =>
            armed.weapons.some((w) => w.id === row.weaponRowId),
          ),
        },
  };
}

/**
 * Applies a validated patch onto the stored data (top-level keys replace) and
 * re-clamps the dependent pools.
 */
export function mergeCharacterData(
  current: CpredCharacterData,
  patch: Partial<CpredCharacterData>,
): CpredCharacterData {
  return normalizeCharacterData({ ...current, ...patch, schemaVersion: CPRED_SCHEMA_VERSION });
}

/**
 * Parses the JSON column tolerantly: valid fields are kept, anything missing
 * or malformed falls back to defaults. Old rows (or a future schema bump)
 * never take the sheet down.
 */
export function parseCharacterData(raw: unknown, registry: CpredRegistry): CpredCharacterData {
  const defaults = createDefaultCharacterData();
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return defaults;
    }
  }
  // Tolerant: keep whatever validated, default the rest (issues are dropped).
  const { patch } = collectCharacterDataPatch(parsed, registry);
  const merged = mergeCharacterData(defaults, patch);
  // Etap 71g1 (D2): karta zapisana przed wyborem środka nie ma pola — jej
  // punkty dostają środki z kolejności tabeli (jak do dziś), a nie pustą listę
  // z wartości domyślnych, która zabrałaby Medykowi dostęp.
  if (typeof parsed === 'object' && parsed !== null && !('pharmaPicks' in parsed)) {
    return { ...merged, pharmaPicks: cpredLegacyPharmaPicks(merged.medicine.pharma ?? 0) };
  }
  return merged;
}
