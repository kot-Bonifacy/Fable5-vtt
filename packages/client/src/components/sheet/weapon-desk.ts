import {
  type CpredAttachmentProfile,
  type CpredAttackMode,
  type CpredCharacterData,
  type CpredWeaponRow,
  type ResolvedWeapon,
  cpredAmmoStockCount,
  cpredStockAmmoId,
  cpredWeaponAmmoCounted,
  loadedAmmoFor,
  isAmmoEntry,
  attachmentProfilesOf,
  fittedAttachmentsFor,
  resolveAttachmentWeapon,
  isWeaponEntry,
  resolveWeapon,
  cpredDrawnWeapons,
  cpredGrenadesOutsideHands,
  toAmmoProfile,
  cpredIsBareHandsRow,
  cpredChromeWeaponSiteOf,
  cpredChromeCarrierSpec,
  cpredChromeWeaponReady,
  cpredRowWeapon,
} from '@vtt/shared';
import { useAttackStore } from '../../stores/attackStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import type { TabProps } from './tab-props.js';

/** Część ekwipunku, którą rysuje pas broni (03.11.2026): ręce albo plecak. */
export type WeaponScope = 'hands' | 'pack';

/**
 * Broń jednej karty i to, co się z nią robi: liczby z katalogu, zapas naboi,
 * ręce, celownik. Pas liczy to raz, a wiersze i ich komórki dostają gotowe.
 */
export function useWeaponDesk(
  character: CharacterSheetView,
  data: CpredCharacterData,
  saveData: TabProps['saveData'],
) {
  const entries = useCompendiumStore((s) => s.entries);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const tokens = useTokenStore((s) => s.tokens);

  /** Sztuki rodzaju z magazynka w zapasie; null — broń „bez dna” (23.10) albo bez kalibru. */
  function stockOf(
    row: { ammoId?: string },
    weapon: ResolvedWeapon | null,
    printedCalibre = '',
  ): number | null {
    const calibre = weapon?.ammoType ?? printedCalibre;
    if (!calibre || !cpredWeaponAmmoCounted(weapon)) return null;
    const loaded = loadedAmmoFor(row, weapon, (id) => {
      const entry = entries[id];
      return entry && isAmmoEntry(entry) ? toAmmoProfile(entry) : null;
    });
    return cpredAmmoStockCount(data.gear, { calibre, ammoId: cpredStockAmmoId(loaded) });
  }
  /** Catalogue stats of a row, or null for a hand-typed weapon. */
  function resolvedOf(row: CpredWeaponRow): ResolvedWeapon | null {
    const entry = row.compendiumId ? entries[row.compendiumId] : undefined;
    if (!entry || !isWeaponEntry(entry)) return null;
    // Etap 71d1: gniazdo i jakość z Ulepszania Technika — tak, jak liczy serwer.
    // Etap 79e1: cyberbroń jednoręczna, ukryta, w jakości z tabeli.
    return cpredRowWeapon(
      resolveWeapon(entry, { weaponTypeById: new Map(Object.entries(weaponTypeById)) }),
      row,
    );
  }

  /**
   * Co ta postać ma w rękach (etap 41) — najwyżej jedną broń (29.10.2026).
   *
   * Czytane przez `cpredDrawnWeapons`, a nie wprost z pola, bo tam mieszka
   * reguła domyślna: karta, przy której nikt nigdy nie dobył ani nie schował
   * broni, **trzyma pierwszą z listy**. Bijatyka, Sztuki walki i granaty stoją
   * poza limitem — nie mają guzików rąk wcale.
   */
  const outsideHands = cpredGrenadesOutsideHands(resolvedOf);
  const inHands = cpredDrawnWeapons(data, outsideHands).map((row) => row.id);

  function updateRow(rowId: string, patch: Partial<CpredWeaponRow>) {
    saveData(
      { weapons: data.weapons.map((row) => (row.id === rowId ? { ...row, ...patch } : row)) },
      'weapons',
    );
  }

  /**
   * Broń, którą ktoś doczepił do tego wiersza (etap 31) — bagnet, podwieszany
   * granatnik, podwieszana strzelba.
   *
   * Rozwiązywana z katalogu za każdym razem, a nie kopiowana na kartę: tabela
   * zasięgów granatnika należy do granatnika, więc MG poprawiający ją w jednym
   * miejscu poprawia ją wszystkim.
   */
  function secondaryRowsOf(
    row: CpredWeaponRow,
  ): { attachment: CpredAttachmentProfile; weapon: ResolvedWeapon }[] {
    const catalogue = attachmentProfilesOf(Object.values(entries));
    const types = new Map(Object.entries(weaponTypeById));
    const rows: { attachment: CpredAttachmentProfile; weapon: ResolvedWeapon }[] = [];
    for (const attachment of fittedAttachmentsFor(row.attachmentIds, catalogue, resolvedOf(row))) {
      const weapon = resolveAttachmentWeapon(attachment, { weaponTypeById: types });
      if (weapon) rows.push({ attachment, weapon });
    }
    return rows;
  }

  /** Draws (or hides) this weapon's DV bands around the character's token. */
  function showRangeRings(row: CpredWeaponRow, resolved: ResolvedWeapon) {
    const own = Object.values(tokens).find((token) => token.characterId === character.id);
    if (!own || !resolved.rangeDv) return;
    useAttackStore.getState().toggleOverlay({
      tokenId: own.id,
      weaponName: row.name,
      rangeDv: resolved.rangeDv,
      autofire: false,
    });
  }

  /**
   * Arms the map: the next click on a token fires this weapon.
   *
   * Since stage 31 „this weapon" may be the thing bolted under the barrel —
   * `firedWith` is then the bayonet or the underbarrel, and everything the
   * crosshair says about the shot (its name, whether it is melee) comes off
   * that weapon rather than off the rifle carrying it.
   */
  function aim(
    row: CpredWeaponRow,
    mode: CpredAttackMode,
    resolved: ResolvedWeapon | null,
    firedWith?: { attachment: CpredAttachmentProfile; resolved: ResolvedWeapon },
  ) {
    const own = Object.values(tokens).find((token) => token.characterId === character.id);
    useAttackStore.getState().arm({
      characterId: character.id,
      characterName: character.name,
      ...(own ? { attackerTokenId: own.id } : {}),
      weaponRowId: row.id,
      weaponName: firedWith ? `${row.name} · ${firedWith.attachment.name}` : row.name,
      mode,
      modifier: 0,
      melee: (firedWith ? firedWith.resolved : resolved)?.melee ?? false,
      ...(firedWith
        ? { attachmentId: firedWith.attachment.id, attachmentName: firedWith.attachment.name }
        : {}),
    });
  }

  return {
    character,
    data,
    saveData,
    outsideHands,
    inHands,
    stockOf,
    resolvedOf,
    secondaryRowsOf,
    updateRow,
    showRangeRings,
    aim,
  };
}

