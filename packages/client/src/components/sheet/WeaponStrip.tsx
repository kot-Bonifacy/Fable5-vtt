import { useState, type MouseEvent } from 'react';
import {
  type CompendiumEntry,
  type CpredAttachmentProfile,
  type CpredAttackMode,
  type CpredCharacterData,
  type CpredWeaponRow,
  type ResolvedWeapon,
  CPRED_BURST_AMMO_COST,
  CPRED_SUPPRESSIVE_RANGE_M,
  ROLE_GM,
  cpredAmmoStockCount,
  cpredStockAmmoId,
  cpredThrowsFromStock,
  cpredWeaponAmmoCounted,
  loadedAmmoFor,
  isAmmoEntry,
  attachmentProfilesOf,
  fittedAttachmentsFor,
  resolveAttachmentWeapon,
  isValidDamageNotation,
  isWeaponEntry,
  purchasedSheetRow,
  resolveWeapon,
  cpredDrawnWeapons,
  cpredGrenadesOutsideHands,
  cpredWeaponOutsideHands,
  toAmmoProfile,
  cpredIsBareHandsRow,
  cpredIsChromeWeaponRow,
  cpredChromeWeaponSiteOf,
  cpredChromeCarrierSpec,
  cpredChromeWeaponReady,
  cpredRowWeapon,
  CPRED_CHROME_HANDS_BUSY_REFUSAL,
  CPRED_CHROME_WEAPON_SITE_LABELS,
} from '@vtt/shared';
import { clearWeaponJam, drawWeapon, reloadWeapon } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useAttackStore } from '../../stores/attackStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { ItemUpgrade } from '../ItemUpgrade.js';
import { newRowId } from '../../row-id.js';
import { MapDropHandle } from '../exchange/map-drop-item.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import { NumberStepper } from '../NumberStepper.js';
import { ItemIcon, useRowIcon } from '../ItemIcons.js';
import type { TabProps } from './tab-props.js';
import type { StartRoll } from './start-roll.js';
import { useAskRemoval, latestData, RemoveItemButton } from './ask-removal.js';
import { WeaponAttachments } from './WeaponAttachments.js';
import { AmmoStockNote, AmmoPicker } from './weapon-ammo.js';
import { WeaponCatalogPicker } from './WeaponCatalogPicker.js';

/** Część ekwipunku, którą rysuje pas broni (03.11.2026): ręce albo plecak. */
type WeaponScope = 'hands' | 'pack';

/**
 * Pas broni ze strony pierwszej: `BROŃ · OBR. · AMUNICJA · LA · UWAGI`
 * (stage 16, przeprowadzka i skóra w 27b).
 *
 * Beyond editing the row it is the place combat starts from: „Atak"/„Seria"/
 * „Zapora" arm the map's crosshair, and the next click on a token loads the cup.
 * Which buttons appear follows the weapon's catalogue entry — only a weapon
 * whose type has autofire can fire a burst.
 */
