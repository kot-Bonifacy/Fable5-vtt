import { useMemo, useState } from 'react';
import type { CompendiumEntry, CyberwareSurgeon } from '@vtt/shared';
import {
  CPRED_CHROME_BLOCK_MESSAGES,
  cpredChromeBuiltInFor,
  cpredChromeLabourPrice,
  cpredRowWeapon,
  cpredIsSkillChip,
  cyberwarePlayerPlugsIn,
  cpredHaggleDiscountAt,
  CPRED_MARTIAL_ARTS_ENTRY_ID,
  cpredIsBareHandsEntry,
  isAnimalEntry,
  cpredHasHoodedArmor,
  cpredHoodedArmorSpareText,
  CYBERWARE_INSTALL_COST,
  cpredHaggledPrice,
  cpredGearRowOfEntry,
  isAmmoEntry,
  toAmmoProfile,
  CPRED_AMMO_PACK_SIZE,
  CPRED_AMMO_PACKS_MAX,
  cpredCalibreKey,
  cpredCalibreOptions,
  CYBERWARE_INSTALL_DV,
  CYBERWARE_SURGEON_SKILL_DEFAULT,
  CYBERWARE_SURGEON_SKILL_MAX,
  cpredMedicineSkillLevel,
  cyberwareAllowsSelfInstall,
  cyberwareFitsSpot,
  cyberwareSpotBodySlot,
  cyberwareSpotLabel,
  entryPrice,
  formatEddies,
  formatPurchasePrice,
  resolveWeapon,
  shopTierRefusalText,
  cpredVehicleForSale,
  cpredVehicleModelDetail,
  shopTierVerdict,
} from '@vtt/shared';
import {
  addCompendiumItemToCharacter,
  addFoundCyberwareToCharacter,
  buyCompendiumItemForCharacter,
  showItemNote,
} from '../../compendium-items.js';
import { notifyInfo, notifyRefusal } from '../../notices.js';
import { deleteCompendiumEntry, sendCyberwareAction } from '../../socket.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import {
  CHIP_IN_COMBAT_HINT,
  COMBAT_LOCKED_HINT,
  useCombatLocked,
} from '../../stores/combatStore.js';
import { shopTierContextOf, useCompendiumStore } from '../../stores/compendiumStore.js';
import { useHelpStore } from '../../stores/helpStore.js';
import { BuiltInPicker, defaultBuiltIn } from '../BuiltInPicker.js';
import { ChipSkillPicker, chipSkillsInGear, defaultChipSkill } from '../ChipSkillPicker.js';
import { ChromeFitLine, useChromeFit } from '../ChromeFit.js';
import { VehicleOffer } from '../VehicleOffer.js';
import { CompendiumUpgradeBuy } from '../VehicleWorkshop.js';
import { formatEd } from '../exchange/items.js';
import { CompendiumEntryInfo } from './EntryInfo.js';
import { useBuyTarget } from './buy-target.js';

