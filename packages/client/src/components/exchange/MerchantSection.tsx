import { useEffect, useMemo, useState } from 'react';
import type {
  CpredAssortmentCategory,
  CpredAssortmentLevel,
  CpredMerchantAssortment,
  CreatureTemperament,
  MerchantAnimalOfferView,
  MerchantAnimalPayload,
  MerchantRowOverlay,
  MerchantSettings,
  MerchantShelfRowView,
  MerchantView,
} from '@vtt/shared';
import {
  CPRED_ANIMAL_PRICE_MAX,
  CPRED_ASSORTMENT_CATEGORIES,
  CPRED_ASSORTMENT_OPT_IN,
  CPRED_ASSORTMENT_CATEGORY_LABELS,
  CPRED_ASSORTMENT_DEFAULT,
  CREATURE_TEMPERAMENTS,
  CREATURE_TEMPERAMENT_HINTS,
  CREATURE_TEMPERAMENT_LABELS,
  ITEM_ROWS_MAX,
  SHOP_TIERS,
  SHOP_TIER_LABELS,
  MERCHANT_BUY_BACK_MAX,
  MERCHANT_PRICE_MUL_MAX,
  MERCHANT_SIGN_MAX,
  cpredAssortmentCyberware,
  entryPrice,
  isAnimalEntry,
  isCpredAnimalPrice,
  shopTierOf,
} from '@vtt/shared';
import { confirmDestructive } from '../../confirm.js';
import { noteAck, notifyRefusal } from '../../notices.js';
import {
  configMerchant,
  merchantErrorText,
  setMerchantAnimal,
  setMerchantRow,
  viewMerchant,
} from '../../socket.js';
import { shopTierContextOf, useCompendiumStore } from '../../stores/compendiumStore.js';
import { useExchangeStore } from '../../stores/exchangeStore.js';
import { ItemViewIcon } from '../ItemIcons.js';
import { AnimalPortrait } from '../AnimalOffer.js';
import { InlineNotice } from '../NoticeColumn.js';
import { PortraitPicker } from '../PortraitPicker.js';
import { formatEd } from './items.js';

/**
 * Sekcja „Sklep” w karcie NPC-a (etap 46a, tylko MG).
 *
 * Handlarz to zwykła karta NPC-a z wierszem `Merchant` — towarem jest jej
 * ekwipunek, więc MG dopisuje towar tak, jak dopisuje rzeczy każdej karcie,
 * a tutaj mówi tylko, **jak** sklep sprzedaje: szyld, „Otwarte”, przy figurze
 * albo zdalnie, między sesjami, mnożnik ceny, odkup i kasę „bez dna”. Przy
 * każdym wierszu towaru: „∞” (kopie bez końca), „ukryty” (gracz go nie
 * dostaje — filtr serwera, nie CSS) i własna cena (bez mnożnika).
 *
 * Ustawienia nie jadą autozapisem karty — to decyzja MG (umowa `eddies`,
 * `playReady`), więc każdy przełącznik to osobne `merchant:config`.
 */
