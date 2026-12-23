import type { ReactNode } from 'react';
import { useMemo } from 'react';
import type {
  CompendiumEntry,
  CyberwareEntry,
  CpredVehicleUpgradeRepeat,
  VehicleUpgradeEntry,
} from '@vtt/shared';
import {
  cpredChromeLabourPrice,
  cpredDescribeCyberwareMechanics,
  cpredChromeExtraRequirements,
  cpredChromeRequirementText,
  NET_DEFENSE_KIND_LABELS,
  describeNetDefenseEffects,
  netDefenseActs,
  NET_PROGRAM_CLASS_LABELS,
  NET_PROGRAM_TARGET_LABELS,
  describeNetProgramEffects,
  netProgramSlots,
  armorFitsHeadAndBody,
  armorWornOnLabel,
  cpredArmorIcon,
  cpredBladeToxinOfRow,
  cpredDrugOfRow,
  CPRED_RANGE_BANDS,
  CPRED_AMMO_PATTERN_LABELS,
  CYBERWARE_INSTALL_DV,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_TYPE_LABELS,
  criticalInjuryNames,
  describeAmmoFailure,
  CRITICAL_INJURY_TABLE_LABELS,
  CPRED_VEHICLE_KIND_LABELS,
  SHOP_TIERS,
  SHOP_TIER_LABELS,
  WEAPON_QUALITY_LABELS,
  formatCost,
  rangeBandLabel,
  resolveWeapon,
  cpredVehicleUpgrade,
  shopTierVerdict,
} from '@vtt/shared';
import { slotsWord } from '../../compendium-chrome-ui.js';
import { noteAck } from '../../notices.js';
import { economyErrorText, setShopEntryTier } from '../../socket.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { shopTierContextOf, useCompendiumStore } from '../../stores/compendiumStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { ItemIcon, useEntryIcon } from '../ItemIcons.js';
import { VehicleArt, useModelOwners } from '../VehicleArt.js';
import { formatEd } from '../exchange/items.js';

/**
 * Treść karty wpisu bez przycisków (zakup, montaż, edycja): nazwa, statystyki,
 * cena i dostępność, zasięgi, opis. Czyta ją karta kompendium i dymek
 * przedmiotu w oknie sklepu (25.11.2026, MG: „tak jak w kompendium”).
 * `tierChoice: false` chowa wybór poziomu sklepu MG — to ustawienie kampanii,
 * nie opis rzeczy.
 */