export function EntryCard({
  entry,
  isGm,
  onBack,
}: {
  entry: CompendiumEntry;
  isGm: boolean;
  onBack: () => void;
}) {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const entriesById = useCompendiumStore((s) => s.entries);
  const characters = useCharacterStore((s) => s.characters);
  const order = useCharacterStore((s) => s.order);
  const edit = useCompendiumStore((s) => s.edit);
  // Etap 46a: „Zakupy z katalogu: tylko u handlarzy” — gracz kupuje przy
  // ladzie. „Zainstaluj” i „Dodaj za darmo” MG działają bez zmian.
  const catalogClosed = useCompendiumStore((s) => s.catalogShopping === 'merchants') && !isGm;
  // 21.10.2026: w walce gracz nie kupuje i nie wszczepia.
  const inCombat = useCombatLocked();
  const setTargetId = useCompendiumStore((s) => s.setBuyTarget);
  const buyTarget = useBuyTarget();
  const [confirming, setConfirming] = useState(false);
  // Etap 78b: „Kup mimo to” czeka na drugie kliknięcie dla **tego** wpisu
  // i **tej** postaci — przejście do innego wpisu (karta zostaje tym samym
  // komponentem) albo zmiana postaci rozbraja go bez efektu.
  const [armedFor, setArmedFor] = useState<string | null>(null);
  // Kto operuje (s. 226). Puste to u MG „Bez Testu montażu", a u gracza
  // „jeszcze nie wybrano" — od 24.10 gracz wszczepia tylko z Testem.
  const [surgeonId, setSurgeonId] = useState('');
  const [ripperdocSkill, setRipperdocSkill] = useState(CYBERWARE_SURGEON_SKILL_DEFAULT);

  const resolved = useMemo(
    () =>
      entry.category === 'weapon'
        ? resolveWeapon(entry, { weaponTypeById: new Map(Object.entries(weaponTypeById)) })
        : null,
    [entry, weaponTypeById],
  );

  // Etap 83c2: pies nie kupuje (nie ma portfela) — nie stoi na liście „dla kogo”.
  const targets = order
    .map((id) => characters[id])
    .filter((c): c is NonNullable<typeof c> => c !== undefined && !c.data.creature);
  // Etap 76c: montaż z „+" ma postać i miejsce z góry — wybór postaci znika.
  const installTarget = useCompendiumStore((s) => s.installTarget);
  const spotTarget =
    installTarget &&
    entry.category === 'cyberware' &&
    targets.some((c) => c.id === installTarget.characterId) &&
    cyberwareFitsSpot(entry, installTarget.spot)
      ? installTarget
      : null;
  const bodySlot = spotTarget ? cyberwareSpotBodySlot(spotTarget.spot) : undefined;
  // Bez wyboru — karta na wierzchu, nie pierwsza postać drużyny (`useBuyTarget`).
  const target = spotTarget?.characterId || buyTarget?.id || '';
  const targetName = characters[target]?.name ?? '';
  const fit = useChromeFit(target)(entry);
  // MG kupuje bez potwierdzenia (decyzja MG 1 z 04.12); gracz — tylko przy
  // braku podstawy (decyzja 5).
  const confirmBuy = !isGm && fit?.confirm === true;
  const armKey = `${entry.id}|${target}`;
  const armed = confirmBuy && armedFor === armKey;
  // Etap 48c: „Znaleziony — montaż” tylko z wiersza Wyposażenia wybranej postaci.
  const foundInGear =
    entry.category === 'cyberware' &&
    cpredGearRowOfEntry(characters[target]?.data.gear ?? [], entry.id) !== undefined;
  // MG 13.12: sztuka z opłaconym montażem — „Znaleziony — montaż” MG bierze ją pierwszą, za 0 ed.
  const fittingPaid = (characters[target]?.data.gear ?? []).some(
    (row) => row.compendiumId === entry.id && !row.dirty && row.fittingPaid === true,
  );
  // Etap 77b: gracz nie wszczepia chromu z Kompendium — kupuje go do
  // Wyposażenia, a wszczepia Medyk z Chirurgią przy figurze. Wyjątek (decyzja
  // MG z 03.12): czip „Bez operacji” wkłada sam, z Wyposażenia.
  const playerChip = !isGm && entry.category === 'cyberware' && cyberwarePlayerPlugsIn(entry);
  // Etap 79d2 (B8, #95): Czip Umiejętności — Umiejętność przed zapłatą UC.
  const skillChip = entry.category === 'cyberware' && cpredIsSkillChip(entry);
  const gearChips = skillChip
    ? chipSkillsInGear(characters[target]?.data.gear ?? [], entry.id)
    : null;
  const [chipSkillPick, setChipSkillPick] = useState<{ key: string; skillId: string } | null>(null);
  const chipKey = `${entry.id}|${target}`;
  const chipSkill =
    chipSkillPick?.key === chipKey
      ? chipSkillPick.skillId
      : gearChips
        ? defaultChipSkill(gearChips)
        : '';
  const chipSkillMissing = skillChip && !isGm && chipSkill === '';
  // Etap 79e2 (G3a, REK-03): broń albo dek, które wszczep wbudowuje w rękę —
  // obowiązkowe także u MG (decyzja z 05.12), wybór przed montażem.
  const targetData = characters[target]?.data;
  const builtInChoice = useMemo(() => {
    if (!isGm || entry.category !== 'cyberware' || !targetData) return null;
    const types = new Map(Object.entries(weaponTypeById));
    const entryOf = (id: string) => entriesById[id];
    return cpredChromeBuiltInFor(targetData, entry, {
      entryOf,
      resolveWeaponRow: (row) => {
        const weaponEntry = row.compendiumId ? entryOf(row.compendiumId) : undefined;
        return weaponEntry?.category === 'weapon'
          ? cpredRowWeapon(resolveWeapon(weaponEntry, { weaponTypeById: types }), row)
          : null;
      },
    });
  }, [isGm, entry, targetData, weaponTypeById, entriesById]);
  const [builtInPick, setBuiltInPick] = useState<{ key: string; id: string } | null>(null);
  const builtIn =
    builtInPick?.key === chipKey ? builtInPick.id : defaultBuiltIn(builtInChoice ?? undefined);

  // Stage 23b: a band is a price („50 ed (Drogie)" and „(Drogie)" cost the
  // same), so an entry priced only by its band is still buyable.
  const price = entryPrice(entry);
  const priceLabel = formatPurchasePrice(entry) ?? '—';
  // Etap 30d: dobity targ schodzi z pierwszego zakupu, więc guzik ma wyceniać
  // **ten** zakup. Bez tego pisał cenę z katalogu, a z konta schodziło o 10%
  // mniej — karta ekonomii mówiła prawdę dopiero po fakcie (znalezione przy
  // oględzinach 30d). Warunek `discount > 0` jest ten sam, co na serwerze:
  // cztery z sześciu targów opisują pieniądze, których projekt nie liczy.
  // Etap 71e: targ dobity przy ladzie handlarza działa tylko u niego.
  const discount = cpredHaggleDiscountAt(characters[target]?.data.haggle, null);
  const payable = price === null ? null : cpredHaggledPrice(price, discount);
  const shopTier = useCompendiumStore((s) => s.shopTier);
  const shopTierOverrides = useCompendiumStore((s) => s.shopTierOverrides);
  const tierContext = useMemo(
    () => shopTierContextOf(shopTierOverrides, weaponTypeById),
    [shopTierOverrides, weaponTypeById],
  );
  const availability = shopTierVerdict(entry, tierContext);
  const tier = availability.tier;
  const locked = tier > shopTier;
  const fitting =
    entry.category === 'cyberware' && entry.install && !fittingPaid
      ? CYBERWARE_INSTALL_COST[entry.install]
      : 0;
  // PT montażu jest **tylko** tam, gdzie podręcznik przewiduje operację: chip
  // w gnieździe („Bez operacji") nie ma czego oblać, więc nie ma też wyboru
  // chirurga.
  const installDv =
    entry.category === 'cyberware' && entry.install ? CYBERWARE_INSTALL_DV[entry.install] : null;
  const registry = useCharacterStore((s) => s.registry);
  // Chirurgia jest Umiejętnością wyłącznie Medyka i wyłącznie ze Specjalizacji,
  // więc lista chirurgów to lista Medyków, którzy wydali na nią punkt.
  const surgeons = targets
    .map((character) => ({
      character,
      surgery: cpredMedicineSkillLevel(character.data, registry, 'medicine.surgery'),
    }))
    .filter((row) => row.surgery > 0);
  // „Nie możesz sam sobie wszczepić cyborgizacji, chyba że…" (s. 226). Serwer
  // i tak odmówi (`SELF_INSTALL`), ale lista nie powinna tego podsuwać —
  // pacjent zostaje na niej wyszarzony, żeby było widać, dlaczego go nie ma.
  const selfInstallBlocked =
    entry.category === 'cyberware' && !cyberwareAllowsSelfInstall(entry.install);
  const surgeonIsPatient = (id: string) => selfInstallBlocked && id === target;

  // 24.10.2026 (decyzja MG): gracz nie wszczepi niczego z PT bez Testu
  // montażu — serwer odpowiada `SURGEON_REQUIRED`, a guziki czekają na chirurga.
  const surgeonMissing =
    !isGm && installDv !== null && (surgeonId === '' || surgeonIsPatient(surgeonId));
  const surgeonMissingHint =
    surgeons.length > 0
      ? `Wybierz, kto operuje — gracz wszczepia tylko z Testem montażu (PT ${installDv}, s. 226).`
      : `Nikt w drużynie nie ma Chirurgii — montaż z Testem (PT ${installDv}, s. 226) zleca MG ripperdokiem.`;

  // Etap 46c: amunicja — kaliber (rodzina z pola „Amunicja” typu broni)
  // i liczba paczek (s. 344: 10 naboi albo 1 granat). Domyślny kaliber to
  // pierwszy, do którego postać ma broń.
  const calibres = useMemo(
    () =>
      isAmmoEntry(entry)
        ? cpredCalibreOptions(toAmmoProfile(entry), Object.values(weaponTypeById))
        : [],
    [entry, weaponTypeById],
  );
  const [calibreTypeId, setCalibreTypeId] = useState('');
  const [packs, setPacks] = useState(1);
  const targetWeapons = characters[target]?.data.weapons;
  const ownCalibre = calibres.find((option) =>
    (targetWeapons ?? []).some(
      (row) => cpredCalibreKey(row.ammoType) === cpredCalibreKey(option.calibre),
    ),
  );
  const calibre =
    calibres.find((option) => option.weaponTypeId === calibreTypeId) ?? ownCalibre ?? calibres[0];
  const ammoChoice = calibre ? { weaponTypeId: calibre.weaponTypeId, packs } : undefined;
  const packSize = calibre ? CPRED_AMMO_PACK_SIZE[calibre.pattern] : 1;
  const ammoPayable = payable === null ? null : payable * (isAmmoEntry(entry) ? packs : 1);
  // Etap 84c (decyzja MG): saldo wybranej postaci i wyszarzenie płatnych przycisków
  // przy braku ed dla obu ról (serwer i tak odmawia `NOT_ENOUGH_EDDIES`, a MG ma „Dodaj za darmo”).
  const targetEddies = characters[target]?.data.eddies ?? null;
  const tooExpensive = ammoPayable !== null && targetEddies !== null && ammoPayable > targetEddies;
  const installTooExpensive = price !== null && targetEddies !== null && price > targetEddies;
  const fittingTooExpensive = targetEddies !== null && fitting > targetEddies;

  async function addToSheet() {
    if (!target) return;
    showItemNote(await addCompendiumItemToCharacter(target, entry, resolved, ammoChoice, bodySlot));
  }

  async function buy() {
    if (!target) return;
    if (confirmBuy && !armed) {
      setArmedFor(armKey);
      return;
    }
    setArmedFor(null);
    showItemNote(await buyCompendiumItemForCharacter(target, entry, undefined, ammoChoice));
  }

  /** Kto operuje, w kształcie, którego oczekuje serwer — albo nikt. */
  function surgeonPayload(): CyberwareSurgeon {
    if (installDv === null || surgeonId === '') return { kind: 'none' };
    if (surgeonId === 'gm') return { kind: 'gm', skill: ripperdocSkill };
    if (surgeonIsPatient(surgeonId)) return { kind: 'none' };
    return { kind: 'character', characterId: surgeonId };
  }

  /** Cyberware never goes through `economy:buy` — the Humanity is rolled. */
  async function install(payment: 'full' | 'installOnly') {
    if (!target) return;
    const surgeon = surgeonPayload();
    // Notka dopiero po odpowiedzi serwera (13.09). Stała tu przed nią, więc
    // odmowa („Nie ma w co tego wszczepić…") zostawiała na karcie „Instaluję…",
    // a czat mówił co innego. Przy odmowie karta mówi teraz to samo co czat.
    const refusal = await sendCyberwareAction({
      characterId: target,
      action: 'install',
      entryId: entry.id,
      payment,
      surgeon,
      ...(bodySlot ? { bodySlot } : {}),
      ...(skillChip && chipSkill ? { skillId: chipSkill } : {}),
      ...(builtInChoice && builtIn ? { builtInRowId: builtIn } : {}),
    });
    if (refusal) {
      notifyRefusal('character', refusal);
      return;
    }
    const money = playerChip
      ? `Wkładasz „${entry.name}” z Wyposażenia.`
      : payment === 'installOnly'
        ? `Montaż „${entry.name}” — ${formatEd(fitting)}.`
        : `Instaluję „${entry.name}” — ${formatEd(price ?? 0)}.`;
    notifyInfo(
      surgeon.kind === 'none'
        ? `${money} Rzut na Utratę Człowieczeństwa idzie na czat.`
        : `${money} Najpierw Test montażu (PT ${installDv}), potem Utrata Człowieczeństwa — obie karty idą na czat.`,
      { topic: 'character' },
    );
  }

  return (
    <div className="compendium-card">
      <div className="compendium-card-head">
        <button type="button" className="small-button" onClick={onBack}>
          ← Lista
        </button>
        <span className="compendium-card-actions">
          {entry.category === 'cyberware' ? (
            <button
              type="button"
              className="small-button"
              title="Otwórz Poradnik: Cyborgizacja"
              onClick={() => useHelpStore.getState().openTab('chrome')}
            >
              ? Poradnik
            </button>
          ) : null}
          {isGm && entry.custom ? (
            <>
              <button type="button" className="small-button" onClick={() => edit(entry.id)}>
                Edytuj
              </button>
              {confirming ? (
                <>
                  <span className="knowledge-flag">Usunąć?</span>
                  <button
                    type="button"
                    className="small-button small-button--danger"
                    onClick={() => void deleteCompendiumEntry(entry.id)}
                  >
                    Tak, usuń
                  </button>
                  <button
                    type="button"
                    className="small-button"
                    onClick={() => setConfirming(false)}
                  >
                    Anuluj
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="small-button small-button--danger"
                  onClick={() => setConfirming(true)}
                >
                  Usuń
                </button>
              )}
            </>
          ) : null}
        </span>
      </div>

      <CompendiumEntryInfo entry={entry} isGm={isGm} />

      {spotTarget ? null : installTarget && entry.category === 'cyberware' ? (
        <p className="compendium-note">
          {isGm
            ? `Ten wpis nie pasuje do miejsca „${cyberwareSpotLabel(installTarget.spot)}” — wejdzie bez wskazanego miejsca.`
            : `Ten wpis nie pasuje do miejsca „${cyberwareSpotLabel(installTarget.spot)}” — kupisz go do Wyposażenia.`}
        </p>
      ) : null}

      {/* Etap 65a: pojazd to nie wiersz karty — klasę z podręcznika i auta
          służb daje MG albo Tabor Rodziny. Etap 67: model na sprzedaż kupuje
          się tu jak każdą rzecz (`vehicle:buy`), a auto ląduje w „Pojazdach”. */}
      {entry.category === 'vehicle' && cpredVehicleForSale(entry) && targets.length > 0 ? (
        <div className="compendium-assign compendium-vehicle-buy">
          <select
            value={target}
            aria-label="Dla kogo auto"
            onChange={(event) => setTargetId(event.target.value)}
          >
            {targets.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name}
              </option>
            ))}
          </select>
          {targetEddies !== null ? (
            <span className="compendium-wallet" title={`Gotówka na karcie: ${targetName}`}>
              Portfel: <strong>{formatEd(targetEddies)}</strong>
            </span>
          ) : null}
          <ul className="vehicle-offers">
            <VehicleOffer
              characterId={target}
              entryId={entry.id}
              name={entry.name}
              art={entry.art}
              detail={cpredVehicleModelDetail(
                entry,
                entry.classId ? entriesById[entry.classId]?.name : undefined,
              )}
              listed={price ?? 0}
              blockedHint={
                inCombat
                  ? COMBAT_LOCKED_HINT
                  : catalogClosed
                    ? 'MG ustawił „Zakupy z katalogu: tylko u handlarzy” — auto kupisz w salonie (handlarz z kategorią „Pojazdy”).'
                    : locked && !isGm
                      ? shopTierRefusalText(tier, shopTier)
                      : null
              }
            />
          </ul>
        </div>
      ) : isAnimalEntry(entry) ? (
        /* Etap 87: każde zwierzę jest niepowtarzalne, więc kupuje się konkretne
           z lady handlarza, a wpis tylko opisuje gatunek. */
        <p className="compendium-note">
          {isGm
            ? 'Zwierzę kupuje się tylko u handlarza. Wykładasz je na karcie NPC-a-handlarza, w sekcji „Sklep” → „Zwierzęta na sprzedaż”.'
            : 'Zwierzę kupuje się tylko u handlarza — tam widać, jak wygląda i jaki ma charakter.'}
        </p>
      ) : entry.category === 'vehicleUpgrade' && targets.length > 0 ? (
        <CompendiumUpgradeBuy
          entry={entry}
          targets={targets}
          target={target}
          onTarget={setTargetId}
          listed={price ?? 0}
          blockedHint={
            inCombat
              ? COMBAT_LOCKED_HINT
              : catalogClosed
                ? 'MG ustawił „Zakupy z katalogu: tylko u handlarzy” — ulepszenie kupisz w warsztacie (handlarz z kategorią „Ulepszenia pojazdów”).'
                : locked && !isGm
                  ? shopTierRefusalText(tier, shopTier)
                  : null
          }
        />
      ) : entry.category === 'vehicle' && entry.art ? (
        <p className="compendium-note">
          Auto służb — nie jest na sprzedaż. Daje je MG w sekcji „Pojazdy” na karcie postaci albo w
          zakładce „Pojazdy”.
        </p>
      ) : entry.category === 'vehicle' ? (
        <p className="compendium-note">
          Klasa z podręcznika — gracz kupuje konkretne modele aut z tej listy (z grafiką). Klasę
          daje MG w sekcji „Pojazdy” na karcie postaci, a Nomada bierze ją wierszem Taboru Rodziny w
          panelu Moto.
        </p>
      ) : null}
      {/* Etap 47b: gołe ręce ma każda karta z urzędu — nie ma czego kupić. */}
      {cpredIsBareHandsEntry(entry.id) ? (
        <p className="compendium-note">
          Każda postać ma to na liście broni z urzędu
          {entry.id === CPRED_MARTIAL_ARTS_ENTRY_ID ? ' — od Umiejętności Sztuki walki 1' : ''}.
        </p>
      ) : null}
      {/* 23.10.2026 (zasada domowa MG): kule, śrut i strzały się nie kończą —
          nabój wybiera się na wierszu broni, nie kupuje. */}
      {isAmmoEntry(entry) && calibres.length === 0 ? (
        <p className="compendium-note">
          Ta amunicja się nie kończy — rodzaj naboju wybierasz na wierszu broni w karcie postaci.
        </p>
      ) : null}
      {/* Etap 78b: czy chrom pasuje do wybranej postaci — przed zapłatą. */}
      {fit && targetName ? (
        <ChromeFitLine fit={fit} characterName={targetName} armed={armed} />
      ) : null}
      {/* Od etapu 46c amunicja to pudełko w wyposażeniu — kupuje się ją
          i dodaje z kalibrem, jak każdą rzecz na kartę (od 23.10 tylko granaty
          i rakiety). Od 48b tak samo Program: ląduje w Wyposażeniu, do deku
          wkłada się go na karcie. */}
      {targets.length > 0 &&
      !(isAmmoEntry(entry) && calibres.length === 0) &&
      !cpredIsBareHandsEntry(entry.id) &&
      entry.category !== 'criticalInjury' &&
      entry.category !== 'netDefense' &&
      entry.category !== 'vehicle' &&
      entry.category !== 'vehicleUpgrade' &&
      entry.category !== 'animal' ? (
        <div className="compendium-assign">
          <select
            value={target}
            disabled={spotTarget !== null}
            title={spotTarget ? 'Montaż z „+” na karcie tej postaci' : undefined}
            onChange={(event) => setTargetId(event.target.value)}
          >
            {targets.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name}
              </option>
            ))}
          </select>
          {targetEddies !== null ? (
            <span className="compendium-wallet" title={`Gotówka na karcie: ${targetName}`}>
              Portfel: <strong>{formatEd(targetEddies)}</strong>
            </span>
          ) : null}
          {isGm && entry.category === 'cyberware' ? (
            <>
              {/* Test montażu (s. 226). Ripperdoc MG jest osobną pozycją, a nie
                  kartą postaci: przy stole to zdanie w opisie MG, więc jedyne,
                  czego potrzebuje, to liczba, którą doda do kości. */}
              {installDv === null ? null : (
                <>
                  <select
                    value={surgeonIsPatient(surgeonId) ? '' : surgeonId}
                    title={
                      isGm
                        ? `Kto operuje. Bez wyboru montaż wchodzi bez Testu — PT ${installDv} (s. 226).`
                        : surgeonMissingHint
                    }
                    onChange={(event) => setSurgeonId(event.target.value)}
                  >
                    {isGm ? (
                      <option value="">Bez Testu montażu</option>
                    ) : (
                      <option value="" disabled>
                        Kto operuje?
                      </option>
                    )}
                    {isGm ? <option value="gm">Ripperdoc MG — PT {installDv}</option> : null}
                    {surgeons.map((row) =>
                      surgeonIsPatient(row.character.id) ? (
                        <option
                          key={row.character.id}
                          value={row.character.id}
                          disabled
                          title="Poza galerią potrzebny jest ktoś drugi (s. 226)."
                        >
                          {row.character.name} — to pacjent
                        </option>
                      ) : (
                        <option key={row.character.id} value={row.character.id}>
                          {row.character.name} — Chirurgia {row.surgery}
                        </option>
                      ),
                    )}
                  </select>
                  {surgeonId === 'gm' ? (
                    <input
                      type="number"
                      className="compendium-surgeon-skill"
                      min={0}
                      max={CYBERWARE_SURGEON_SKILL_MAX}
                      value={ripperdocSkill}
                      title="TECHNIKA + Chirurgia ripperdoca — serwer dorzuci do tego 1k10."
                      onChange={(event) =>
                        setRipperdocSkill(
                          Math.max(
                            0,
                            Math.min(CYBERWARE_SURGEON_SKILL_MAX, Number(event.target.value) || 0),
                          ),
                        )
                      }
                    />
                  ) : null}
                </>
              )}
              <button
                type="button"
                className="small-button"
                title={
                  inCombat
                    ? COMBAT_LOCKED_HINT
                    : price === null
                      ? 'Ten wpis nie ma ceny — uzupełnij ją w kompendium.'
                      : surgeonMissing
                        ? surgeonMissingHint
                        : installTooExpensive
                          ? `Za mało eurodolców (masz ${formatEd(targetEddies!)})`
                          : `Wszczep ${formatEd(price)} — koszt operacji jest wliczony w cenę (s. 111).`
                }
                disabled={price === null || inCombat || surgeonMissing || installTooExpensive}
                onClick={() => void install('full')}
              >
                Zainstaluj{price === null ? '' : ` — ${formatEd(price)}`}
              </button>
              {/* „Montaż znalezionej cyborgizacji" (s. 375): chrome pulled off
                  a corpse costs the ripperdoc's time and nothing else. Od etapu
                  48c znaleziony wszczep musi leżeć w Wyposażeniu postaci. */}
              <button
                type="button"
                className="small-button"
                title={
                  inCombat
                    ? COMBAT_LOCKED_HINT
                    : foundInGear && surgeonMissing
                      ? surgeonMissingHint
                      : foundInGear && fittingTooExpensive
                        ? `Za mało eurodolców (masz ${formatEd(targetEddies!)})`
                        : foundInGear
                          ? fittingPaid
                            ? 'Wszczep leży w Wyposażeniu z opłaconym montażem — bez dopłaty, a wiersz schodzi z plecaka.'
                            : 'Wszczep leży w Wyposażeniu — płacisz tylko za montaż (s. 375), a wiersz schodzi z plecaka.'
                          : 'Znaleziony wszczep musi leżeć w Wyposażeniu postaci (łup, wymiana albo od MG).'
                }
                disabled={!foundInGear || inCombat || surgeonMissing || fittingTooExpensive}
                onClick={() => void install('installOnly')}
              >
                {fittingPaid
                  ? 'Z Wyposażenia — montaż opłacony'
                  : `Znaleziony — montaż ${formatEd(fitting)}`}
              </button>
            </>
          ) : null}
          {isAmmoEntry(entry) && calibres.length > 0 ? (
            <>
              <select
                value={calibre?.weaponTypeId ?? ''}
                title="Kaliber — do jakiej broni ta amunicja. Pudełko pasuje do każdej broni tej rodziny."
                aria-label="Kaliber"
                onChange={(event) => setCalibreTypeId(event.target.value)}
              >
                {calibres.map((option) => (
                  <option key={option.weaponTypeId} value={option.weaponTypeId}>
                    {option.calibre} — {option.typeNames.join(', ')}
                  </option>
                ))}
              </select>
              <input
                type="number"
                className="compendium-ammo-packs"
                min={1}
                max={CPRED_AMMO_PACKS_MAX}
                value={packs}
                title={`Liczba paczek — paczka to ${packSize} szt. (s. 344).`}
                aria-label="Liczba paczek"
                onChange={(event) =>
                  setPacks(
                    Math.max(1, Math.min(CPRED_AMMO_PACKS_MAX, Number(event.target.value) || 1)),
                  )
                }
              />
              <span className="compendium-ammo-pack">× {packSize} szt.</span>
            </>
          ) : null}
          {catalogClosed && entry.category === 'cyberware' ? (
            <span
              className="compendium-note"
              title="MG ustawił „Zakupy z katalogu: tylko u handlarzy” — chrom kupisz na półce Medyka z Chirurgią, z operacją w cenie."
            >
              Kupisz u Medyka
            </span>
          ) : catalogClosed ? (
            <span
              className="compendium-note"
              title="MG ustawił „Zakupy z katalogu: tylko u handlarzy” — podejdź do handlarza albo otwórz sklep z doku w rogu mapy."
            >
              Kupisz u handlarza
            </span>
          ) : (
            <button
              type="button"
              className={`small-button ${armed ? 'small-button--confirm' : ''}`}
              title={
                inCombat
                  ? COMBAT_LOCKED_HINT
                  : price === null
                    ? 'Ten wpis nie ma ceny — uzupełnij ją w kompendium.'
                    : locked && !isGm
                      ? shopTierRefusalText(tier, shopTier)
                      : tooExpensive
                        ? `Za mało eurodolców (masz ${formatEd(targetEddies!)})`
                        : armed
                          ? `Drugie kliknięcie kupuje mimo braku podstawy — ${fit?.message ?? ''}`
                          : `${confirmBuy ? 'Pierwsze kliknięcie pyta o potwierdzenie — nie ma w co tego wszczepić. ' : ''}${
                              discount > 0
                                ? `Cena schodzi z konta postaci: ${priceLabel} − ${discount}% z dobitego targu`
                                : `Cena schodzi z konta postaci: ${priceLabel}`
                            }${entry.category === 'cyberware' ? chromeBuyHint(entry) : ''}`
              }
              // The GM buys through every tier — the dial paces the *table*,
              // and the server exempts the GM for the same reason.
              disabled={price === null || (locked && !isGm) || inCombat || tooExpensive}
              onClick={() => void buy()}
            >
              {armed
                ? 'Kup mimo to'
                : entry.category === 'cyberware'
                  ? 'Kup do Wyposażenia'
                  : 'Kup'}
              {ammoPayable === null ? '' : ` — ${formatEddies(ammoPayable)} ed`}
            </button>
          )}
          {skillChip && target && (isGm || (playerChip && foundInGear)) ? (
            <ChipSkillPicker
              choice={
                isGm || !gearChips
                  ? { recorded: gearChips?.recorded ?? [], blank: true }
                  : gearChips
              }
              value={chipSkill}
              onChange={(skillId) => setChipSkillPick({ key: chipKey, skillId })}
            />
          ) : null}
          {builtInChoice && target ? (
            builtInChoice.options.length > 0 ? (
              <BuiltInPicker
                builtIn={builtInChoice}
                value={builtIn}
                onChange={(id) => setBuiltInPick({ key: chipKey, id })}
              />
            ) : (
              <span className="compendium-note">
                {
                  CPRED_CHROME_BLOCK_MESSAGES[
                    builtInChoice.kind === 'deck'
                      ? 'NO_DECK_TO_BUILD_IN'
                      : builtInChoice.kind === 'melee'
                        ? 'NO_MELEE_TO_BUILD_IN'
                        : 'NO_RANGED_TO_BUILD_IN'
                  ]
                }
              </span>
            )
          ) : null}
          {playerChip && foundInGear ? (
            <button
              type="button"
              className="small-button"
              title={
                inCombat
                  ? CHIP_IN_COMBAT_HINT
                  : chipSkillMissing
                    ? 'Najpierw wybierz Umiejętność czipu — wybór jest przed zapłatą UC.'
                    : 'Czip „Bez operacji” wkładasz sam — wiersz schodzi z Wyposażenia, bez opłaty i bez Testu.'
              }
              disabled={chipSkillMissing}
              onClick={() => void install('installOnly')}
            >
              Włóż z Wyposażenia
            </button>
          ) : null}
          {isGm && entry.category === 'cyberware' ? (
            <button
              type="button"
              className="small-button"
              title="Znaleziony wszczep do Wyposażenia — łup z ciała, nagroda w naturze. Wszczepia się go potem „Znaleziony — montaż” za samą robociznę."
              onClick={() => showItemNote(addFoundCyberwareToCharacter(target, entry))}
            >
              Do Wyposażenia
            </button>
          ) : null}
          {isGm ? (
            <button
              type="button"
              className="small-button"
              title={
                entry.category === 'cyberware'
                  ? 'Bez opłaty — łup, nagroda za zlecenie. Wszczep wchodzi bez Testu montażu, ale z rzutem na Utratę Człowieczeństwa.'
                  : 'Bez opłaty — łup, ekwipunek startowy, nagroda za zlecenie.'
              }
              onClick={() => void addToSheet()}
            >
              Dodaj za darmo
            </button>
          ) : null}
        </div>
      ) : null}
      {entry.category === 'armor' &&
      cpredHasHoodedArmor(characters[target]?.data.armor ?? [], entry.id) ? (
        <p className="compendium-note" role="status">
          {targetName}: {cpredHoodedArmorSpareText(entry.name)}
        </p>
      ) : null}
      {!isGm && entry.category === 'cyberware' && !playerChip && targets.length > 0 ? (
        <p className="compendium-note">
          Wszczepia Medyk z Chirurgią — podejdź do jego figury.
          {entry.install && cpredChromeLabourPrice(entry.install) > 0
            ? ` Operacja${installDv !== null ? ` (PT ${installDv})` : ''} jest w cenie, tak samo jak z półki Medyka.`
            : ''}
        </p>
      ) : null}
    </div>
  );
}

/** Dopisek dymku „Kup do Wyposażenia” (etap 77b): gdzie ten wszczep trafi i kto go wszczepi. */
function chromeBuyHint(entry: CompendiumEntry): string {
  return entry.category === 'cyberware' && cyberwarePlayerPlugsIn(entry)
    ? '. Czip ląduje w Wyposażeniu — wkładasz go sam („Włóż z Wyposażenia”).'
    : '. Wszczep ląduje w Wyposażeniu — wszczepia go Medyk z Chirurgią przy swojej figurze, bez dopłaty: operacja jest w cenie.';
}
