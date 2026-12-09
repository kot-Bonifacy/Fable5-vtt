import { useEffect, useRef, useState } from 'react';
import type {
  ExchangeChromeCutWire,
  ExchangeCounterpartView,
  InventoryItemRefWire,
} from '@vtt/shared';
import { CPRED_FIELD_CUT_BLOCK_MESSAGES, type CpredFieldCutBlock } from '@vtt/shared';
import { takeCallCup } from '../../call-cup.js';
import { clearNotices, notifyInfo, notifyRefusal } from '../../notices.js';
import { cutChrome, inventoryErrorText, takeInventory } from '../../socket.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { clampQty, formatEd, refOf } from './items.js';
import { OWN_DROP_ZONE, OwnInventoryColumn } from './OwnInventoryColumn.js';
import { TakeGrid } from './TakeGrid.js';

/**
 * Tryb `loot` okna „Wymiana” (38b, w jednym oknie od 46a) — ciało, które leży
 * albo nie żyje i nie ma właściciela. Bierze się od ręki, bez niczyjej zgody:
 * zaznaczenie z siatki (dwuklik, „← Weź”, przeciągnięcie na mój ekwipunek —
 * od 64c) albo „Zabierz wszystko” razem z gotówką.
 *
 * Ekwipunek ciała przyszedł z serwera razem z prawem do niego
 * (`exchange:counterparts`) — gracz nie zna karty cudzej figury. Po każdym
 * wzięciu lista przychodzi od nowa (`onChanged`), bo cudza karta nie jedzie do
 * gracza przez `character:upsert`.
 *
 * Etap 80: chrom ciała NPC-a stoi pod łupem („Chrom w ciele”) z „🔪 Wytnij” —
 * serwer wzywa do Testu WOLA + Koncentracja o PT montażu, kubek otwiera się od
 * razu, a lista przychodzi od nowa, gdy zapis ciała przesunie jego figurę.
 */
