import { useEffect, useMemo, useState } from 'react';
import {
  CPRED_MELEE_REACH_M,
  CPRED_REPAIR_SHOP_ATTEMPTS,
  ROLE_GM,
  cpredRepairShopBill,
  formatWorkDuration,
  metresForRules,
  reachMetresBetweenTokens,
  type RepairShopOfferResult,
} from '@vtt/shared';
import { noteAck } from '../notices.js';
import { repairShopErrorText, repairShopOffer, repairShopRepair } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useCombatStore } from '../stores/combatStore.js';
import { useRepairShopStore } from '../stores/repairShopStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { useVehicleStore } from '../stores/vehicleStore.js';
import { useWindowPlacement } from '../window-placement.js';
import {
  REPAIR_SHOP_WINDOW_KEY,
  useWindowLayer,
  useWindowStackStore,
} from '../stores/windowStackStore.js';
import { formatEd } from './exchange/items.js';

/**
 * „🔧 Naprawa” — płatne zlecenie u technika-NPC-a (29.11), bliźniak okna
 * „🩺 Leczenie”.
 *
 * Okno pokazuje ofertę serwera (`repairshop:offer`): każdą startą sztukę
 * pancerza klienta i każde jego uszkodzone auto, z PT, czasem pracy i ceną.
 * Gracz odznacza, czego nie chce; rachunek to suma cen, liczona tą samą
 * `cpredRepairShopBill`, którą serwer sprawdza zapłatę (`expectTotal`).
 * Testy rzuca serwer z karty technika i poprawia do skutku; okno je tylko zleca.
 */
