import type {
  CompendiumEntry,
  CompendiumRegistry,
  CpredAttachmentProfile,
  CpredCharacterData,
  CpredScopeSight,
  CpredWeaponRow,
  ResolvedWeapon,
} from '@vtt/shared';
import {
  attachmentProfilesOf,
  attachmentSights,
  cpredDrawnWeapons,
  cpredGrenadesOutsideHands,
  cpredRowWeapon,
  fittedAttachmentsFor,
  isWeaponEntry,
  resolveWeapon,
} from '@vtt/shared';

/**
 * Celowniki do ciemności na broni w rękach NPC-a (etap 86) — katalog dla
 * miejsc, które mają tylko bazę albo rejestr karty.
 *
 * Postać gracza włącza celownik zdarzeniem `vision:mode`, które stawia flagę na
 * wierszu broni, więc jej zmysły czyta się bez katalogu. NPC włącza optykę sam:
 * jego broń flagi nie ma i trzeba zajrzeć do kompendium — a widzenie
 * (`loadVisionContext`) i widok figury (`toLinkedSheet`) kompendium nie znają.
 * Dlatego start serwera wiąże katalog z oboma kluczami (`bindScopeCatalog`),
 * zamiast dokładać parametr do kilkudziesięciu wywołań.
 */
export class ScopeCatalog {
  private readonly baseProfiles: CpredAttachmentProfile[];
  /** Wpisy własne kampanii z ostatniego odczytu widzenia (`remember`). */
  private readonly custom = new Map<
    string,
    { entries: ReadonlyMap<string, CompendiumEntry>; profiles: CpredAttachmentProfile[] }
  >();

  constructor(private readonly compendium: CompendiumRegistry) {
    this.baseProfiles = attachmentProfilesOf(compendium.entries);
  }

  /** Wpisy MG wygrywają z plikami, jak w `buildCompendiumSync`. */
  remember(campaignId: string, entries: readonly CompendiumEntry[]): void {
    this.custom.set(campaignId, {
      entries: new Map(entries.map((entry) => [entry.id, entry])),
      // `fittedAttachmentsFor` bierze ostatni wpis o danym id.
      profiles: [...this.baseProfiles, ...attachmentProfilesOf(entries)],
    });
  }

  /** Tryby celowników broni w rękach — z surowego JSON-u karty. */
  sightsOf(campaignId: string, data: string): CpredScopeSight[] {
    const sheet = readWeaponsInHand(data);
    if (!sheet) return [];
    const custom = this.custom.get(campaignId);
    const resolve = (row: CpredWeaponRow): ResolvedWeapon | null => {
      if (!row.compendiumId) return null;
      const entry =
        custom?.entries.get(row.compendiumId) ?? this.compendium.entryById.get(row.compendiumId);
      if (!entry || !isWeaponEntry(entry)) return null;
      return cpredRowWeapon(
        resolveWeapon(entry, { weaponTypeById: this.compendium.weaponTypeById }),
        row,
      );
    };
    const sights = cpredDrawnWeapons(sheet, cpredGrenadesOutsideHands(resolve)).flatMap((row) =>
      attachmentSights(
        fittedAttachmentsFor(
          row.attachmentIds,
          custom?.profiles ?? this.baseProfiles,
          resolve(row),
        ),
      ),
    );
    return [...new Set(sights)];
  }
}

/** Broń i ręce z karty; `null` — karta zepsuta, bez broni albo pojemnik. */
function readWeaponsInHand(
  data: string,
): Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> | null {
  let raw: { weapons?: unknown; drawnWeaponRowIds?: unknown; container?: unknown } | null;
  try {
    raw = JSON.parse(data) as typeof raw;
  } catch {
    return null;
  }
  if (!raw || raw.container || !Array.isArray(raw.weapons)) return null;
  const weapons = (raw.weapons as unknown[]).filter(
    (row): row is CpredWeaponRow =>
      typeof row === 'object' &&
      row !== null &&
      typeof (row as { id?: unknown }).id === 'string' &&
      typeof (row as { name?: unknown }).name === 'string',
  );
  if (weapons.length === 0) return null;
  const hands = raw.drawnWeaponRowIds;
  return {
    weapons,
    ...(Array.isArray(hands) && hands.every((id) => typeof id === 'string')
      ? { drawnWeaponRowIds: hands as string[] }
      : {}),
  };
}

const catalogs = new WeakMap<object, ScopeCatalog>();

/** Start serwera: baza i rejestr karty dostają ten sam katalog. */
export function bindScopeCatalog(keys: readonly object[], compendium: CompendiumRegistry): void {
  const catalog = new ScopeCatalog(compendium);
  for (const key of keys) catalogs.set(key, catalog);
}

/** Katalog związany z tą bazą albo rejestrem; brak — celowników nikt nie zna. */
export function scopeCatalogOf(key: object): ScopeCatalog | null {
  return catalogs.get(key) ?? null;
}
