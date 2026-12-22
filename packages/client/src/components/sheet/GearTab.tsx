import { type CpredGearRow, ROLE_GM } from '@vtt/shared';
import { CharacterVehiclesSection } from '../VehiclePanel.js';
import { BackpackChromeRowControls } from '../BackpackChrome.js';
import { useSurgeonNear } from '../../chrome-reach.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { ItemUpgrade } from '../ItemUpgrade.js';
import { CryoPumpSection } from '../CryoPump.js';
import { MerchantSection } from '../exchange/MerchantSection.js';
import { openExchangeForCard } from '../exchange/open.js';
import { MapDropHandle } from '../exchange/map-drop-item.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import { ItemIcon, useRowIcon } from '../ItemIcons.js';
import type { TabProps } from './tab-props.js';
import { useStartRoll } from './start-roll.js';
import { WeaponStrip } from './WeaponStrip.js';
import { ArmorStrip } from './ArmorStrip.js';
import {
  GearInUse,
  cpredGearInUse,
  withRowsInUse,
  GearLightHands,
  GearChromeSection,
} from './GearInUse.js';
import { RowTable } from './RowTable.js';
import { latestData } from './ask-removal.js';
import { DosesSection } from './DosesSection.js';
import { WalletSection } from './WalletSection.js';
import { LifestyleFields } from './LifestyleFields.js';
import { CyberdeckSection } from './CyberdeckSection.js';

/**
 * Zakładka „Ekwipunek" — prawa kolumna strony drugiej wydruku (etap 27b).
 *
 * Na górze pas „Broń i pancerz" (od 22.10.2026, ze strony pierwszej). Dalej
 * kolejność jak na karcie: Wyposażenie, pod nim czarne plakietki Amunicji
 * i Gotówki, a niżej Styl / Zakwaterowanie / Wynajem / Poziom życia. Cyborgizacje
 * zostają na dole do etapu 27c — tam dostaną własną stronę z sylwetką.
 */
