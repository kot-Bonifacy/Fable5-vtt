import { useEffect, useMemo, useState } from 'react';
import {
  CPRED_MELEE_REACH_M,
  ROLE_GM,
  cpredClinicBill,
  metresForRules,
  reachMetresBetweenTokens,
  type ClinicOfferResult,
} from '@vtt/shared';
import { noteAck } from '../notices.js';
import { clinicErrorText, clinicOffer, clinicTreat } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useClinicStore } from '../stores/clinicStore.js';
import { useCombatStore } from '../stores/combatStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { useWindowPlacement } from '../window-placement.js';
import {
  CLINIC_WINDOW_KEY,
  useWindowLayer,
  useWindowStackStore,
} from '../stores/windowStackStore.js';
import { formatEd } from './exchange/items.js';

/**
 * „🩺 Leczenie” — płatna wizyta u lekarza-NPC-a (etap 66h2, s. 225).
 *
 * Okno pokazuje ofertę serwera (`clinic:offer`): Ustabilizowanie, gdy
 * potrzebne, i Leczenie każdej Rany Umiejętnością, którą lekarz zna najlepiej,
 * z PT. Gracz odznacza, czego nie chce; cena to próg najwyższego PT
 * zaznaczonych (reszta w cenie), nocleg osobno. Rachunek liczy ta sama
 * `cpredClinicBill`, którą serwer sprawdza zapłatę, a suma jedzie jako
 * `expectTotal`. Testy rzuca serwer z karty lekarza; okno tylko je zleca.
 *
 * Pacjent to własna postać przy lekarzu (MG — każda figura z kartą obok).
 */