export function MerchantSection({ characterId }: { characterId: string }) {
  const shop = useExchangeStore((s) => s.shops.find((row) => row.characterId === characterId));
  const view = useExchangeStore((s) => (shop ? s.shelves[shop.id] : undefined));
  const entries = useCompendiumStore((s) => s.entries);
  const shopTierOverrides = useCompendiumStore((s) => s.shopTierOverrides);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const [busy, setBusy] = useState(false);

  const chromeLevel = view?.assortment?.categories.cyberware ?? 0;
  const chromeOffered = useMemo(() => {
    if (!view?.assortment || chromeLevel <= 0) return 0;
    return cpredAssortmentCyberware(
      Object.values(entries),
      view.assortment,
      shopTierContextOf(shopTierOverrides, weaponTypeById),
    ).filter((entry) => entryPrice(entry) !== null).length;
  }, [entries, view?.assortment, chromeLevel, shopTierOverrides, weaponTypeById]);

  useEffect(() => {
    if (!shop) return;
    let alive = true;
    void viewMerchant(shop.id).then((ack) => {
      if (!alive) return;
      if (ack.ok && ack.data) useExchangeStore.getState().applyShelf(ack.data.merchant);
      else if (!ack.ok) notifyRefusal('character', merchantErrorText(ack.error));
    });
    return () => {
      alive = false;
    };
  }, [shop?.id]);

  async function config(merchant: Partial<MerchantSettings> | null) {
    setBusy(true);
    const ack = await configMerchant({ characterId, merchant });
    setBusy(false);
    noteAck('character', ack, merchantErrorText);
  }

  async function configAssortment(assortment: CpredMerchantAssortment | null) {
    setBusy(true);
    const ack = await configMerchant({ characterId, merchant: {}, assortment });
    setBusy(false);
    noteAck('character', ack, merchantErrorText);
  }

  if (!shop) {
    return (
      <div className="cp-panel cp-shop">
        <div className="cp-field cp-field--notch">
          <span className="cp-label">Sklep</span>
          <button
            type="button"
            className="cp-add"
            disabled={busy}
            title="Ta karta zostaje handlarzem — jej ekwipunek to towar. Sklep startuje zamknięty."
            onClick={() => void config({})}
          >
            🛒 Zrób z niego handlarza
          </button>
        </div>
      </div>
    );
  }

  const settings = view?.settings;
  return (
    <div className="cp-panel cp-shop" data-testid="merchant-section">
      <div className="cp-field cp-field--notch cp-shop-head">
        <span className="cp-label">Sklep</span>
        <label className="cp-shop-toggle">
          <input
            type="checkbox"
            checked={settings?.open ?? false}
            disabled={busy || !settings}
            onChange={(e) => void config({ open: e.target.checked })}
          />
          Otwarte
        </label>
        <button
          type="button"
          className="cp-add"
          disabled={busy}
          title="Karta przestaje być handlarzem — ekwipunek zostaje, ustawienia i oznaczenia wierszy znikają"
          onClick={() => {
            if (confirmDestructive('Ta karta przestanie być handlarzem.')) void config(null);
          }}
        >
          Przestań handlować
        </button>
      </div>
      {settings && <SettingsFields settings={settings} busy={busy} onChange={config} />}
      {chromeLevel > 0 &&
        settings &&
        (settings.access === 'remote' || settings.betweenSessions) && (
          <InlineNotice
            tone="warn"
            title="Półka chromu"
            className="cp-shop-chrome-warn"
            role="status"
          >
            Półka chromu działa wyłącznie przy figurze na mapie (okno Cyborgizacje) — nie w doku
            zdalnym ani między sesjami.
          </InlineNotice>
        )}
      {view && (
        <AssortmentFields
          assortment={view.assortment}
          offered={view.rows.filter((row) => row.catalog && row.price !== null).length}
          chromeOffered={chromeOffered}
          hasChromeCategory={chromeLevel > 0}
          busy={busy}
          onChange={configAssortment}
        />
      )}
      {view && <AnimalStock merchantId={shop.id} view={view} onLevel={configAssortment} />}
      {view && <ShopRows merchantId={shop.id} rows={view.rows.filter((row) => !row.catalog)} />}
      <p className="cp-shop-hint">
        Towar to ekwipunek tej karty — dopisujesz go w Broni, Pancerzu i Wyposażeniu. Broń i pancerz
        nie mają ilości: pięć pistoletów to pięć wierszy albo jeden wiersz „∞”. Karta mieści{' '}
        {ITEM_ROWS_MAX} wierszy na listę.
      </p>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  title,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  title: string;
  disabled: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      setDraft(String(value));
      return;
    }
    if (parsed !== value) onCommit(parsed);
  };
  return (
    <label className="cp-shop-number" title={title}>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={draft}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </label>
  );
}