export function RepairShopWindow() {
  const techTokenId = useRepairShopStore((s) => s.techTokenId);
  const close = useRepairShopStore((s) => s.close);
  const tokens = useTokenStore((s) => s.tokens);
  const scene = useSceneStore((s) => s.effectiveScene);
  const user = useAuthStore((s) => s.user);
  const fightOn = useCombatStore((s) => (s.combat?.round ?? 0) >= 1);
  const vehicles = useVehicleStore((s) => s.vehicles);
  const placement = useWindowPlacement('repairshop', () => ({ x: 300, y: 160 }));
  // Nad kartą postaci albo pod nią — kto ostatnio kliknięty (02.12).
  const layer = useWindowLayer(REPAIR_SHOP_WINDOW_KEY);
  const isGm = user?.role === ROLE_GM;
  const tech = techTokenId ? tokens[techTokenId] : undefined;

  const candidates = useMemo(() => {
    if (!tech || !scene || tech.sceneId !== scene.id) return [];
    return Object.values(tokens).filter(
      (token) =>
        token.id !== tech.id &&
        token.sceneId === tech.sceneId &&
        typeof token.characterId === 'string' &&
        !token.container &&
        (isGm || token.ownerId === user?.id) &&
        metresForRules(reachMetresBetweenTokens(token, tech, scene)) <= CPRED_MELEE_REACH_M,
    );
  }, [tokens, tech, scene, isGm, user?.id]);

  const [clientId, setClientId] = useState<string | null>(null);
  const clientToken =
    candidates.find((token) => token.characterId === clientId) ?? candidates[0] ?? null;
  const characterId = clientToken?.characterId ?? null;
  // Karta klienta albo jego auto po zapisie — oferta liczy się od nowa.
  const sheetStamp = useCharacterStore((s) =>
    characterId ? (s.characters[characterId]?.data ?? null) : null,
  );
  const vehicleStamp = useMemo(
    () =>
      Object.values(vehicles)
        .filter((vehicle) => vehicle.ownerCharacterId === characterId)
        .map((vehicle) => JSON.stringify(vehicle.system))
        .join('|'),
    [vehicles, characterId],
  );

  const [offer, setOffer] = useState<RepairShopOfferResult | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [unchecked, setUnchecked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!techTokenId || !characterId) {
      setOffer(null);
      return;
    }
    let alive = true;
    void repairShopOffer({ techTokenId, characterId }).then((ack) => {
      if (!alive) return;
      if (ack.ok && ack.data) {
        setOffer(ack.data);
        setRefusal(null);
      } else {
        setOffer(null);
        setRefusal(ack.ok ? null : repairShopErrorText(ack.error));
      }
    });
    return () => {
      alive = false;
    };
  }, [techTokenId, characterId, sheetStamp, vehicleStamp, tech?.repairShop]);

  useEffect(() => {
    setUnchecked([]);
  }, [characterId]);

  if (!techTokenId || !tech) return null;
  const techName = offer?.techName ?? tech.name;

  const selected = offer
    ? offer.items.filter((item) => !unchecked.includes(item.id)).map((item) => item.id)
    : [];
  const billed = offer ? cpredRepairShopBill(offer, selected) : null;
  const total = billed?.ok ? billed.bill.total : 0;
  const short = offer !== null && total > offer.eddies;

  async function pay() {
    if (!techTokenId || !characterId || !billed?.ok) return;
    setBusy(true);
    const ack = await repairShopRepair({
      techTokenId,
      characterId,
      items: selected,
      expectTotal: total,
    });
    setBusy(false);
    if (!noteAck('character', ack, repairShopErrorText)) return;
    setUnchecked([]);
  }

  function toggle(id: string) {
    setUnchecked((list) => (list.includes(id) ? list.filter((row) => row !== id) : [...list, id]));
  }

  return (
    <section
      ref={placement.ref}
      className="inventory-window clinic-window repairshop-window"
      style={{ ...placement.style, zIndex: layer }}
      onPointerDown={() => useWindowStackStore.getState().raise(REPAIR_SHOP_WINDOW_KEY)}
      aria-label={`Naprawa: ${techName}`}
    >
      <div className="inventory-window-header" {...placement.dragProps}>
        <span className="inventory-window-title">🔧 Naprawa — {techName}</span>
        <button
          type="button"
          className="sheet-close"
          onClick={close}
          title="Zamknij"
          aria-label="Zamknij naprawę"
        >
          ✕
        </button>
      </div>

      <div className="inventory-window-body">
        {tech.repairShop !== true ? (
          <p className="inventory-empty">Teraz nie przyjmuje napraw.</p>
        ) : fightOn && !isGm ? (
          <p className="inventory-empty">W trakcie walki nikt tu nie naprawia.</p>
        ) : candidates.length === 0 ? (
          <p className="inventory-empty">Podejdź do technika — na wyciągnięcie ręki.</p>
        ) : (
          <>
            {candidates.length > 1 && (
              <label className="inventory-end">
                Klient
                <select
                  value={characterId ?? ''}
                  onChange={(event) => setClientId(event.target.value)}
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
                  <p className="inventory-empty">{offer.clientName}: nie ma czego naprawiać.</p>
                )}
                {offer.items.length > 0 && (
                  <ul className="clinic-items">
                    {offer.items.map((item) => (
                      <li key={item.id}>
                        <label
                          title={`${item.state} · ${item.skillName} PT ${item.dv}, ${formatWorkDuration(item.minutes)} pracy; Test rzuca technik`}
                        >
                          <input
                            type="checkbox"
                            checked={!unchecked.includes(item.id)}
                            disabled={busy}
                            onChange={() => toggle(item.id)}
                          />
                          <span className="clinic-item-name">
                            {item.kind === 'vehicle' ? '🚗 ' : ''}
                            {item.label}
                          </span>
                          <span className="clinic-item-dv">{formatEd(item.price)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="clinic-footer">
                  <span className="clinic-cash">Gotówka: {formatEd(offer.eddies)}</span>
                  <button
                    type="button"
                    className="small-button"
                    disabled={busy || !billed?.ok || short}
                    title={
                      short
                        ? 'Za mało eurodolców — technik nie naprawia na kredyt'
                        : `Płatne z góry; oblany Test to połowa czasu i próba od nowa, po ${CPRED_REPAIR_SHOP_ATTEMPTS} porażkach zwrot`
                    }
                    onClick={() => void pay()}
                  >
                    Zapłać i napraw — {formatEd(total)}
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