export type WeaponDesk = ReturnType<typeof useWeaponDesk>;

/** Wiersz broni z tym, co o nim wiadomo — wspólne dla jego komórek. */
export function weaponRowFacts(desk: WeaponDesk, row: CpredWeaponRow) {
  const resolved = desk.resolvedOf(row);
  const tracksAmmo = row.ammoMax > 0;
  // Etap 47b: Bijatyka (i Sztuki walki) z urzędu — nie przedmiot, więc
  // bez pól do wpisania, uchwytu „na mapę”, dodatków i kosza.
  const innate = cpredIsBareHandsRow(row);
  // Etap 79e1: cyberbroń z wszczepu — nie przedmiot (bez uchwytu „na
  // mapę”, dodatków i kosza), ale z uwagami gracza i Ulepszaniem.
  // Etap 79e2: także broń wniesiona (Wysuwana broń) i granatnik z ręki.
  const chromeSite = cpredChromeWeaponSiteOf(row.chromeWeapon);
  const carried = cpredChromeCarrierSpec(row.chromeWeapon) !== null;
  const fixed = innate || chromeSite !== null;
  const chromeReady = !chromeSite || cpredChromeWeaponReady(desk.data, row, desk.outsideHands);
  return {
    row,
    resolved,
    tracksAmmo,
    empty: tracksAmmo && row.ammoCurrent <= 0,
    stock: desk.stockOf(row, resolved, row.ammoType),
    innate,
    chromeSite,
    carried,
    fixed,
    chromeReady,
  };
}

export type WeaponRowFacts = ReturnType<typeof weaponRowFacts>;