export function ClinicWindow() {
  const doctorTokenId = useClinicStore((s) => s.doctorTokenId);
  const close = useClinicStore((s) => s.close);
  const tokens = useTokenStore((s) => s.tokens);
  const scene = useSceneStore((s) => s.effectiveScene);
  const user = useAuthStore((s) => s.user);
  const fightOn = useCombatStore((s) => (s.combat?.round ?? 0) >= 1);
  const placement = useWindowPlacement('clinic', () => ({ x: 280, y: 140 }));
  // Nad kartą postaci albo pod nią — kto ostatnio kliknięty (02.12).
  const layer = useWindowLayer(CLINIC_WINDOW_KEY);
  const isGm = user?.role === ROLE_GM;
  const doctor = doctorTokenId ? tokens[doctorTokenId] : undefined;

  // Pacjenci na wyciągnięcie ręki od lekarza — serwer i tak mierzy sam.
  const candidates = useMemo(() => {
    if (!doctor || !scene || doctor.sceneId !== scene.id) return [];
    return Object.values(tokens).filter(
      (token) =>
        token.id !== doctor.id &&
        token.sceneId === doctor.sceneId &&
        typeof token.characterId === 'string' &&
        !token.container &&
        (isGm || token.ownerId === user?.id) &&
        metresForRules(reachMetresBetweenTokens(token, doctor, scene)) <= CPRED_MELEE_REACH_M,
    );
  }, [tokens, doctor, scene, isGm, user?.id]);

  const [patientId, setPatientId] = useState<string | null>(null);
  const patientToken =
    candidates.find((token) => token.characterId === patientId) ?? candidates[0] ?? null;
  const characterId = patientToken?.characterId ?? null;
  // Karta pacjenta po zapisie (Leczenie, zapłata) — oferta liczy się od nowa.
  // Przy MG i właścicielu karta jest w składzie; nowy obiekt `data` = nowy zapis.
  const sheetStamp = useCharacterStore((s) =>
    characterId ? (s.characters[characterId]?.data ?? null) : null,
  );

  const [offer, setOffer] = useState<ClinicOfferResult | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [unchecked, setUnchecked] = useState<string[]>([]);
  const [night, setNight] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!doctorTokenId || !characterId) {
      setOffer(null);
      return;
    }
    let alive = true;
    void clinicOffer({ doctorTokenId, characterId }).then((ack) => {
      if (!alive) return;
      if (ack.ok && ack.data) {
        setOffer(ack.data);
        setRefusal(null);
      } else {
        setOffer(null);
        setRefusal(ack.ok ? null : clinicErrorText(ack.error));
      }
    });
    return () => {
      alive = false;
    };
  }, [doctorTokenId, characterId, sheetStamp, doctor?.clinic]);

  // Nowy pacjent zaczyna z całym pakietem.
  useEffect(() => {
    setUnchecked([]);
    setNight(false);
  }, [characterId]);

  if (!doctorTokenId || !doctor) return null;
  const doctorName = offer?.doctorName ?? doctor.name;

  const selected = offer
    ? offer.items.filter((item) => !unchecked.includes(item.id)).map((item) => item.id)
    : [];
  const billed = offer ? cpredClinicBill(offer, selected, night) : null;
  const total = billed?.ok ? billed.bill.total : 0;
  const short = offer !== null && total > offer.eddies;

  async function pay() {
    if (!doctorTokenId || !characterId || !billed?.ok) return;
    setBusy(true);
    const ack = await clinicTreat({
      doctorTokenId,
      characterId,
      items: selected,
      night,
      expectTotal: total,
    });
    setBusy(false);
    if (!noteAck('character', ack, clinicErrorText)) return;
    setUnchecked([]);
    setNight(false);
  }

  function toggle(id: string) {
    setUnchecked((list) => (list.includes(id) ? list.filter((row) => row !== id) : [...list, id]));
  }

  return (
    <section
      ref={placement.ref}
      className="inventory-window clinic-window"
      style={{ ...placement.style, zIndex: layer }}
      onPointerDown={() => useWindowStackStore.getState().raise(CLINIC_WINDOW_KEY)}
      aria-label={`Leczenie: ${doctorName}`}
    >
      <div className="inventory-window-header" {...placement.dragProps}>
        <span className="inventory-window-title">🩺 Leczenie — {doctorName}</span>
        <button
          type="button"
          className="sheet-close"
          onClick={close}
          title="Zamknij"
          aria-label="Zamknij leczenie"
        >
          ✕
        </button>
      </div>

      <div className="inventory-window-body">
        {doctor.clinic !== true ? (
          <p className="inventory-empty">Teraz nie przyjmuje pacjentów.</p>
        ) : fightOn && !isGm ? (
          <p className="inventory-empty">W trakcie walki nikt tu nie leczy.</p>
        ) : candidates.length === 0 ? (
          <p className="inventory-empty">
            Podejdź do lekarza — pacjent musi stać na wyciągnięcie ręki.
          </p>
        ) : (
          <>
            {candidates.length > 1 && (
              <label className="inventory-end">
                Pacjent
                <select
                  value={characterId ?? ''}
                  onChange={(event) => setPatientId(event.target.value)}
                >
                  {candidates.map((token) => (
                    <option key={token.id} value={token.characterId!}>
                      {token.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {refusal && <p className="inventory-empty">{refusal}</p>}
            {offer && (
              <>
                {offer.items.length === 0 && (
                  <p className="inventory-empty">{offer.patientName}: nie ma czego leczyć.</p>
                )}
                {offer.items.length > 0 && (
                  <ul className="clinic-items">
                    {offer.items.map((item) => (
                      <li key={item.id}>
                        <label title={`${item.skillName}, Test rzuca lekarz`}>
                          <input
                            type="checkbox"
                            checked={!unchecked.includes(item.id)}
                            disabled={busy}
                            onChange={() => toggle(item.id)}
                          />
                          <span className="clinic-item-name">{item.label}</span>
                          <span className="clinic-item-dv">PT {item.dv}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                {offer.skipped.length > 0 && (
                  <ul className="clinic-items clinic-items--skipped">
                    {offer.skipped.map((row) => (
                      <li key={row.label} title={row.reason}>
                        <span className="clinic-item-name">{row.label}</span>
                        <span className="clinic-item-dv">nie leczy</span>
                      </li>
                    ))}
                  </ul>
                )}
                <label
                  className="clinic-night"
                  title="Łóżko na noc: po zabiegach dzień odpoczynku, jak „Dzień odpoczynku” na karcie"
                >
                  <input
                    type="checkbox"
                    checked={night}
                    disabled={busy}
                    onChange={(event) => setNight(event.target.checked)}
                  />
                  <span className="clinic-item-name">Nocleg</span>
                  <span className="clinic-item-dv">{formatEd(offer.nightPrice)}</span>
                </label>
                <div className="clinic-footer">
                  <span
                    className="clinic-cash"
                    title="Płaci się za zabieg o najwyższym PT, reszta w cenie"
                  >
                    Gotówka: {formatEd(offer.eddies)}
                  </span>
                  <button
                    type="button"
                    className="small-button"
                    disabled={busy || !billed?.ok || short}
                    title={
                      short
                        ? 'Za mało eurodolców — lekarz nie leczy na kredyt'
                        : 'Płatne z góry, bez zwrotów przy nieudanym Teście'
                    }
                    onClick={() => void pay()}
                  >
                    Zapłać i lecz — {formatEd(total)}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