function SettingsFields({
  settings,
  busy,
  onChange,
}: {
  settings: MerchantSettings;
  busy: boolean;
  onChange: (patch: Partial<MerchantSettings>) => Promise<void>;
}) {
  const [sign, setSign] = useState(settings.sign);
  useEffect(() => setSign(settings.sign), [settings.sign]);
  return (
    <div className="cp-shop-settings">
      <label className="cp-shop-sign">
        Szyld
        <input
          type="text"
          maxLength={MERCHANT_SIGN_MAX}
          value={sign}
          placeholder="pusty — nazwa figury"
          disabled={busy}
          aria-label="Szyld"
          onChange={(e) => setSign(e.target.value)}
          onBlur={() => {
            if (sign.trim() !== settings.sign) void onChange({ sign });
          }}
        />
      </label>
      <label
        className="cp-shop-access"
        title="Przy figurze — kupuje się na wyciągnięcie ręki; zdalny — z doku „Sklepy” w rogu mapy, bez figury"
      >
        Gdzie
        <select
          value={settings.access}
          disabled={busy}
          aria-label="Gdzie sprzedaje"
          onChange={(e) => void onChange({ access: e.target.value as MerchantSettings['access'] })}
        >
          <option value="reach">przy figurze</option>
          <option value="remote">zdalny</option>
        </select>
      </label>
      <NumberField
        label="Cena %"
        value={settings.priceMul}
        min={1}
        max={MERCHANT_PRICE_MUL_MAX}
        title="Procent ceny katalogowej przy sprzedaży graczom (100 = katalog)"
        disabled={busy}
        onCommit={(priceMul) => void onChange({ priceMul })}
      />
      <NumberField
        label="Odkup %"
        value={settings.buyBackPct}
        min={0}
        max={MERCHANT_BUY_BACK_MAX}
        title="Ile procent ceny katalogowej handlarz płaci za rzecz gracza (0 — nie skupuje)"
        disabled={busy}
        onCommit={(buyBackPct) => void onChange({ buyBackPct })}
      />
      <label
        className="cp-shop-toggle"
        title="Handlarz płaci zawsze, a jego karta nie zapisuje ruchów gotówki"
      >
        <input
          type="checkbox"
          checked={settings.cashInfinite}
          disabled={busy}
          onChange={(e) => void onChange({ cashInfinite: e.target.checked })}
        />
        Kasa bez dna
      </label>
      <label
        className="cp-shop-toggle"
        title="Gracz kupuje tu także na ekranie „Między sesjami” — bez mapy i bez zasięgu"
      >
        <input
          type="checkbox"
          checked={settings.betweenSessions}
          disabled={busy}
          onChange={(e) => void onChange({ betweenSessions: e.target.checked })}
        />
        Między sesjami
      </label>
    </div>
  );
}

/** „1 pozycja”, „3 pozycje”, „12 pozycji”. */
function positionsWord(count: number): string {
  if (count === 1) return 'pozycja';
  const tens = count % 100;
  const units = count % 10;
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? 'pozycje' : 'pozycji';
}

/** „1 wszczep”, „3 wszczepy”, „90 wszczepów”. */
function implantsWord(count: number): string {
  if (count === 1) return 'wszczep';
  const tens = count % 100;
  const units = count % 10;
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? 'wszczepy' : 'wszczepów';
}

/** „—” (nie handluje) i poziomy dostępności 1–4 z nazwami z Kompendium. */
function LevelOptions() {
  return (
    <>
      <option value={0}>— nie handluje</option>
      {SHOP_TIERS.map((tier) => (
        <option key={tier} value={tier}>
          {tier} · {SHOP_TIER_LABELS[tier]}
        </option>
      ))}
    </>
  );
}

/**
 * Asortyment z kompendium (zlecenie MG z 02.11.2026): poziom dostępności dla
 * „pozostałych” i — po kategorii — własny, który go zastępuje. Wpisy w zakresie
 * stoją u gracza na półce jako „∞” obok towaru z karty, a skup bierze tylko
 * rzeczy z zakresu. Wyłączony — półka to wyłącznie ekwipunek karty.
 */