export function CompendiumEntryInfo({
  entry,
  isGm,
  tierChoice = true,
}: {
  entry: CompendiumEntry;
  isGm: boolean;
  tierChoice?: boolean;
}) {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const entriesById = useCompendiumStore((s) => s.entries);
  const statusRegistry = useTokenStore((s) => s.statuses);
  const skills = useCharacterStore((s) => s.registry.skills);
  const cardIcon = useEntryIcon()(entry);
  const chromeMechanics = useMemo(() => {
    if (entry.category !== 'cyberware') return null;
    const skillName = (id: string) => skills.find((skill) => skill.id === id)?.name ?? id;
    return cpredDescribeCyberwareMechanics(entry, skillName);
  }, [entry, skills]);
  const resolved = useMemo(
    () =>
      entry.category === 'weapon'
        ? resolveWeapon(entry, { weaponTypeById: new Map(Object.entries(weaponTypeById)) })
        : null,
    [entry, weaponTypeById],
  );
  const shopTierOverrides = useCompendiumStore((s) => s.shopTierOverrides);
  const tierContext = useMemo(
    () => shopTierContextOf(shopTierOverrides, weaponTypeById),
    [shopTierOverrides, weaponTypeById],
  );
  const availability = shopTierVerdict(entry, tierContext);
  const tier = availability.tier;

  return (
    <>
      <h3 className="compendium-card-name">
        {cardIcon ? <ItemIcon icon={cardIcon} /> : null}
        {entry.name}
      </h3>
      {entry.nameOriginal && entry.nameOriginal !== entry.name ? (
        <p className="compendium-card-original">{entry.nameOriginal}</p>
      ) : null}
      {/* 06.11 (MG): model auta widać w całości, zanim padnie „Kup”. */}
      {entry.category === 'vehicle' && entry.art ? (
        <div className="compendium-vehicle-hero">
          <VehicleArt url={entry.art} size="hero" />
          <VehicleOwnersLine entryId={entry.id} />
        </div>
      ) : null}

      <dl className="compendium-stats">
        {entry.category === 'weapon' && resolved ? (
          <>
            <Stat
              label="Obrażenia"
              value={resolved.damage}
              hint="Pula kości k6 — na karcie postaci pole OBR."
            />
            <Stat
              label="Liczba ataków"
              value={String(resolved.rof)}
              hint="Ile ataków tą bronią można wykonać w jednej turze (na karcie: LA)."
            />
            <Stat
              label="Magazynek"
              value={resolved.magazine === null ? '—' : String(resolved.magazine)}
            />
            <Stat label="Chwyt" value={resolved.hands === 2 ? 'oburęczna' : 'jednoręczna'} />
            <Stat label="Da się ukryć" value={resolved.concealable ? 'tak' : 'nie'} />
            <Stat label="Jakość" value={WEAPON_QUALITY_LABELS[entry.quality]} />
            {resolved.typeName ? <Stat label="Typ broni" value={resolved.typeName} /> : null}
            {resolved.attachmentSlots > 0 ? (
              <Stat
                label="Gniazda na dodatki"
                value={String(resolved.attachmentSlots)}
                hint="Ile dodatków (celownik, tłumik, magazynek) można zamontować."
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'ammo' ? (
          <>
            <Stat
              label="Pasuje do"
              value={entry.patterns.map((id) => CPRED_AMMO_PATTERN_LABELS[id]).join(', ')}
              hint="Rodzaje naboi, w których ta amunicja jest produkowana — broń musi je komorować."
            />
            {entry.ablationBonus ? (
              <Stat
                label="Uszkodzenie pancerza"
                value={`−${1 + entry.ablationBonus} OB`}
                hint="Zwykły nabój zdejmuje 1 punkt OB; ten zdejmuje więcej."
              />
            ) : null}
            {entry.spread ? (
              <Stat
                label="Stożek"
                value={`${entry.spread.coneRangeM} m · PT ${entry.spread.dv} · ${entry.spread.damage}`}
                hint="Jeden test trafienia przeciw stałemu PT; obrażenia dostają wszyscy w stożku."
              />
            ) : null}
            {entry.ignites ? (
              <Stat
                label="Podpalenie"
                value={`${entry.ignites.damage} obr./turę`}
                hint="Cel płonie, dopóki nie ugasi ognia Akcją. Efekty się nie kumulują."
              />
            ) : null}
            {entry.nonLethal ? (
              <Stat
                label="Obezwładniająca"
                value="cel zostaje na 1 PW"
                hint="Nie zbija celu, który miał więcej niż 1 PW, poniżej 1 PW."
              />
            ) : null}
            {entry.noCriticalInjury ? <Stat label="Rany krytyczne" value="nie powoduje" /> : null}
            {entry.noAblation ? <Stat label="Pancerz celu" value="nie ulega uszkodzeniu" /> : null}
            {entry.noAim ? <Stat label="Celowanie" value="niedostępne" /> : null}
            {/* Stage 16h — the half of the table that hurts nobody directly. */}
            {entry.noDamage ? (
              <Stat
                label="Obrażenia"
                value="nie zadaje"
                hint="Zamiast rzutu na obrażenia trafiony zdaje test albo dostaje efekt obszarowy."
              />
            ) : null}
            {entry.check ? (
              <Stat
                label="Wymuszony test"
                value={`${entry.check.skillLabel ?? entry.check.skillId} · PT ${entry.check.dv}`}
                hint={`Porażka: ${describeAmmoFailure(entry.check.failure, {
                  // Nazwy, nie id — karta wpisu mówi „Powalony · Uraz oka",
                  // a nie „prone · injury.head-uraz-oka" (błąd #6).
                  statuses: (entry.check.failure.statuses ?? []).map(
                    (id) => statusRegistry.find((status) => status.id === id)?.name ?? id,
                  ),
                  injuries: criticalInjuryNames(
                    Object.values(entriesById),
                    entry.check.failure.injuries ?? [],
                  ),
                })}${entry.check.biologicalOnly ? ' · tylko cele biologiczne' : ''}`}
              />
            ) : null}
            {entry.smoke ? (
              <Stat
                label="Dym"
                value={`${entry.smoke.sideM}×${entry.smoke.sideM} m · ${entry.smoke.penalty} do testów`}
                hint="Kwadrat na mapie; każdy test wykonywany w dymie dostaje tę karę. Podręcznik nie mówi, kiedy dym opada — rozwiewa go MG."
              />
            ) : null}
            {entry.smart ? (
              <Stat
                label="Poprawka po pudle"
                value={`chybienie ≤ ${entry.smart.maxMiss} → 1k10 + ${entry.smart.bonus}`}
                hint={
                  entry.smart.requires
                    ? `Wymaga cyborgizacji „${entry.smart.requires}" — VTT tego nie sprawdza (etap 23).`
                    : 'Drugi rzut przeciw temu samemu PT.'
                }
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'armor' ? (
          <>
            <Stat
              label="Ochrona"
              value={String(entry.sp)}
              hint="Ile obrażeń zatrzymuje pancerz — na karcie postaci pole OB."
            />
            {/* Zasada domowa MG z 24.11.2026: sztuka na głowę i korpus chroni
                obie naraz — mówi to sylwetka z osłoniętą głową, a nie zdanie
                o kupowaniu dwóch. */}
            <Stat
              label="Zakładasz na"
              value={
                armorFitsHeadAndBody(entry.locations) ? (
                  <span className="compendium-stat-icon">
                    <ItemIcon icon={cpredArmorIcon(entry.locations, false, entry.sp)} />
                    {armorWornOnLabel(entry.locations)}
                  </span>
                ) : (
                  armorWornOnLabel(entry.locations)
                )
              }
              wide={entry.locations.length > 2}
              hint={
                armorFitsHeadAndBody(entry.locations)
                  ? 'Jedna sztuka chroni głowę i korpus — kupujesz ją raz. Trafienie w którąkolwiek lokację zbija to samo OB.'
                  : 'Gdzie sztuka chroni po założeniu.'
              }
            />
            {entry.penalty ? (
              <Stat
                label="Kara"
                value={String(entry.penalty)}
                hint="Modyfikator do Zwinności i Ruchu, gdy pancerz jest założony."
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'program' ? (
          <>
            <Stat
              label="Klasa"
              value={
                entry.blackIce
                  ? `Czarny LOD ${entry.target ? NET_PROGRAM_TARGET_LABELS[entry.target] : ''}`.trim()
                  : `${NET_PROGRAM_CLASS_LABELS[entry.programClass]}${entry.target ? ` ${NET_PROGRAM_TARGET_LABELS[entry.target]}` : ''}`
              }
              hint="Przeciwbiałkowy bije Netrunnera, przeciwprogramowy — jego Programy."
            />
            <Stat
              label="ATK"
              value={String(entry.atk)}
              hint="Dodawane do Testu ataku tym Programem."
            />
            <Stat
              label="OBR"
              value={String(entry.def)}
              hint="Dodawane do Testu obrony tym Programem."
            />
            <Stat
              label="REZ"
              value={String(entry.rez)}
              hint="Wytrzymałość Programu — przy 0 zostaje zderezowany, nie zniszczony."
            />
            {entry.blackIce ? (
              <>
                <Stat
                  label="PER"
                  value={String(entry.per ?? 0)}
                  hint="Trudność ucieczki temu LOD-owi za pomocą Ślizgu."
                />
                <Stat
                  label="PRĘ"
                  value={String(entry.speed ?? 0)}
                  hint="Szybkość reakcji — decyduje o darmowym ataku przy wykryciu intruza."
                />
              </>
            ) : null}
            <Stat
              label="Gniazda"
              value={String(netProgramSlots(entry))}
              hint="Ile miejsca zajmuje na cyberdeku."
            />
            {describeNetProgramEffects(entry.effects) ? (
              <Stat
                label="Mechanika"
                value={describeNetProgramEffects(entry.effects)}
                hint="To, na czym działa silnik walki w Sieci — opis obok jest zdaniem z podręcznika, a to jest jego rachunkiem."
              />
            ) : null}
            {entry.icon ? <Stat label="Ikona" value={entry.icon} /> : null}
          </>
        ) : null}
        {entry.category === 'netDefense' ? (
          <>
            <Stat label="Rodzaj" value={NET_DEFENSE_KIND_LABELS[entry.defenseKind]} />
            {entry.rez !== undefined ? <Stat label="REZ" value={String(entry.rez)} /> : null}
            {entry.interfaceRank !== undefined ? (
              <Stat
                label="Interfejs"
                value={String(entry.interfaceRank)}
                hint="Demon broni się Testem Interfejsu — nie ma wartości Obrony."
              />
            ) : null}
            {entry.netActions !== undefined ? (
              <Stat label="Akcje Sieciowe" value={String(entry.netActions)} />
            ) : null}
            {entry.combatValue !== undefined ? (
              <Stat
                label="Wartość bojowa"
                value={String(entry.combatValue)}
                hint="Cecha + Umiejętność w jednej liczbie — tym rzuca obsługiwane urządzenie."
              />
            ) : null}
            {entry.hp !== undefined ? <Stat label="PW" value={String(entry.hp)} /> : null}
            {entry.move !== undefined ? <Stat label="RUCH" value={String(entry.move)} /> : null}
            {entry.disableDv !== undefined ? (
              <Stat
                label="Unieszkodliwienie"
                value={
                  entry.disableMinutes !== undefined
                    ? `PT ${entry.disableDv} · ${entry.disableMinutes} min`
                    : `PT ${entry.disableDv}`
                }
                hint="Test Elektroniki i zabezpieczeń z Somy — niekontrolowany system."
              />
            ) : null}
            {entry.spotDv !== undefined ? (
              <Stat
                label="Zauważenie"
                value={`Percepcja PT ${entry.spotDv}`}
                hint="Systemy środowiskowe są ukryte, dopóki ktoś ich nie wypatrzy."
              />
            ) : null}
            {entry.trigger ? <Stat label="Standardowa aktywacja" value={entry.trigger} /> : null}
            {netDefenseActs(entry.effects) ? (
              <Stat
                label="Efekt"
                value={describeNetDefenseEffects(entry.effects)}
                hint="To, co silnik zrobi sam, gdy ktoś wejdzie na strefę — opis obok jest zdaniem z podręcznika, a to jest jego rachunkiem."
              />
            ) : null}
            {entry.icon ? <Stat label="Ikona" value={entry.icon} /> : null}
          </>
        ) : null}
        {entry.category === 'criticalInjury' ? (
          <>
            <Stat
              label="Tabela"
              value={CRITICAL_INJURY_TABLE_LABELS[entry.table]}
              hint="Trafienie w korpus albo w głowę (strzał celowany)."
            />
            <Stat
              label="Wynik 2k6"
              value={String(entry.roll)}
              hint="Rzut, przy którym wypada ta rana."
            />
            {entry.quickFix ? (
              <Stat label="Łatanie" value={entry.quickFix} hint="Znosi efekt rany do końca dnia." />
            ) : null}
            {entry.treatment ? (
              <Stat label="Leczenie" value={entry.treatment} hint="Usuwa ranę na stałe." />
            ) : null}
            {entry.deathSavePenalty ? (
              <Stat
                label="Test Przeżywalności"
                value={`+${entry.deathSavePenalty} do trudności`}
                hint="Rana podnosi podstawową trudność Testu Przeżywalności."
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'cyberware' ? (
          <>
            {entry.type ? <Stat label="Rodzina" value={CYBERWARE_TYPE_LABELS[entry.type]} /> : null}
            {entry.install ? (
              <Stat
                label="Montaż"
                value={CYBERWARE_INSTALL_LABELS[entry.install]}
                hint={
                  CYBERWARE_INSTALL_DV[entry.install] === null
                    ? 'Bez operacji — wystarczy wolne Gniazdo czipów.'
                    : `PT montażu ${CYBERWARE_INSTALL_DV[entry.install]}. ` +
                      `Nowy wszczep — z Kompendium albo z półki Medyka — ma operację w cenie. Montaż znalezionego, wyjętego albo odkupionego kosztuje ${formatEd(cpredChromeLabourPrice(entry.install))} robocizny (s. 375).`
                }
              />
            ) : null}
            {entry.humanityLoss || entry.humanityLossFixed ? (
              <Stat
                label="Utrata człowieczeństwa"
                value={
                  // „7 (2k6)" — stała podręcznikowa, kości w trakcie gry.
                  `−${entry.humanityLossFixed ?? entry.humanityLoss}` +
                  (entry.humanityLoss && entry.humanityLossFixed
                    ? ` (${entry.humanityLoss}${entry.humanityLossHalved ? ' / 2 w górę' : ''})`
                    : '')
                }
                hint="Podczas gry przy wszczepianiu rzucasz kośćmi (wartość w nawiasie); pierwsza liczba to stała podręcznikowa z tworzenia postaci (s. 111) — w VTT chrom kupuje się już w grze."
              />
            ) : (
              <Stat
                label="Utrata człowieczeństwa"
                value="brak"
                hint="Wszczep bez UC nie obniża też maksymalnego Człowieczeństwa (s. 230)."
              />
            )}
            {entry.foundation ? (
              <Stat
                label="Wszczep podstawowy"
                value={`${entry.slots ?? 0} ${slotsWord(entry.slots ?? 0)}`}
                hint="Podstawa pod kolejne opcje (np. cyberoko przyjmuje wkładki)."
              />
            ) : entry.slotCost !== undefined ? (
              <Stat
                label="Zajmuje gniazd"
                value={String(entry.slotCost)}
                hint="Ile gniazd modyfikacji zabiera w cyborgizacji podstawowej."
              />
            ) : null}
            <ChromeRequirementStats entry={entry} />
            <Stat
              label="Mechanika"
              value={chromeMechanics ?? 'opis przy stole — VTT tego nie liczy'}
              hint={
                chromeMechanics
                  ? 'To, co VTT liczy sam po wszczepieniu — opis poniżej jest pełnym opisem wpisu.'
                  : 'Wszczep siedzi na karcie z opisem i liczy się do gniazd oraz Człowieczeństwa; skutek rozstrzyga MG przy stole.'
              }
              wide
            />
          </>
        ) : null}
        {entry.category === 'gear' ? <ChemStats entry={entry} /> : null}
        {entry.category === 'vehicle' ? (
          <>
            <Stat label="Rodzaj" value={CPRED_VEHICLE_KIND_LABELS[entry.vehicleKind]} />
            <Stat
              label="PUK"
              value={`${entry.hp}${entry.perRoom ? ' na kajutę' : ''}`}
              hint="Punkty Uszkodzeń Kadłuba — przy zerze pojazd jest Zniszczony (s. 191)."
            />
            <Stat label="Fotele" value={`${entry.seats}${entry.perRoom ? ' na kajutę' : ''}`} />
            <Stat
              label="Szybkość bitewna"
              value={`Ruch ${entry.move}`}
              hint="Ruch pojazdu zastępuje Ruch kierowcy po uruchomieniu (s. 192)."
            />
            {entry.speedKmh ? (
              <Stat label="Szybkość narracyjna" value={`${entry.speedKmh} km/h`} />
            ) : null}
            {entry.motoLevel ? (
              <Stat
                label="Tabor Rodziny"
                value={`od Moto ${entry.motoLevel}`}
                hint="Nomada bierze ten pojazd do Taboru od tego poziomu Moto (s. 162)."
              />
            ) : null}
          </>
        ) : null}
        {entry.category === 'vehicleUpgrade' ? <VehicleUpgradeStats entry={entry} /> : null}
        {entry.category === 'criticalInjury' ? null : (
          <>
            <Stat label="Cena" value={formatCost(entry)} />
            {/* Skąd poziom — widoczne, nie w dymku (naprawa 3b): „dlaczego ten
                karabin jest zablokowany" pada przy stole, a nie przy myszce. */}
            <Stat
              label="Dostępność"
              value={`${tier} — ${SHOP_TIER_LABELS[tier]} (${availability.reason})`}
              hint="Poziom mówi, jak legalna jest rzecz: typ broni, OB, rodzina wszczepu, klasa programu; cena go tylko podnosi. MG odblokowuje kolejne w miarę kampanii."
            />
          </>
        )}
      </dl>
      {isGm && tierChoice && entry.category !== 'criticalInjury' ? (
        <ShopEntryTierChoice entry={entry} tierContext={tierContext} />
      ) : null}

      {entry.category === 'weapon' && resolved?.rangeDv ? (
        <div className="compendium-range-wrap">
          <table className="compendium-range">
            <caption title="Poziom trudności testu ataku na danym dystansie.">
              Poziom trudności (PT) w walce dystansowej
            </caption>
            <thead>
              <tr>
                {CPRED_RANGE_BANDS.map((band) => (
                  <th key={band.id}>{rangeBandLabel(band)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {CPRED_RANGE_BANDS.map((band, index) => (
                  <td key={band.id}>{resolved.rangeDv?.[index] ?? 'Nd.'}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}

      {entry.description ? <p className="compendium-card-text">{entry.description}</p> : null}
      {entry.descriptionOriginal ? (
        <details className="compendium-original">
          <summary>Oryginał (EN)</summary>
          <p>{entry.descriptionOriginal}</p>
        </details>
      ) : null}
      {entry.category === 'weapon' && entry.features?.length ? (
        <ul className="compendium-features">
          {entry.features.map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
      ) : null}

      {entry.incomplete ? (
        <p className="compendium-warning">
          Dane niepełne — w darmowych materiałach nie ma wszystkich wartości. Uzupełnij je własnym
          wpisem albo z podręcznika.
        </p>
      ) : null}
      {entry.source ? <p className="compendium-source">Źródło: {entry.source}</p> : null}
    </>
  );
}

/**
 * The GM moves one entry for this campaign (naprawa 3b) — the only way to change
 * where an imported row sits, since the files are never written from the UI.
 * „Automatycznie" names the rung the data would give, so going back is not a
 * leap in the dark.
 */
function ShopEntryTierChoice({
  entry,
  tierContext,
}: {
  entry: CompendiumEntry;
  tierContext: ReturnType<typeof shopTierContextOf>;
}) {
  const chosen = tierContext.overrides?.[entry.id];
  const automatic = shopTierVerdict(entry, { ...tierContext, overrides: {} });

  async function choose(value: string) {
    const ack = await setShopEntryTier(entry.id, value === '' ? null : Number(value));
    noteAck('exchange', ack, economyErrorText);
  }

  return (
    <label className="compendium-tier-choice">
      <span>Poziom w tej kampanii</span>
      <select value={chosen ?? ''} onChange={(event) => void choose(event.target.value)}>
        <option value="">
          Automatycznie — {automatic.tier} {SHOP_TIER_LABELS[automatic.tier]}
        </option>
        {SHOP_TIERS.map((tier) => (
          <option key={tier} value={tier}>
            {tier} — {SHOP_TIER_LABELS[tier]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Etap 68: ulepszenie pojazdu — próg Moto, gdzie się montuje i czego wymaga. */
function VehicleUpgradeStats({ entry }: { entry: VehicleUpgradeEntry }) {
  const upgrade = cpredVehicleUpgrade(entry.upgradeId);
  if (!upgrade) return null;
  return (
    <>
      <Stat
        label="Wymagany Poziom Moto"
        value={String(upgrade.motoLevel)}
        hint="Od tego poziomu Moto Nomada montuje je w Taborze Rodziny (s. 163)."
      />
      <Stat
        label="Pasuje do"
        value={upgrade.kinds.map((kind) => CPRED_VEHICLE_KIND_LABELS[kind]).join(', ')}
        wide
      />
      {upgrade.requiresReinforced ? (
        <Stat label="Wymaga" value="Wzmocnionej konstrukcji w tym aucie" wide />
      ) : null}
      <Stat
        label="Ile razy"
        value={CPRED_UPGRADE_REPEAT_LABELS[upgrade.repeat]}
        hint="„O ile nie napisano inaczej, dane ulepszenie można zamontować w pojeździe tylko raz” (s. 163)."
      />
      {upgrade.combat ? null : (
        <Stat
          label="Mechanika"
          value="opis przy stole — VTT tego nie liczy"
          hint="Ulepszenie siedzi w aucie jako wiersz z opisem; skutki rozstrzyga MG."
          wide
        />
      )}
    </>
  );
}

const CPRED_UPGRADE_REPEAT_LABELS: Record<CpredVehicleUpgradeRepeat, string> = {
  once: 'raz',
  twice: 'dwa razy (drugie — grube szyby)',
  many: 'wiele razy',
  'small-once': 'wiele razy (motocykl, skuter, żyrokopter — raz)',
};

/** Co robi narkotyk albo fiolka trucizny — to samo, co liczy karta przy „Zażyj”. */
function ChemStats({ entry }: { entry: CompendiumEntry }) {
  const row = { name: entry.name, compendiumId: entry.id };
  const drug = cpredDrugOfRow(row);
  if (drug) {
    return (
      <>
        <Stat label="Działanie" value={drug.effect} wide />
        <Stat label="Czas działania" value={chemSpanLabel(drug.durationS)} />
        {drug.narrative ? <Stat label="Przy stole" value={drug.narrative} wide /> : null}
        <Stat
          label="Uzależnienie"
          value={
            drug.addiction
              ? `PT ${drug.addiction.dv} — ${drug.addiction.effect}`
              : 'nie uzależnia (zasada domowa)'
          }
          hint="Po końcu działania: SW + Odporność na tortury/narkotyki + 1k10."
          wide
        />
      </>
    );
  }
  const toxin = cpredBladeToxinOfRow(row);
  if (!toxin) return null;
  return (
    <>
      <Stat
        label="Na ostrze"
        value={`${chemSpanLabel(toxin.durationS)} — trafiony rzuca ${toxin.check.skillLabel} PT ${toxin.check.dv}, porażka: ${toxin.check.failure.damage ?? '—'} obrażeń`}
        hint="Fiolkę nakłada się na lekką broń białą z karty."
        wide
      />
    </>
  );
}

function chemSpanLabel(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours === 1) return '1 godzina';
  const few = hours % 10 >= 2 && hours % 10 <= 4 && (hours % 100 < 12 || hours % 100 > 14);
  return `${hours} ${few ? 'godziny' : 'godzin'}`;
}

/**
 * „Wymaga” chromu złożone z pól wpisu („Cyberręka (podstawa) · 3 gniazda”)
 * zamiast surowego tekstu importu, i wymagania spoza gniazd, które VTT tylko
 * pokazuje (Cyberdek) — etap 78b, zdania z `chromefit.ts`.
 */
function ChromeRequirementStats({ entry }: { entry: CyberwareEntry }) {
  const requires = cpredChromeRequirementText(entry);
  const extra = cpredChromeExtraRequirements(entry);
  return (
    <>
      {requires ? (
        <Stat
          label="Wymaga"
          value={requires}
          hint="Bez tego Medyk nie ma w co tego wszczepić (s. 111)."
          wide={requires.length > 20}
        />
      ) : null}
      {extra.length > 0 ? (
        <Stat
          label="Do tego"
          value={
            <ul className="compendium-extra-requirements">
              {extra.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          }
          hint="Rzecz do wbudowania (broń lub cyberdek) sprawdzają okno Medyka i ostrzeżenie w Kompendium; pozostałe wymagania (np. Złącza interfejsu) pilnuje Sieć i MG przy stole."
          wide
        />
      ) : null}
    </>
  );
}

/** `hint` becomes a tooltip — the place to explain a rulebook abbreviation. */
function Stat({
  label,
  value,
  hint,
  wide = false,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  /** Zdanie zamiast liczby — cała szerokość karty. */
  wide?: boolean;
}) {
  return (
    <div className={`compendium-stat ${wide ? 'compendium-stat--wide' : ''}`}>
      <dt {...(hint ? { title: hint } : {})}>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** „W garażu: Iskra” pod dużą grafiką modelu — kto już ma takie auto. */
function VehicleOwnersLine({ entryId }: { entryId: string }) {
  const owners = useModelOwners(entryId);
  if (owners.length === 0) return null;
  return <p className="compendium-vehicle-owners">W garażu: {owners.join(', ')}</p>;
}
