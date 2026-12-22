import type { MouseEvent } from 'react';
import {
  type CpredAttachmentProfile,
  type CpredWeaponRow,
  type ResolvedWeapon,
  CPRED_BURST_AMMO_COST,
  CPRED_SUPPRESSIVE_RANGE_M,
  ROLE_GM,
  cpredThrowsFromStock,
  isValidDamageNotation,
  cpredWeaponOutsideHands,
  CPRED_CHROME_HANDS_BUSY_REFUSAL,
  CPRED_CHROME_WEAPON_SITE_LABELS,
} from '@vtt/shared';
import { clearWeaponJam, drawWeapon, reloadWeapon } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { ItemUpgrade } from '../ItemUpgrade.js';
import { MapDropHandle } from '../exchange/map-drop-item.js';
import { NumberStepper } from '../NumberStepper.js';
import { ItemIcon, useRowIcon } from '../ItemIcons.js';
import type { StartRoll } from './start-roll.js';
import { useAskRemoval, latestData, RemoveItemButton } from './ask-removal.js';
import { WeaponAttachments } from './WeaponAttachments.js';
import { AmmoStockNote, AmmoPicker } from './weapon-ammo.js';
import {
  weaponRowFacts,
  type WeaponDesk,
  type WeaponRowFacts,
  type WeaponScope,
} from './weapon-desk.js';

interface CellProps {
  desk: WeaponDesk;
  facts: WeaponRowFacts;
}

/** Nazwa z uchwytem „na mapę”; broń z ciała ma ją stałą. */
function WeaponName({ desk, facts }: CellProps) {
  const { character } = desk;
  const { row, chromeSite, carried, fixed } = facts;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const rowIcon = useRowIcon();
  return (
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
            {...(isGm ? {} : { title: 'Nazwę broni zmienia MG — przezwisko daj w uwagach.' })}
            onChange={(e) => desk.updateRow(row.id, { name: e.target.value })}
          />
        </>
      )}
    </span>
  );
}

/** Czemu broń nie strzeli: brak wpisu z katalogu albo zacięcie. */
function WeaponTroubles({ desk, facts, onBind }: CellProps & { onBind: () => void }) {
  const { character } = desk;
  const { row, resolved, fixed } = facts;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  return (
    <>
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
          onClick={onBind}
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
    </>
  );
}

/**
 * Etap 41: co jest w rękach, a co w ekwipunku.
 * Guzik, a nie plakietka, bo to jest **czynność** z ceną
 * z podręcznika (s. 168): dobycie za darmo, schowanie za
 * Akcję. Od 29.10.2026 w rękach jest jedna broń, więc
 * dobycie przy pełnej ręce jest zamianą za Akcję. Pięść
 * jest zawsze pod ręką — bez guzików. Od 03.11.2026 o tym,
 * że broń jest w rękach, mówi sekcja („Używane” → „Ręce”),
 * a nie plakietka przy wierszu.
 */
function WeaponHands({ desk, facts, scope }: CellProps & { scope: WeaponScope }) {
  const { character, outsideHands, inHands } = desk;
  const { row, innate, chromeSite, chromeReady } = facts;
  return innate ? null : chromeSite ? (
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
  );
}

function WeaponDamage({ desk, facts }: CellProps) {
  const { row, innate, carried, fixed } = facts;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  return (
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
          onChange={(e) => desk.updateRow(row.id, { damage: e.target.value })}
        />
      )}
    </td>
  );
}

/**
 * Magazynek, zapas i rodzaj naboju. Gracz ręką tylko odejmuje (decyzja MG
 * z 09.10), więc jego licznik nie idzie w górę — napełnia go Przeładowanie.
 */
function WeaponAmmo({ desk, facts }: CellProps) {
  const { character, data } = desk;
  const { row, resolved, tracksAmmo, empty, stock } = facts;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  return (
    <td className="weapon-ammo-cell">
      {tracksAmmo ? (
        <>
          <NumberStepper
            className={`weapon-ammo-input${empty ? ' weapon-ammo-input--empty' : ''}`}
            min={0}
            max={!isGm ? Math.min(row.ammoCurrent, row.ammoMax) : row.ammoMax}
            value={Math.min(row.ammoCurrent, row.ammoMax)}
            label={`Stan magazynka: ${row.name}`}
            onChange={(value) => desk.updateRow(row.id, { ammoCurrent: value })}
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
      ) : cpredThrowsFromStock(row, resolved) && stock !== null ? (
        <AmmoStockNote stock={stock} />
      ) : (
        <span className="weapon-ammo-none" title="Ta broń nie liczy amunicji">
          —
        </span>
      )}
      <AmmoPicker characterId={character.id} row={row} resolved={resolved} stockGear={data.gear} />
    </td>
  );
}