export function LootPane({
  anchorId,
  body,
  onChanged,
}: {
  anchorId: string;
  body: ExchangeCounterpartView;
  onChanged: () => void;
}) {
  const anchor = useCharacterStore((s) => s.characters[anchorId]);
  const [money, setMoney] = useState('');
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  const items = body.items ?? [];
  const purse = body.eddies ?? 0;
  const chrome = body.chrome ?? [];

  // Wynik Testu wycięcia zapisuje ciało — jego figura przychodzi od nowa,
  // a z nią ma przyjść nowa lista (jak skrzynia po Teście zamka, 46b2).
  const token = useTokenStore((s) => (body.tokenId ? s.tokens[body.tokenId] : undefined));
  const seen = useRef(token);
  useEffect(() => {
    if (seen.current === token) return;
    seen.current = token;
    onChanged();
  }, [token, onChanged]);

  async function cut(row: ExchangeChromeCutWire) {
    if (!body.tokenId) return;
    setBusy(true);
    const ack = await cutChrome({ characterId: anchorId, tokenId: body.tokenId, rowId: row.rowId });
    setBusy(false);
    if (!ack.ok || !ack.data) {
      notifyRefusal('exchange', inventoryErrorText(ack.ok ? 'BAD_REQUEST' : ack.error));
      return;
    }
    clearNotices('exchange');
    notifyInfo('Test WOLA + Koncentracja — rzuć kubkiem. Wezwanie czeka też na czacie.', {
      title: `Wycięcie: ${row.name}`,
      topic: 'exchange',
    });
    takeCallCup(ack.data.callMessageId);
  }
  // Wyłączony dron albo zniszczona wieżyczka (70f) to nie ciało — zaległość 14.11, pkt 5.
  const where = body.device ? 'W urządzeniu' : 'Przy ciele';

  async function take(refs: InventoryItemRefWire[], eddies: number) {
    if (!body.tokenId) return;
    setBusy(true);
    const ack = await takeInventory({
      fromTokenId: body.tokenId,
      toCharacterId: anchorId,
      items: refs,
      ...(eddies > 0 ? { eddies } : {}),
    });
    setBusy(false);
    if (!ack.ok) {
      notifyRefusal('exchange', inventoryErrorText(ack.error));
      return;
    }
    setMoney('');
    notifyInfo(`Zabrane na kartę: ${anchor?.name ?? 'twoja karta'}.`, { topic: 'exchange' });
    onChanged();
  }

  return (
    <>
      <div className="exchange-columns exchange-columns--two">
        {/* 46b2: mój ekwipunek z przeciąganiem na mapę („Stos”). */}
        <OwnInventoryColumn anchorId={anchorId} busy={busy} dropHover={hover === OWN_DROP_ZONE} />

        <div className="trade-zone">
          <p className="trade-column-title">
            {where}: {body.name}
          </p>
          <TakeGrid
            items={items}
            label={`${where}: ${body.name}`}
            busy={busy}
            {...(purse === 0
              ? {
                  emptyText:
                    chrome.length > 0 ? 'Rzeczy nie ma — został chrom.' : 'Nic tu już nie zostało.',
                }
              : {})}
            onTake={(refs) => void take(refs, 0)}
            onHoverZone={setHover}
          />
          {purse > 0 && (
            <div className="inventory-money">
              <button
                type="button"
                className="small-button"
                disabled={busy}
                title="Weź eurodolce — zostawia wpis w historii obu kart"
                aria-label="Weź eurodolce"
                onClick={() => void take([], clampQty(money, purse))}
              >
                ←
              </button>
              <span className="inventory-row-name">Gotówka</span>
              <span className="inventory-row-detail">{formatEd(purse)}</span>
              <input
                type="number"
                className="inventory-row-qty"
                min={1}
                max={purse}
                placeholder={String(purse)}
                aria-label="Ile eurodolców"
                value={money}
                onChange={(e) => setMoney(e.target.value)}
              />
            </div>
          )}
          {chrome.length > 0 && (
            <div className="loot-chrome">
              <p
                className="trade-column-title"
                title="Wycięcie to Test WOLA + Koncentracja o PT montażu. Wycięty chrom jest brudny — wszczepi go dopiero Medyk po Oczyszczeniu."
              >
                Chrom w ciele
              </p>
              <ul className="inventory-list" aria-label={`Chrom w ciele: ${body.name}`}>
                {chrome.map((row) => (
                  <li key={row.rowId} className="inventory-row">
                    <span className="inventory-row-name">{row.name}</span>
                    <span className="inventory-row-detail">
                      PT {row.dv}
                      {row.place ? ` · ${row.place}` : ''}
                    </span>
                    <button
                      type="button"
                      className="small-button"
                      disabled={busy || row.blocked !== undefined}
                      title={
                        row.blocked
                          ? (CPRED_FIELD_CUT_BLOCK_MESSAGES[row.blocked as CpredFieldCutBlock] ??
                            row.blocked)
                          : `Test WOLA + Koncentracja, PT ${row.dv}`
                      }
                      aria-label={`Wytnij: ${row.name}`}
                      onClick={() => void cut(row)}
                    >
                      🔪 Wytnij
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="trade-footer">
        <p className="inventory-hint">
          {body.device
            ? 'Unieszkodliwione urządzenie przeszukuje się od ręki — nikt nie musi się na to zgadzać.'
            : 'Ciało przeszukuje się od ręki — nikt nie musi się na to zgadzać.'}
        </p>
        <div className="inventory-actions">
          <button
            type="button"
            className="small-button small-button--primary"
            disabled={busy || (items.length === 0 && purse === 0)}
            title={
              body.device
                ? 'Zabierz z urządzenia wszystko naraz'
                : 'Zdejmij z ciała wszystko naraz, razem z gotówką'
            }
            onClick={() =>
              void take(
                items.map((item) => refOf(item)),
                purse,
              )
            }
          >
            Zabierz wszystko
          </button>
        </div>
      </div>
    </>
  );
}