function AssortmentFields({
  assortment,
  offered,
  chromeOffered,
  hasChromeCategory,
  busy,
  onChange,
}: {
  assortment: CpredMerchantAssortment | null;
  offered: number;
  chromeOffered: number;
  hasChromeCategory: boolean;
  busy: boolean;
  onChange: (assortment: CpredMerchantAssortment | null) => Promise<void>;
}) {
  function setCategory(category: CpredAssortmentCategory, raw: string) {
    if (!assortment) return;
    const categories = { ...assortment.categories };
    if (raw === '') delete categories[category];
    else categories[category] = Number(raw) as CpredAssortmentLevel;
    void onChange({ ...assortment, categories });
  }

  return (
    <div className="cp-shop-assortment" data-testid="merchant-assortment">
      <label
        className="cp-shop-toggle"
        title="Handlarz sprzedaje z kompendium wszystko w swoim zakresie (bez dna) i skupuje tylko rzeczy z zakresu"
      >
        <input
          type="checkbox"
          checked={assortment !== null}
          disabled={busy}
          onChange={(e) => void onChange(e.target.checked ? CPRED_ASSORTMENT_DEFAULT : null)}
        />
        Asortyment z kompendium
      </label>
      {assortment && (
        <>
          <span className="cp-shop-assortment-count">
            {hasChromeCategory
              ? `${offered} ${positionsWord(offered)} w Wymianie · ${chromeOffered} ${implantsWord(chromeOffered)} w oknie Cyborgizacje`
              : `${offered} ${positionsWord(offered)} na półce`}
          </span>
          <div className="cp-shop-assortment-grid">
            <label
              className="cp-shop-access"
              title="Poziom każdej kategorii, której nie ustawiasz osobno"
            >
              Pozostałe kategorie
              <select
                value={assortment.base}
                disabled={busy}
                aria-label="Poziom: pozostałe kategorie"
                onChange={(e) =>
                  void onChange({
                    ...assortment,
                    base: Number(e.target.value) as CpredAssortmentLevel,
                  })
                }
              >
                <LevelOptions />
              </select>
            </label>
            {CPRED_ASSORTMENT_CATEGORIES.map((category) => {
              const level = assortment.categories[category];
              return (
                <label key={category} className="cp-shop-access">
                  {CPRED_ASSORTMENT_CATEGORY_LABELS[category]}
                  <select
                    value={level === undefined ? '' : String(level)}
                    disabled={busy}
                    aria-label={`Poziom: ${CPRED_ASSORTMENT_CATEGORY_LABELS[category]}`}
                    onChange={(e) => setCategory(category, e.target.value)}
                  >
                    <option value="">
                      {/* Etap 77b: półkę chromu daje tylko osobny poziom
                          (`cpredAssortmentCyberware`); skup chromu bez niego
                          idzie poziomem pozostałych — mówi o tym opis niżej. */}
                      {category === 'cyberware'
                        ? 'nie wszczepia'
                        : CPRED_ASSORTMENT_OPT_IN.includes(category)
                          ? 'nie prowadzi'
                          : 'jak pozostałe'}
                    </option>
                    <LevelOptions />
                  </select>
                </label>
              );
            })}
          </div>
          <p className="cp-shop-hint">
            Poziom handlarza nie zależy od poziomu odblokowanego w kampanii. Amunicji z kompendium
            handlarz nie wystawia — połóż ją na karcie jako wiersz „∞”; jej skup idzie poziomem
            pozostałych. Pojazdy prowadzi tylko handlarz z osobnym poziomem — gracz kupuje je w
            salonie pod półką, a sprzedać ich nie może. Tak samo „Ulepszenia pojazdów”: handlarz z
            tym poziomem to warsztat — montuje ulepszenia w aucie gracza i naprawia auta (50 ed za
            PUK). „Cyborgizacje” to półka Medyka z Chirurgią, który przyjmuje pacjentów: wszczepy z
            operacją w cenie wystawia jego okno „🦾 Cyborgizacje…”, nie „Wymiana”. Bez osobnego
            poziomu skup chromu idzie poziomem pozostałych.
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Zwierzęta na sprzedaż (etap 87). Każde jest jedno i ma własny portret, więc
 * nowe dodaje się wyborem portretu z puli; charakter i cenę zmienia się potem
 * przy wierszu. Kupione znika z listy samo.
 */
function AnimalStock({
  merchantId,
  view,
  onLevel,
}: {
  merchantId: string;
  view: MerchantView;
  onLevel: (assortment: CpredMerchantAssortment) => Promise<void>;
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const shopTierOverrides = useCompendiumStore((s) => s.shopTierOverrides);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const animals = view.animals ?? [];
  const species = Object.values(entries).filter(isAnimalEntry);
  const [entryId, setEntryId] = useState('');
  const picked = species.find((entry) => entry.id === entryId) ?? species[0];
  // Najniższy poziom „Zwierzęta”, przy którym gracze zobaczą całą ladę.
  const needed = animals.reduce<CpredAssortmentLevel>((top, offer) => {
    const entry = offer.belowTier ? entries[offer.entryId] : undefined;
    if (!entry) return top;
    const tier = shopTierOf(entry, shopTierContextOf(shopTierOverrides, weaponTypeById));
    return tier > top ? tier : top;
  }, 0);

  async function change(payload: Omit<MerchantAnimalPayload, 'merchantId'>): Promise<boolean> {
    const ack = await setMerchantAnimal({ merchantId, ...payload });
    noteAck('character', ack, merchantErrorText);
    return ack.ok;
  }

  return (
    <div className="cp-shop-animals" data-testid="merchant-animals">
      <div className="cp-shop-animals-head">
        <span title="Każde zwierzę to jedna sztuka z własnym portretem — kupione znika z lady">
          Zwierzęta na sprzedaż ({animals.length})
        </span>
        {species.length > 1 ? (
          <select
            value={picked?.id ?? ''}
            aria-label="Jakie zwierzę dodać"
            onChange={(e) => setEntryId(e.target.value)}
          >
            {species.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        ) : null}
        {picked ? (
          <PortraitPicker
            npc
            label="＋ Dodaj zwierzę"
            onPick={(portraitUrl) => change({ animal: { entryId: picked.id, portraitUrl } })}
          />
        ) : null}
      </div>
      {needed > 0 && view.assortment ? (
        <InlineNotice tone="warn" title="Gracze nie widzą zwierząt" role="status">
          Handlarz ma za niski poziom „Zwierzęta”.{' '}
          <button
            type="button"
            className="small-button"
            onClick={() =>
              void onLevel({
                ...view.assortment!,
                categories: { ...view.assortment!.categories, animal: needed },
              })
            }
          >
            Ustaw {needed}
          </button>
        </InlineNotice>
      ) : null}
      {animals.length > 0 ? (
        <ul className="cp-shop-rows">
          {animals.map((offer) => (
            <AnimalStockRow key={offer.id} offer={offer} onChange={change} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function AnimalStockRow({
  offer,
  onChange,
}: {
  offer: MerchantAnimalOfferView;
  onChange: (payload: Omit<MerchantAnimalPayload, 'merchantId'>) => Promise<boolean>;
}) {
  const [price, setPrice] = useState('');
  useEffect(() => setPrice(offer.ownPrice?.toString() ?? ''), [offer.ownPrice]);

  function commitPrice() {
    const next = price.trim() === '' ? null : Number(price);
    if (next === (offer.ownPrice ?? null)) return;
    if (next !== null && !isCpredAnimalPrice(next)) {
      setPrice(offer.ownPrice?.toString() ?? '');
      return;
    }
    void onChange({ animalId: offer.id, animal: { price: next } });
  }

  return (
    <li>
      <AnimalPortrait url={offer.portraitUrl} name={offer.name} />
      <span className="cp-shop-name">{offer.name}</span>
      <select
        value={offer.temperament}
        aria-label="Charakter zwierzęcia"
        title={CREATURE_TEMPERAMENT_HINTS[offer.temperament]}
        onChange={(e) =>
          void onChange({
            animalId: offer.id,
            animal: { temperament: e.target.value as CreatureTemperament },
          })
        }
      >
        {CREATURE_TEMPERAMENTS.map((id) => (
          <option key={id} value={id}>
            {CREATURE_TEMPERAMENT_LABELS[id]}
          </option>
        ))}
      </select>
      <input
        type="number"
        className="cp-shop-override"
        min={0}
        max={CPRED_ANIMAL_PRICE_MAX}
        value={price}
        placeholder={String(offer.price)}
        aria-label="Cena zwierzęcia"
        title="Własna cena w ed, bez „Cena %”. Puste pole — cena z Kompendium."
        onChange={(e) => setPrice(e.target.value)}
        onBlur={commitPrice}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitPrice();
        }}
      />
      <button
        type="button"
        className="small-button"
        aria-label={`Zdejmij z lady: ${offer.name}`}
        title="Zdejmij z lady"
        onClick={() => void onChange({ animalId: offer.id, animal: null })}
      >
        ×
      </button>
    </li>
  );
}

function overlayOf(row: MerchantShelfRowView): MerchantRowOverlay {
  return {
    ...(row.infinite ? { infinite: true as const } : {}),
    ...(row.hidden ? { hidden: true as const } : {}),
    ...(row.priceOverride !== undefined ? { price: row.priceOverride } : {}),
  };
}

function ShopRows({ merchantId, rows }: { merchantId: string; rows: MerchantShelfRowView[] }) {
  async function patch(row: MerchantShelfRowView, change: Partial<MerchantRowOverlay>) {
    const next: MerchantRowOverlay = { ...overlayOf(row), ...change };
    for (const key of Object.keys(change) as (keyof MerchantRowOverlay)[]) {
      if (change[key] === undefined) delete next[key];
    }
    const ack = await setMerchantRow({
      merchantId,
      list: row.list,
      rowId: row.rowId,
      overlay: Object.keys(next).length > 0 ? next : null,
    });
    noteAck('character', ack, merchantErrorText);
  }

  if (rows.length === 0) {
    return <p className="cp-shop-hint">Półka jest pusta — dopisz karcie ekwipunek.</p>;
  }
  return (
    <ul className="cp-shop-rows">
      {rows.map((row) => (
        <li key={`${row.list}:${row.rowId}`} className={row.hidden ? 'cp-shop-row--hidden' : ''}>
          <ItemViewIcon item={row} />
          <span className="cp-shop-name">{row.name}</span>
          <span className="cp-shop-qty">{row.stackable ? `× ${row.qty}` : row.detail}</span>
          <span className="cp-shop-price">
            {row.price === null ? '⚠ bez ceny' : formatEd(row.price)}
          </span>
          <label className="cp-shop-flag" title="Sprzedaje kopie bez końca — wiersz nie ubywa">
            <input
              type="checkbox"
              checked={row.infinite}
              aria-label={`Bez dna: ${row.name}`}
              onChange={(e) => void patch(row, { infinite: e.target.checked ? true : undefined })}
            />
            ∞
          </label>
          <label className="cp-shop-flag" title="Gracze tego wiersza nie widzą na półce">
            <input
              type="checkbox"
              checked={row.hidden === true}
              aria-label={`Ukryty: ${row.name}`}
              onChange={(e) => void patch(row, { hidden: e.target.checked ? true : undefined })}
            />
            ukryty
          </label>
          <PriceOverride row={row} onCommit={(price) => void patch(row, { price })} />
        </li>
      ))}
    </ul>
  );
}

function PriceOverride({
  row,
  onCommit,
}: {
  row: MerchantShelfRowView;
  onCommit: (price: number | undefined) => void;
}) {
  const [draft, setDraft] = useState(
    row.priceOverride === undefined ? '' : String(row.priceOverride),
  );
  useEffect(
    () => setDraft(row.priceOverride === undefined ? '' : String(row.priceOverride)),
    [row.priceOverride],
  );
  const commit = () => {
    if (draft.trim() === '') {
      if (row.priceOverride !== undefined) onCommit(undefined);
      return;
    }
    const value = Number.parseInt(draft, 10);
    if (!Number.isInteger(value) || value < 0) {
      setDraft(row.priceOverride === undefined ? '' : String(row.priceOverride));
      return;
    }
    if (value !== row.priceOverride) onCommit(value);
  };
  return (
    <input
      type="number"
      className="cp-shop-override"
      min={0}
      placeholder="cena"
      title="Własna cena za sztukę — wygrywa z katalogiem i nie mnoży się przez „Cena %”. Puste — katalog."
      aria-label={`Własna cena: ${row.name}`}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
}