function WeaponActions({ desk, facts, startRoll }: CellProps & { startRoll: StartRoll }) {
  const { row, resolved, empty, chromeReady } = facts;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  return (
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
          onClick={() => desk.aim(row, 'single', resolved)}
        >
          Atak
        </button>
        {resolved?.autofire && (
          <button
            type="button"
            className="small-button"
            disabled={row.ammoCurrent < CPRED_BURST_AMMO_COST}
            title={`Ogień ciągły — ${CPRED_BURST_AMMO_COST} naboi, obrażenia 2k6 × przerzut (do ×${resolved.autofire.max})`}
            onClick={() => desk.aim(row, 'autofire', resolved)}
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
            onClick={() => desk.aim(row, 'suppressive', resolved)}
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
            onClick={() => desk.showRangeRings(row, resolved)}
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
  );
}

/** Broń podwieszana pod tą z wiersza wyżej: własny magazynek, ta sama Akcja. */
function SecondaryWeapon({
  desk,
  facts,
  attachment,
  weapon,
}: CellProps & { attachment: CpredAttachmentProfile; weapon: ResolvedWeapon }) {
  const { character, data } = desk;
  const { row, resolved } = facts;
  return (
    <tr className="weapon-secondary">
      <td>
        <span className="weapon-secondary-name">↳ {attachment.name}</span>
      </td>
      <td>{weapon.damage}</td>
      <td className="weapon-ammo-cell">
        {(weapon.magazine ?? 0) > 0 ? (
          <>
            <span className="weapon-ammo-max">
              {row.attachmentAmmo?.[attachment.id] ?? weapon.magazine}/{weapon.magazine}
            </span>
            <button
              type="button"
              className="small-button small-button--icon"
              disabled={
                (row.attachmentAmmo?.[attachment.id] ?? weapon.magazine ?? 0) >=
                  (weapon.magazine ?? 0) ||
                desk.stockOf(
                  row.attachmentAmmoId?.[attachment.id]
                    ? { ammoId: row.attachmentAmmoId[attachment.id] }
                    : {},
                  weapon,
                ) === 0
              }
              title="Przeładuj podwieszaną broń — własny magazynek, ta sama Akcja"
              aria-label={`Przeładuj: ${attachment.name}`}
              onClick={() =>
                reloadWeapon(character.id, row.id, undefined, undefined, attachment.id)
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
          stockGear={data.gear}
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
            disabled={(weapon.magazine ?? 0) > 0 && (row.attachmentAmmo?.[attachment.id] ?? 0) <= 0}
            title={
              weapon.melee
                ? 'Atak wręcz — wskaż cel na mapie (do 2 m)'
                : 'Atak podwieszaną bronią — wskaż cel na mapie'
            }
            onClick={() => desk.aim(row, 'single', resolved, { attachment, resolved: weapon })}
          >
            Atak
          </button>
        </div>
      </td>
      <td />
    </tr>
  );
}

/** Broń na karcie: jej wiersz i wiersze tego, co na niej wisi. */
export function WeaponRow({
  desk,
  row,
  scope,
  startRoll,
  onBind,
}: {
  desk: WeaponDesk;
  row: CpredWeaponRow;
  scope: WeaponScope;
  startRoll: StartRoll;
  /** Otwiera wybór modelu dla broni bez wpisu z katalogu. */
  onBind: () => void;
}) {
  const { character, data, saveData } = desk;
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const askRemoval = useAskRemoval();
  const facts = weaponRowFacts(desk, row);
  const { resolved, innate, fixed } = facts;
  return (
    <>
      <tr className={fixed ? 'weapon-innate' : undefined}>
        <td>
          <WeaponName desk={desk} facts={facts} />
          <WeaponTroubles desk={desk} facts={facts} onBind={onBind} />
          <WeaponHands desk={desk} facts={facts} scope={scope} />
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
                saveData({ weapons: stamp(latestData(character.id, data).weapons) }, 'weapons')
              }
            />
          )}
        </td>
        <WeaponDamage desk={desk} facts={facts} />
        <WeaponAmmo desk={desk} facts={facts} />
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
              onChange={(e) => desk.updateRow(row.id, { rof: e.target.value })}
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
              onChange={(e) => desk.updateRow(row.id, { notes: e.target.value })}
            />
          )}
        </td>
        <WeaponActions desk={desk} facts={facts} startRoll={startRoll} />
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
      </tr>
      {/* Etap 31: bagnet i broń podwieszana to ta sama sztuka żelastwa,
          ale drugi sposób zrobienia komuś krzywdy — więc drugi wiersz
          pod tym samym wierszem, a nie druga pozycja na liście broni. */}
      {desk.secondaryRowsOf(row).map(({ attachment, weapon }) => (
        <SecondaryWeapon
          key={attachment.id}
          desk={desk}
          facts={facts}
          attachment={attachment}
          weapon={weapon}
        />
      ))}
    </>
  );
}