export function GearTab({
  character,
  data,
  saveData,
}: TabProps & { character: CharacterSheetView }) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const { startRoll } = useStartRoll(character, data);
  const rowIcon = useRowIcon();
  const compendiumEntries = useCompendiumStore((s) => s.entries);
  const surgeon = useSurgeonNear(character.id);
  return (
    <div className="sheet-gear">
      {/* Bez osobnej belki tytułowej — na wydruku tytułem tego bloku jest sam
          nagłówek kolumny „Wyposażenie", a dwa te same słowa nad sobą to szum. */}
      {/* Etap 46a: jedno wejście do okna „Wymiana” — handel z kolegą, łup,
          sklep i (u MG) tryb MG. Guzik stoi nad ekwipunkiem, bo o przenoszeniu
          myśli się patrząc na listę rzeczy. */}
      <div className="sheet-gear-actions">
        <button
          type="button"
          className="cp-add"
          title="Handel z kimś obok, przeszukanie ciała, zakupy u handlarza"
          onClick={() => openExchangeForCard(character.id)}
        >
          Wymiana…
        </button>
      </div>
      {/* Etap 46a: karta NPC-a bywa sklepem — ustawienia ma wyłącznie MG. */}
      {isGm && character.ownerId === null && <MerchantSection characterId={character.id} />}
      {/* Etap 66h2: karta NPC-a bywa lekarzem kliniki (płatne leczenie, s. 225). */}
      {isGm && character.ownerId === null && !data.container && (
        <div className="cp-panel cp-shop">
          <div className="cp-field cp-field--notch cp-shop-head">
            <span className="cp-label">Leczenie</span>
            <label
              className="cp-shop-toggle"
              title="Gracz przy tej figurze otwiera „🩺 Leczenie…”: płaci z góry wg najwyższego PT zabiegów (s. 225), a Testy rzuca serwer z tej karty"
            >
              <input
                type="checkbox"
                checked={data.medicalService === true}
                onChange={(event) =>
                  saveData({ medicalService: event.target.checked }, 'medicalService')
                }
              />
              Przyjmuje pacjentów
            </label>
          </div>
        </div>
      )}
      {/* 29.11: karta NPC-a bywa technikiem warsztatu (płatna naprawa pancerza i aut). */}
      {isGm && character.ownerId === null && !data.container && (
        <div className="cp-panel cp-shop">
          <div className="cp-field cp-field--notch cp-shop-head">
            <span className="cp-label">Naprawy</span>
            <label
              className="cp-shop-toggle"
              title="Gracz przy tej figurze otwiera „🔧 Naprawa…”: pancerz za połowę ceny, auto jak w warsztacie, płatne z góry; Testy rzuca serwer z tej karty i poprawia do skutku"
            >
              <input
                type="checkbox"
                checked={data.repairService === true}
                onChange={(event) =>
                  saveData({ repairService: event.target.checked }, 'repairService')
                }
              />
              Przyjmuje naprawy
            </label>
          </div>
        </div>
      )}
      {/* 03.11.2026 (zlecenie MG, wzór z cRPG — Pillars, Divinity, BG3): na
          górze to, czego postać używa (ręce, pancerz na sobie, sprzęt
          w użyciu), pod spodem plecak. Rzecz przechodzi między sekcjami
          guzikiem — „Dobądź” / „Schowaj”, „Załóż” / „Zdejmij” — więc o tym,
          co jest w użyciu, mówi miejsce na karcie, a nie plakietka. Do 03.11
          broń w rękach i schowana stały na jednej liście, a pasek HUD
          dopisywał „Schowane: …”. */}
      <section className="cp-loadout cp-loadout--equipped" data-sheet-panel="equipped">
        <h3 className="cp-section">Używane</h3>
        <div className="cp-loadout-slot">
          <div className="cp-bar cp-bar--sub cp-loadout-slot-title">Ręce</div>
          <WeaponStrip
            character={character}
            data={data}
            saveData={saveData}
            startRoll={startRoll}
            scope="hands"
          />
        </div>
        <div className="cp-loadout-slot">
          <div className="cp-bar cp-bar--sub cp-loadout-slot-title">Na sobie</div>
          <ArmorStrip character={character} data={data} saveData={saveData} scope="worn" />
        </div>
        <GearInUse character={character} data={data} saveData={saveData} />
      </section>

      <section className="cp-loadout cp-loadout--pack" data-sheet-panel="pack">
        <h3 className="cp-section">Plecak</h3>
        <div className="cp-loadout-slot">
          <div className="cp-bar cp-bar--sub cp-loadout-slot-title">Broń</div>
          <WeaponStrip
            character={character}
            data={data}
            saveData={saveData}
            startRoll={startRoll}
            scope="pack"
          />
        </div>
        <div className="cp-loadout-slot">
          <div className="cp-bar cp-bar--sub cp-loadout-slot-title">Pancerz</div>
          <ArmorStrip character={character} data={data} saveData={saveData} scope="pack" />
        </div>
        <RowTable<CpredGearRow>
          rows={data.gear.filter((row) => !cpredGearInUse(row))}
          columns={[
            // Etap 48c (decyzje MG z 10.10): gracz nie przemianowuje przedmiotów
            // i ilości mu tylko ubywa (zużycie) — przybywa z zakupu, wymiany,
            // łupu i od MG. Uwagi są jego.
            {
              key: 'name',
              label: 'Wyposażenie',
              // Bez szerokości nazwa dzieliła tabelę po równo z „Uwagami”.
              width: '35%',
              readOnly: !isGm,
              ...(isGm
                ? {}
                : { title: 'Nazwę przedmiotu zmienia MG — własny dopisek daj w uwagach.' }),
            },
            {
              key: 'qty',
              label: 'Ilość',
              numeric: true,
              width: '4rem',
              maxFor: (row) => (isGm ? undefined : row.qty),
            },
            { key: 'notes', label: 'Uwagi', maxLength: 200 },
          ]}
          // Sprzęt w użyciu stoi wyżej, w „Używanych” — tabela go nie widzi, więc
          // zapis wkłada go z powrotem na jego miejsce na liście.
          onChange={(rows) =>
            saveData(
              { gear: withRowsInUse(latestData(character.id, data).gear, rows, cpredGearInUse) },
              'gear',
            )
          }
          lead={(row) => {
            // Sprzęt bez rodzaju nie ma miniatury — uchwytem do przeciągnięcia
            // na mapę (46b2) jest wtedy sam „⠿”.
            const icon = rowIcon('gear', row);
            return (
              <MapDropHandle
                characterId={character.id}
                source={{ ref: { list: 'gear', rowId: row.id }, name: row.name, icon }}
              >
                {icon ? <ItemIcon icon={icon} /> : undefined}
              </MapDropHandle>
            );
          }}
          below={(row) => (
            <>
              {/* Etap 80 + 84d: brudny chrom, czyste wszczepy i czipy „Bez operacji” w plecaku. */}
              <BackpackChromeRowControls
                characterId={character.id}
                row={row}
                data={data}
                surgeon={surgeon}
              />
              <GearLightHands
                row={row}
                data={data}
                saveData={saveData}
                characterId={character.id}
              />
              {/* Etap 71d1: dek (gniazdo) i znaleziony wszczep (UC −1k6). */}
              <ItemUpgrade<CpredGearRow>
                subject={{
                  kind: 'gear',
                  row,
                  entry: row.compendiumId ? compendiumEntries[row.compendiumId] : undefined,
                }}
                onStamp={(stamp) =>
                  saveData({ gear: stamp(latestData(character.id, data).gear) }, 'gear')
                }
              />
            </>
          )}
        />

        <DosesSection character={character} data={data} />
        {/* Etap 71d2 (G19): kriopompa Medyka — ładunki, „Zamroź”, płyn. */}
        <CryoPumpSection characterId={character.id} data={data} />

        <GearChromeSection data={data} saveData={saveData} />
      </section>

      <div className="cp-panel cp-plaques">
        {/* Etap 46c: zapas to pudełka w wyposażeniu. Stary tekst zostaje jako
            notatka do przepisania, dopóki ktoś go nie usunie — inaczej „×16”
            wyglądałoby na zapas, którego serwer nie widzi. Nowe karty go nie mają. */}
        {data.ammoStock.trim() !== '' && (
          <div
            className="cp-field cp-plaque"
            title="Stary zapis zapasu. Przeładowanie bierze naboje z pudełek w wyposażeniu — przepisz go na pudełka (MG: Kompendium → wpis amunicji → Dodaj postaci) i usuń notatkę."
          >
            <span className="cp-label">Amunicja (stary zapis)</span>
            <span className="sheet-ammo-note">{data.ammoStock}</span>
            <button
              type="button"
              className="cp-mini-button cp-mini-button--danger"
              title="Usuń notatkę"
              aria-label="Usuń notatkę o amunicji"
              onClick={() => saveData({ ammoStock: '' }, 'ammoStock')}
            >
              ✕
            </button>
          </div>
        )}
        <WalletSection character={character} data={data} saveData={saveData} />
      </div>

      {/* Etap 65a: pojazdy karty — osobne wiersze bazy, nie lista na karcie.
          Od 06.11 (MG) zaraz pod gotówką, a nie na samym dole za cyberdekiem:
          kupione auto ma być widać, a nie trzeba go szukać. */}
      <CharacterVehiclesSection characterId={character.id} />

      <LifestyleFields data={data} saveData={saveData} />

      <CyberdeckSection character={character} data={data} />
    </div>
  );
}
