import { CPRED_CHROME_SERVICE_LABELS, type ChromeOfferResult } from '@vtt/shared';
import { chromeClinicSpotLabel } from '../chrome-clinic-ui.js';
import { useChromeClinicStore } from '../stores/chromeClinicStore.js';
import { COMBAT_LOCKED_HINT, useCombatLocked, useCombatStore } from '../stores/combatStore.js';
import { useHelpStore } from '../stores/helpStore.js';
import {
  CHROME_CLINIC_WINDOW_KEY,
  useWindowLayer,
  useWindowStackStore,
} from '../stores/windowStackStore.js';
import { useWindowPlacement } from '../window-placement.js';
import { useClinicDesk, type ClinicDesk } from './chrome-clinic/clinic-desk.js';
import { ClinicItems } from './chrome-clinic/ClinicItems.js';
import { ClinicOrder } from './chrome-clinic/ClinicOrder.js';
import { ClinicShelfFilters } from './chrome-clinic/ClinicShelfFilters.js';
import { CounterHaggle } from './exchange/CounterHaggle.js';
import { openMerchantAtToken } from './exchange/open.js';
import { WindowResizeGrip } from './WindowResizeGrip.js';

/**
 * „🦾 Cyborgizacje…” — chrom u Medyka z Chirurgią stojącego obok (etap 77c,
 * rozbudowane w etapie 84b; zasady w `shared/systems/cpred/chromeclinic.ts`).
 *
 * Cztery stałe zakładki usług (`Z półki`, `Z plecaka`, `Wyjęcie`, `Terapia`)
 * oraz dwie dynamiczne (`Oczyszczenie`, `Z ciała`), widoczne wyłącznie gdy
 * niosą co najmniej jedną pozycję (decyzja MG #3 z 11.12). Na półce Medyka-NPC-a
 * Fixer może się targować o rabaty procentowe (`CounterHaggle` z `onlyBuyDiscount`,
 * decyzja MG #2), a czipy „Bez operacji” mają dodatkowy przycisk „Kup do plecaka”
 * (decyzja MG #1).
 *
 * Zamówienie to jedna pozycja naraz. Rachunek liczy ta sama `cpredChromeBill`,
 * którą serwer sprawdza zapłatę, a cena jedzie jako `expectPrice`.
 */