export function WeaponStrip({
  character,
  data,
  saveData,
  startRoll,
  scope,
}: {
  character: CharacterSheetView;
  data: CpredCharacterData;
  saveData: TabProps['saveData'];
  startRoll: StartRoll;
  /**
   * Którą część listy broni rysuje ten pas (03.11.2026, zlecenie MG — wzór
   * z cRPG): `hands` — slot „Ręce” w sekcji „Używane” (broń dobyta i gołe
   * ręce), `pack` — „Plecak” (cała reszta, z „Dobądź”). Ta sama tabela
   * z tymi samymi czynnościami, żeby broń w rękach nie traciła ataku,
   * magazynka ani dodatków przez to, że stoi w innej sekcji.
   */
  scope: WeaponScope;
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const tokens = useTokenStore((s) => s.tokens);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const rowIcon = useRowIcon();
  const askRemoval = useAskRemoval();
  /**
   * Etap 46c: ekwipunek, z którego ta karta przeładowuje granaty i rakiety.
   * Gracz ręką tylko odejmuje (decyzja MG z 09.10), więc jego licznik
   * magazynka nie idzie w górę — napełnia go Przeładowanie.
   */
  const stockGear = data.gear;
  const handLocked = !isGm;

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
    return cpredAmmoStockCount(stockGear, { calibre, ammoId: cpredStockAmmoId(loaded) });
  }
  /**
   * Otwarty wybór broni z katalogu (naprawa 31.08): `null` — zamknięty,
   * `{ rowId: null }` — dopisuje nowy wiersz, `{ rowId }` — wiąże istniejący.
   */
  const [picking, setPicking] = useState<{ rowId: string | null } | null>(null);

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
  // Etap 79e1: cyberbroń stoi „pod ręką” jak pięść — w sekcji „Ręce”.
  const shownRows = data.weapons.filter(
    (row) =>
      (cpredIsBareHandsRow(row) || cpredIsChromeWeaponRow(row) || inHands.includes(row.id)) ===
      (scope === 'hands'),
  );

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

  /**
   * Bierze broń z katalogu — nowym wierszem albo wiążąc wiersz już wpisany.
   *
   * Do 31.08 „+ Broń" dokładała pusty wiersz z samą nazwą, a taka broń nie
   * strzelała: bez `compendiumId` planer nie ma jak dojść do typu broni, a więc
   * do tabeli zasięgów, i odmawiał zdaniem „Ta broń nie ma tabeli zasięgów".
   * Pole nazwy wyglądało przy tym jak pole z podpowiedziami, a nim nie było.
   *
   * Wiersz budujemy tym samym `purchasedSheetRow`, którym buduje go zakup
   * i „Dodaj za darmo" — łup, zakup i ręka MG mają być tym samym wierszem.
   * Wiązanie istniejącego **zostawia nazwę i uwagi** (przezwisko broni jest
   * własnością gracza), a liczby bierze z katalogu, bo to one mają się zgadzać
   * z wybranym modelem. Magazynek nie rośnie przy wiązaniu w środku walki.
   */
  function takeFromCatalogue(entry: CompendiumEntry, picked: ResolvedWeapon | null) {
    const target = picking?.rowId ?? null;
    setPicking(null);
    const built = purchasedSheetRow(entry, picked, newRowId());
    if (!built || built.list !== 'weapons') return;
    if (target === null) {
      saveData({ weapons: [...data.weapons, built.row] }, 'weapons');
      return;
    }
    const row = data.weapons.find((candidate) => candidate.id === target);
    if (!row) return;
    const magazine = built.row.ammoMax;
    updateRow(target, {
      compendiumId: entry.id,
      damage: built.row.damage,
      ammoMax: magazine,
      ammoCurrent: row.ammoMax > 0 ? Math.min(row.ammoCurrent, magazine) : magazine,
      ammoType: built.row.ammoType,
      rof: built.row.rof,
    });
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

  return (
    <div className={`cp-strip cp-weapons cp-weapons--${scope}`}>
      {scope === 'hands' && inHands.length === 0 && (
        <p className="cp-loadout-empty" data-testid="hands-empty">
          Puste ręce — broń dobywa się z plecaka niżej (bez Akcji, póki ręce są wolne).
        </p>
      )}
      {scope === 'pack' && shownRows.length === 0 && (
        <p className="cp-loadout-empty">W plecaku nie ma broni.</p>
      )}
      {shownRows.length > 0 && (
        <table className="cp-table weapon-table">
          <thead>
            {/* Nagłówki dokładnie z wydruku; „Atak" i kosz to nasze dwie kolumny
              więcej — karta papierowa nie ma czym strzelać. */}
            <tr>
              <th>Broń</th>
              <th style={{ width: '5.5rem' }}>Obr.</th>
              <th style={{ width: '7rem' }}>Amunicja</th>
              <th style={{ width: '3.5rem' }}>LA</th>
              <th>Uwagi</th>
              <th className="weapon-actions-head">Atak</th>
              <th style={{ width: '2rem' }} />
            </tr>
          </thead>
          <tbody>
            {shownRows.flatMap((row) => {
              const resolved = resolvedOf(row);
              const tracksAmmo = row.ammoMax > 0;
              const empty = tracksAmmo && row.ammoCurrent <= 0;
              const stock = stockOf(row, resolved, row.ammoType);
              const throwsFromStock = cpredThrowsFromStock(row, resolved);
              // Etap 47b: Bijatyka (i Sztuki walki) z urzędu — nie przedmiot, więc
              // bez pól do wpisania, uchwytu „na mapę”, dodatków i kosza.
              const innate = cpredIsBareHandsRow(row);
              // Etap 79e1: cyberbroń z wszczepu — nie przedmiot (bez uchwytu „na
              // mapę”, dodatków i kosza), ale z uwagami gracza i Ulepszaniem.
              // Etap 79e2: także broń wniesiona (Wysuwana broń) i granatnik z ręki.
              const chromeSite = cpredChromeWeaponSiteOf(row.chromeWeapon);
              const carried = cpredChromeCarrierSpec(row.chromeWeapon) !== null;
              const fixed = innate || chromeSite !== null;
              const chromeReady = !chromeSite || cpredChromeWeaponReady(data, row, outsideHands);
              return [
                <tr key={row.id} className={fixed ? 'weapon-innate' : undefined}>
                  <td>
                    <span className="item-name-cell">
                      {fixed ? (
                        <>
                          <ItemIcon icon={rowIcon('weapons', row)} />
                          <span
                            className="weapon-innate-name"
                            title={
                              carried
                                ? 'Broń wbudowana w cyberrękę — wysuwa się bez Akcji, ukrywa bez Testu. Wraca do Wyposażenia, gdy Medyk wyjmie wszczep.'
                                : chromeSite
                                  ? 'Cyberbroń z wszczepu — wysuwa się bez Akcji, ukrywa bez Testu. Nie sprzedaje się jej ani nie oddaje; wychodzi z ciała tylko u Medyka.'
                                  : 'Gołe ręce ma każda postać — tego się nie kupuje, nie oddaje ani nie traci.'
                            }
                          >
                            {row.name}
                          </span>
                        </>
                      ) : (
                        <>
                          <MapDropHandle
                            characterId={character.id}
                            source={{
                              ref: { list: 'weapons', rowId: row.id },
                              name: row.name,
                              icon: rowIcon('weapons', row),
                            }}
                          >
                            <ItemIcon icon={rowIcon('weapons', row)} />
                          </MapDropHandle>
                          <input
                            type="text"
                            maxLength={64}
                            value={row.name}
                            readOnly={!isGm}
                            {...(isGm
                              ? {}
                              : { title: 'Nazwę broni zmienia MG — przezwisko daj w uwagach.' })}
                            onChange={(e) => updateRow(row.id, { name: e.target.value })}
                          />
                        </>
                      )}
                    </span>
                    {/* Wiersz bez wpisu z katalogu nie ma tabeli zasięgów, więc
                      nie strzela. Do 31.08 mówił to dopiero planer, w chwili
                      gdy strzał już się nie udał — teraz mówi to karta. */}
                    {/* Etap 48c: wiązanie z katalogiem zmienia liczby broni, więc
                      robi je MG; gracz widzi tylko, czemu broń nie strzeli. */}
                    {!resolved && !fixed && isGm && (
                      <button
                        type="button"
                        className="small-button weapon-unbound"
                        title="Ta broń nie ma wpisu z katalogu, więc nie zna tabeli zasięgów i nie wystrzeli. Wskaż model — obrażenia, magazynek i szybkostrzelność uzupełnią się z kompendium, nazwa i uwagi zostaną."
                        onClick={() => setPicking({ rowId: row.id })}
                      >
                        ⚠ Wskaż broń z katalogu
                      </button>
                    )}
                    {!resolved && !fixed && !isGm && (
                      <span
                        className="small-button weapon-unbound"
                        title="Ta broń nie ma wpisu z katalogu, więc nie zna tabeli zasięgów i nie wystrzeli. Model wskazuje MG."
                      >
                        ⚠ Bez wpisu z katalogu
                      </span>
                    )}
                    {/* „Broń niskiej jakości … nie nadaje się do użytku"
                      (s. 244). Guzik, a nie sam chip: usterkę usuwa się Akcją
                      i bez Testu, więc karta ma umieć to, co pasek akcji —
                      inaczej gracz, który patrzy na kartę, widzi wyłącznie
                      zdanie o tym, że broń nie działa. */}
                    {row.jammed === true && (
                      <button
                        type="button"
                        className="small-button weapon-jammed"
                        title="Broń niskiej jakości zacięła się po Krytycznej Porażce. Usunięcie usterki kosztuje Akcję i nie wymaga Testu."
                        onClick={() => clearWeaponJam(character.id, row.id)}
                      >
                        ⚠ Zacięta — usuń usterkę
                      </button>
                    )}
                    {/* Etap 41: co jest w rękach, a co w ekwipunku.
                      Guzik, a nie plakietka, bo to jest **czynność** z ceną
                      z podręcznika (s. 168): dobycie za darmo, schowanie za
                      Akcję. Od 29.10.2026 w rękach jest jedna broń, więc
                      dobycie przy pełnej ręce jest zamianą za Akcję. Pięść
                      jest zawsze pod ręką — bez guzików. Od 03.11.2026 o tym,
                      że broń jest w rękach, mówi sekcja („Używane” → „Ręce”),
                      a nie plakietka przy wierszu. */}
                    {innate ? null : chromeSite ? (
                      <span
                        className="weapon-ready-badge"
                        title={
                          chromeReady
                            ? 'Cyberbroń jest zawsze pod ręką — nie trzeba jej dobywać.'
                            : CPRED_CHROME_HANDS_BUSY_REFUSAL
                        }
                      >
                        {chromeReady ? CPRED_CHROME_WEAPON_SITE_LABELS[chromeSite] : 'ręce zajęte'}
                      </span>
                    ) : scope === 'hands' ? (
                      <span className="weapon-hands">
                        <button
                          type="button"
                          className="small-button"
                          title="Broń wraca do plecaka. Schowanie do kabury zabiera Akcję (s. 168)."
                          onClick={() => drawWeapon(character.id, row.id, 'holster')}
                        >
                          Schowaj
                        </button>
                        <button
                          type="button"
                          className="small-button"
                          title="Upuszczenie trzymanej broni nie wymaga Akcji (s. 168)."
                          onClick={() => drawWeapon(character.id, row.id, 'drop')}
                        >
                          Upuść
                        </button>
                      </span>
                    ) : cpredWeaponOutsideHands(row, outsideHands) ? (
                      <span
                        className="weapon-ready-badge"
                        title="Granat ręczny rzuca się prosto z oporządzenia — nie trzeba go dobywać i nie zajmuje rąk."
                      >
                        pod ręką
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="small-button weapon-draw"
                        title={
                          inHands.length > 0
                            ? 'Bierzesz tę broń do rąk, a ta z rąk wraca do plecaka — zamiana kosztuje Akcję.'
                            : 'Sięgnięcie wolną ręką po łatwo dostępną broń nie wymaga Akcji (s. 168).'
                        }
                        onClick={() => drawWeapon(character.id, row.id, 'draw')}
                      >
                        Dobądź
                      </button>
                    )}
                    {/* Etap 31: trzy gniazda i to, co w nich siedzi. Etap 79e2:
                      także broń z ręki (dodatki na stałe) i granatnik (smartgun). */}
                    {!innate && (
                      <WeaponAttachments
                        characterId={character.id}
                        row={row}
                        resolved={resolved}
                        gear={data.gear}
                      />
                    )}
                    {/* Etap 71d1: Ulepszanie Technika — plakietka, u MG menu. */}
                    {!innate && (
                      <ItemUpgrade<CpredWeaponRow>
                        subject={{ kind: 'weapon', row, resolved }}
                        onStamp={(stamp) =>
                          saveData(
                            { weapons: stamp(latestData(character.id, data).weapons) },
                            'weapons',
                          )
                        }
                      />
                    )}
                  </td>
                  <td>
                    {fixed ? (
                      <span
                        title={
                          innate
                            ? 'Obrażenia gołych rąk zależą od Budowy Ciała (s. 176).'
                            : carried
                              ? 'Obrażenia broni wbudowanej w rękę — takie, jakie miała w Wyposażeniu.'
                              : 'Obrażenia cyberbroni idą z opisu wszczepu.'
                        }
                      >
                        {row.damage}
                      </span>
                    ) : (
                      <input
                        type="text"
                        maxLength={32}
                        value={row.damage}
                        readOnly={!isGm}
                        {...(isGm ? {} : { title: 'Obrażenia broni zmienia MG.' })}
                        onChange={(e) => updateRow(row.id, { damage: e.target.value })}
                      />
                    )}
                  </td>
                  <td className="weapon-ammo-cell">
                    {tracksAmmo ? (
                      <>
                        <NumberStepper
                          className={`weapon-ammo-input${empty ? ' weapon-ammo-input--empty' : ''}`}
                          min={0}
                          max={handLocked ? Math.min(row.ammoCurrent, row.ammoMax) : row.ammoMax}
                          value={Math.min(row.ammoCurrent, row.ammoMax)}
                          label={`Stan magazynka: ${row.name}`}
                          onChange={(value) => updateRow(row.id, { ammoCurrent: value })}
                        />
                        <span className="weapon-ammo-max">/{row.ammoMax}</span>
                        <button
                          type="button"
                          className="small-button small-button--icon"
                          disabled={row.ammoCurrent >= row.ammoMax || stock === 0}
                          title={
                            stock === 0
                              ? 'Brak zapasu tej amunicji w ekwipunku.'
                              : `Przeładuj do pełna${row.ammoType ? ` (${row.ammoType})` : ''}`
                          }
                          aria-label={`Przeładuj do pełna${row.ammoType ? ` (${row.ammoType})` : ''}`}
                          onClick={() => reloadWeapon(character.id, row.id)}
                        >
                          ⟳
                        </button>
                        {stock !== null && <AmmoStockNote stock={stock} />}
                      </>
                    ) : throwsFromStock && stock !== null ? (
                      <AmmoStockNote stock={stock} />
                    ) : (
                      <span className="weapon-ammo-none" title="Ta broń nie liczy amunicji">
                        —
                      </span>
                    )}
                    <AmmoPicker
                      characterId={character.id}
                      row={row}
                      resolved={resolved}
                      stockGear={stockGear}
                    />
                  </td>
                  <td>
                    {fixed ? (
                      row.rof
                    ) : (
                      <input
                        type="text"
                        maxLength={32}
                        value={row.rof}
                        readOnly={!isGm}
                        {...(isGm ? {} : { title: 'Szybkostrzelność broni zmienia MG.' })}
                        onChange={(e) => updateRow(row.id, { rof: e.target.value })}
                      />
                    )}
                  </td>
                  <td>
                    {innate ? (
                      <span className="weapon-innate-note">{row.notes}</span>
                    ) : (
                      <input
                        type="text"
                        maxLength={200}
                        value={row.notes}
                        onChange={(e) => updateRow(row.id, { notes: e.target.value })}
                      />
                    )}
                  </td>
                  <td className="weapon-actions">
                    <div className="weapon-actions-row">
                      <button
                        type="button"
                        className="small-button"
                        disabled={empty || !resolved || !chromeReady}
                        title={
                          !resolved
                            ? 'Ta broń nie ma wpisu z katalogu — wskaż model, żeby poznała tabelę zasięgów'
                            : !chromeReady
                              ? CPRED_CHROME_HANDS_BUSY_REFUSAL
                              : empty
                                ? 'Pusty magazynek — przeładuj'
                                : resolved.melee
                                  ? 'Atak wręcz — wskaż cel na mapie (do 2 m)'
                                  : 'Atak — wskaż cel na mapie'
                        }
                        onClick={() => aim(row, 'single', resolved)}
                      >
                        Atak
                      </button>
                      {resolved?.autofire && (
                        <button
                          type="button"
                          className="small-button"
                          disabled={row.ammoCurrent < CPRED_BURST_AMMO_COST}
                          title={`Ogień ciągły — ${CPRED_BURST_AMMO_COST} naboi, obrażenia 2k6 × przerzut (do ×${resolved.autofire.max})`}
                          onClick={() => aim(row, 'autofire', resolved)}
                        >
                          Seria
                        </button>
                      )}
                      {resolved?.suppressive && (
                        <button
                          type="button"
                          className="small-button"
                          disabled={row.ammoCurrent < CPRED_BURST_AMMO_COST}
                          title={`Ogień zaporowy — ${CPRED_BURST_AMMO_COST} naboi, testy SW u wszystkich w ${CPRED_SUPPRESSIVE_RANGE_M} m`}
                          onClick={() => aim(row, 'suppressive', resolved)}
                        >
                          Zapora
                        </button>
                      )}
                      {/* Pierścienie PT to podpowiedź MG — gracz ich nie widzi (11.10.2026). */}
                      {isGm && resolved?.rangeDv && (
                        <button
                          type="button"
                          className="small-button small-button--icon"
                          title="Pokaż na 10 s pierścienie przedziałów PT wokół swojego tokenu (kliknij ponownie, by schować wcześniej)"
                          aria-label="Pokaż na 10 s pierścienie przedziałów PT wokół swojego tokenu (kliknij ponownie, by schować wcześniej)"
                          onClick={() => showRangeRings(row, resolved)}
                        >
                          ◎
                        </button>
                      )}
                      <button
                        type="button"
                        className="small-button"
                        disabled={!isValidDamageNotation(row.damage)}
                        title={
                          isValidDamageNotation(row.damage)
                            ? 'Sam rzut na obrażenia, bez testu trafienia (Shift — bez okna)'
                            : 'Uzupełnij obrażenia notacją kości, np. 3k6'
                        }
                        onClick={(event: MouseEvent) =>
                          startRoll({ kind: 'damage', weaponRowId: row.id }, event.shiftKey)
                        }
                      >
                        OBR.
                      </button>
                    </div>
                  </td>
                  <td className="cp-remove-cell">
                    {!fixed && (
                      <RemoveItemButton
                        label={`Usuń: ${row.name}`}
                        onClick={() =>
                          askRemoval(row.name, () =>
                            saveData(
                              {
                                weapons: latestData(character.id, data).weapons.filter(
                                  (r) => r.id !== row.id,
                                ),
                              },
                              'weapons',
                            ),
                          )
                        }
                      />
                    )}
                  </td>
                </tr>,
                // Etap 31: bagnet i broń podwieszana to ta sama sztuka żelastwa,
                // ale drugi sposób zrobienia komuś krzywdy — więc drugi wiersz
                // pod tym samym wierszem, a nie druga pozycja na liście broni.
                ...secondaryRowsOf(row).map(({ attachment, weapon }) => (
                  <tr key={`${row.id}:${attachment.id}`} className="weapon-secondary">
                    <td>
                      <span className="weapon-secondary-name">↳ {attachment.name}</span>
                    </td>
                    <td>{weapon.damage}</td>
                    <td className="weapon-ammo-cell">
                      {(weapon.magazine ?? 0) > 0 ? (
                        <>
                          <span className="weapon-ammo-max">
                            {row.attachmentAmmo?.[attachment.id] ?? weapon.magazine}/
                            {weapon.magazine}
                          </span>
                          <button
                            type="button"
                            className="small-button small-button--icon"
                            disabled={
                              (row.attachmentAmmo?.[attachment.id] ?? weapon.magazine ?? 0) >=
                                (weapon.magazine ?? 0) ||
                              stockOf(
                                row.attachmentAmmoId?.[attachment.id]
                                  ? { ammoId: row.attachmentAmmoId[attachment.id] }
                                  : {},
                                weapon,
                              ) === 0
                            }
                            title="Przeładuj podwieszaną broń — własny magazynek, ta sama Akcja"
                            aria-label={`Przeładuj: ${attachment.name}`}
                            onClick={() =>
                              reloadWeapon(
                                character.id,
                                row.id,
                                undefined,
                                undefined,
                                attachment.id,
                              )
                            }
                          >
                            ⟳
                          </button>
                        </>
                      ) : (
                        <span className="weapon-ammo-none" title="Ta broń nie liczy amunicji">
                          —
                        </span>
                      )}
                      {/* Ten sam wybór naboju, co w wierszu głównym (02.09) —
                        bez niego z granatnika podwieszanego nie dało się
                        wystrzelić dymu ani gazu, choć katalog je oferuje. */}
                      <AmmoPicker
                        characterId={character.id}
                        row={row}
                        resolved={weapon}
                        attachment={{ id: attachment.id, name: attachment.name }}
                        stockGear={stockGear}
                      />
                    </td>
                    <td>{weapon.rof}</td>
                    <td className="weapon-secondary-note">
                      {weapon.melee ? 'broń biała — do 2 m' : (weapon.typeName ?? '')}
                    </td>
                    <td className="weapon-actions">
                      <div className="weapon-actions-row">
                        <button
                          type="button"
                          className="small-button"
                          disabled={
                            (weapon.magazine ?? 0) > 0 &&
                            (row.attachmentAmmo?.[attachment.id] ?? 0) <= 0
                          }
                          title={
                            weapon.melee
                              ? 'Atak wręcz — wskaż cel na mapie (do 2 m)'
                              : 'Atak podwieszaną bronią — wskaż cel na mapie'
                          }
                          onClick={() =>
                            aim(row, 'single', resolved, { attachment, resolved: weapon })
                          }
                        >
                          Atak
                        </button>
                      </div>
                    </td>
                    <td />
                  </tr>
                )),
              ];
            })}
          </tbody>
        </table>
      )}
      {/* Etap 48c (decyzja MG z 10.10): broń przychodzi graczowi z zakupu,
          wymiany, łupu, kreatora i od MG — „+ Broń z katalogu” to skrót MG
          (to samo co „Dodaj za darmo” w Kompendium). Nowa broń trafia do
          plecaka, więc guzik stoi tam (03.11.2026). */}
      {isGm && scope === 'pack' && (
        <button
          type="button"
          className="cp-add"
          title="Broń bierze się z katalogu — stamtąd przychodzi tabela zasięgów, bez której nic nie wystrzeli. Za darmo, jak „Dodaj za darmo” w Kompendium."
          onClick={() => setPicking({ rowId: null })}
        >
          + Broń z katalogu
        </button>
      )}
      {picking && (
        <WeaponCatalogPicker
          binding={picking.rowId !== null}
          onPick={takeFromCatalogue}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