export function ChromeClinicWindow() {
  const desk = useClinicDesk();
  const close = useChromeClinicStore((s) => s.close);
  const fightOn = useCombatStore((s) => (s.combat?.round ?? 0) >= 1);
  const placement = useWindowPlacement('chromeclinic', () => ({ x: 300, y: 100 }));
  const layer = useWindowLayer(CHROME_CLINIC_WINDOW_KEY);
  const { surgeonTokenId, surgeon, candidates, characterId, offer } = desk;

  if (!surgeonTokenId || !surgeon) return null;
  const surgeonName = offer?.surgeonName ?? surgeon.name;
  const buyerId = offer && (offer.buyBackPct ?? 0) > 0 ? offer.merchantId : undefined;

  return (
    <section
      ref={placement.ref}
      className="inventory-window chrome-clinic-window"
      style={{ ...placement.style, zIndex: layer }}
      onPointerDown={() => useWindowStackStore.getState().raise(CHROME_CLINIC_WINDOW_KEY)}
      aria-label={`Cyborgizacje: ${surgeonName}`}
      data-owns-keys
    >
      <div className="inventory-window-header" {...placement.dragProps}>
        <span className="inventory-window-title">🦾 Cyborgizacje — {surgeonName}</span>
        {typeof buyerId === 'string' && characterId !== null && (
          <button
            type="button"
            className="small-button chrome-clinic-sell-link"
            title={`Otwórz okno „Wymiana” z ${surgeonName} — skup za ${offer?.buyBackPct}% ceny katalogowej`}
            onClick={() => openMerchantAtToken(characterId, surgeonTokenId, buyerId)}
          >
            🤝 Sprzedaj chrom…
          </button>
        )}
        <button
          type="button"
          className="sheet-download chrome-clinic-help"
          title="Poradnik: cyborgizacja"
          aria-label="Poradnik: cyborgizacja"
          onClick={() => useHelpStore.getState().openTab('chrome')}
        >
          ?
        </button>
        <button
          type="button"
          className="sheet-close"
          onClick={close}
          title="Zamknij"
          aria-label="Zamknij cyborgizacje"
        >
          ✕
        </button>
      </div>

      <div className="inventory-window-body">
        {surgeon.chromeClinic !== true ? (
          <p className="inventory-empty">Ta osoba teraz nie wszczepia chromu.</p>
        ) : fightOn && !desk.isGm ? (
          <p className="inventory-empty">W trakcie walki nikt tu nie operuje.</p>
        ) : candidates.length === 0 ? (
          <p className="inventory-empty">
            Podejdź do Medyka — pacjent musi stać na wyciągnięcie ręki.
          </p>
        ) : (
          <>
            {candidates.length > 1 && (
              <label className="inventory-end">
                Pacjent
                <select
                  value={characterId ?? ''}
                  onChange={(event) => {
                    desk.setPatientId(event.target.value);
                    desk.refine({ id: null });
                  }}
                >
                  {candidates.map((token) => (
                    <option key={token.id} value={token.characterId!}>
                      {token.id === surgeon.id ? `${token.name} (sam sobie)` : token.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {desk.refusal && <p className="inventory-empty">{desk.refusal}</p>}
            {offer && <ClinicServices desk={desk} offer={offer} surgeonName={surgeonName} />}
          </>
        )}
      </div>
      <WindowResizeGrip resizeProps={placement.resizeProps} />
    </section>
  );
}

/** Usługi Medyka: zakładki, targ i filtry półki, lista i zamówienie. */
function ClinicServices({
  desk,
  offer,
  surgeonName,
}: {
  desk: ClinicDesk;
  offer: ChromeOfferResult;
  surgeonName: string;
}) {
  const inCombat = useCombatLocked();
  const { activeTab, byTab, spot, characterId, sheet, setFilters } = desk;
  const onShelf = activeTab === 'shelf';
  const generalHaggle =
    onShelf &&
    (offer.haggleDiscount ?? 0) > 0 &&
    sheet?.counterHaggle?.merchantId !== offer.merchantId;
  return (
    <>
      <nav className="chrome-clinic-tabs" role="tablist" aria-label="Usługi">
        {desk.visibleTabs.map((service) => (
          <button
            key={service}
            type="button"
            role="tab"
            aria-selected={activeTab === service}
            className={`chrome-clinic-tab${activeTab === service ? ' chrome-clinic-tab--on' : ''}`}
            disabled={byTab[service].length === 0}
            onClick={() => desk.openTab(service)}
          >
            {CPRED_CHROME_SERVICE_LABELS[service]}{' '}
            <span className="chrome-clinic-count">{byTab[service].length}</span>
          </button>
        ))}
      </nav>

      {spot && (onShelf || activeTab === 'backpack') && (
        <div className="compendium-install-target" role="status">
          <span>
            Miejsce: <strong>{chromeClinicSpotLabel(spot)}</strong>
          </span>
          <button
            type="button"
            className="small-button"
            onClick={desk.clearSpot}
            title="Pokaż wszystko, nie tylko to, co pasuje w to miejsce"
            aria-label="Pokaż wszystkie miejsca"
          >
            ✕
          </button>
        </div>
      )}

      {onShelf && offer.merchantId && characterId && (
        <CounterHaggle
          anchorId={characterId}
          merchantId={offer.merchantId}
          merchantName={surgeonName}
          saleCut={0}
          onlyBuyDiscount
          blockedHint={inCombat ? COMBAT_LOCKED_HINT : null}
        />
      )}
      {generalHaggle && (
        <p className="chrome-clinic-haggle-note" role="status">
          Aktywny targ: {offer.haggleDealName ?? 'Znajomości'} (−{offer.haggleDiscount}%) — działa
          na „Z półki”.
        </p>
      )}

      {onShelf && byTab.shelf.length > 0 && (
        <ClinicShelfFilters
          filters={desk.filters}
          families={desk.families}
          onChange={(patch) => setFilters((now) => ({ ...now, ...patch }))}
        />
      )}
      <ClinicItems desk={desk} />
      <ClinicOrder desk={desk} offer={offer} />
    </>
  );
}
