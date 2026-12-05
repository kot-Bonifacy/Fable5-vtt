import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ROLE_GM,
  cpredChromeModOf,
  cpredCyberwareRowIcon,
  cpredEmpOffRowIds,
  cpredEmpRowLabel,
  cyberpsychosisFor,
  cyberwareBodyWindows,
  describeCpredChromeMod,
  empFromHumanity,
  humanityMaxWith,
  type CompendiumEntry,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CyberwareBodySlot,
  type CyberwareBodyWindow,
  type CyberwareInstallKind,
  type CyberwareInstallSpot,
  type CyberwareWindowItem,
} from '@vtt/shared';

import { BODY_SILHOUETTE_PATH, BODY_SILHOUETTE_SIZE } from './body-silhouette.js';
import { HudIcon } from './HudIcon.js';
import { useHudTip, type HudTipContent } from './HudTip.js';
import { useSurgeonNear } from '../chrome-reach.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useChromeClinicStore } from '../stores/chromeClinicStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';

/**
 * Strona „Cyborgizacje" karty (etap 27c, przebudowa 76c, zlecenie MG z 02.12).
 *
 * Sylwetka stoi w środku, a wokół niej **okna części ciała**: każde ma siatkę
 * gniazd swojej podstawy (Cyberręka — 4 kratki), zajęte z ikoną i krótką nazwą,
 * wolne wyszarzone z „+". Pod sylwetką cztery strefy rodzin bez miejsca na
 * ciele. Liczby i rozkład bierze z `cyberwareBodyWindows` (`shared`), więc
 * karta i odmowa montażu na serwerze liczą to samo.
 *
 * Rysunek **nie jest już edytorem obok tabeli** — tabeli nie ma. Klik w ikonę
 * wybiera wszczep, a wszystko, co da się z nim zrobić, stoi w panelu
 * szczegółów pod sylwetką (`CyberwareDetails`). „+" otwiera Kompendium
 * zawężone do tego miejsca (`startCyberwareInstall`).
 */

/** Punkt na konturze (970 × 2206), do którego dobiega odnośnik okna. */
const SLOT_POINTS: Record<CyberwareBodySlot, { x: number; y: number }> = {
  eyeRight: { x: 420, y: 130 },
  eyeLeft: { x: 540, y: 130 },
  // Kark, nie pierś: sylwetka ma krótką szyję, więc punkt siedzi tuż pod brodą.
  neural: { x: 480, y: 290 },
  // Ucho leży niżej niż oko i przy samej krawędzi głowy (oględziny 14.08).
  cyberaudio: { x: 578, y: 222 },
  armRight: { x: 200, y: 880 },
  armLeft: { x: 775, y: 880 },
  legRight: { x: 366, y: 1700 },
  legLeft: { x: 636, y: 1700 },
};

/**
 * Strony są **postaci, nie widza**: widok jest od przodu, więc prawe oko
 * postaci leży po lewej stronie rysunku — i po lewej stoją „prawe" okna.
 * Wąska karta chowa rysunek i zostawia te dwie kolumny obok siebie, więc
 * kolejność głowa → ręce → nogi zostaje.
 */
const LEFT_COLUMN: CyberwareBodySlot[] = ['eyeRight', 'neural', 'armRight', 'legRight'];
const RIGHT_COLUMN: CyberwareBodySlot[] = ['eyeLeft', 'cyberaudio', 'armLeft', 'legLeft'];

type Row = CpredCyberwareRow;
type Window = CyberwareBodyWindow<Row>;
type Item = CyberwareWindowItem<Row>;

/** Pierwsze zdanie opisu — dymek nie zasłania sylwetki całym akapitem. */
export function firstSentence(text: string | undefined): string | null {
  const trimmed = text?.trim();
  if (!trimmed) return null;
  const match = /^.*?[.!?](?=\s|$)/s.exec(trimmed);
  const sentence = (match ? match[0] : trimmed).replace(/\s+/g, ' ');
  return sentence.length > 220 ? `${sentence.slice(0, 217)}…` : sentence;
}

/** Ikona, skutek i opis wiersza — wspólne dla kratki, paska i panelu szczegółów. */
export function useCyberwareRowInfo() {
  const entries = useCompendiumStore((s) => s.entries);
  const skills = useCharacterStore((s) => s.registry.skills);
  return useMemo(() => {
    const cyberwareEntry = (id: string | undefined) => {
      const entry: CompendiumEntry | undefined = id ? entries[id] : undefined;
      return entry?.category === 'cyberware' ? entry : undefined;
    };
    const skillName = (id: string) => skills.find((skill) => skill.id === id)?.name ?? id;
    return {
      entryOf: (row: Row) => cyberwareEntry(row.compendiumId),
      iconOf: (row: Row) => cpredCyberwareRowIcon(row, cyberwareEntry),
      skillName,
      /** Jedno zdanie do dymku: skutek mechaniczny albo początek opisu. */
      summaryOf: (row: Row) => {
        const mod = cpredChromeModOf(row, 'cyberware');
        const effect = mod ? describeCpredChromeMod(mod, skillName) : '';
        return effect || firstSentence(cyberwareEntry(row.compendiumId)?.description);
      },
    };
  }, [entries, skills]);
}

type RowInfo = ReturnType<typeof useCyberwareRowInfo>;

/**
 * Człowieczeństwo i EMP stoją przy sylwetce, bo to ona je wydaje — ale
 * wyłącznie do odczytu: pole do wpisania jest jedno, na stronie pierwszej.
 */
export function CyberwarePools({ data }: { data: CpredCharacterData }) {
  const ceiling = humanityMaxWith(data.stats, data.cyberware);
  const psychosis = cyberpsychosisFor(data.humanityCurrent);
  const emp = empFromHumanity(data.humanityCurrent);
  return (
    <div className="cp-panel cp-chrome-pools">
      <div
        className="cp-field cp-field--notch cp-pool cp-pool--flat"
        title="Człowieczeństwo obecne z maksymalnego. Wpisuje się je na stronie pierwszej."
      >
        <span className="cp-label">Człowieczeństwo</span>
        <span className="cp-pool-value">
          {data.humanityCurrent} <span className="cp-of">z</span> {ceiling}
        </span>
      </div>
      <div
        className="cp-field cp-pool cp-pool--flat"
        title="EMP używana w grze: Człowieczeństwo ÷ 10 w dół (s. 229). Na karcie zostaje EMP bazowa."
      >
        <span className="cp-label">EMP w grze</span>
        <span className="cp-pool-value">
          {emp} <span className="cp-of">z</span> {data.stats.emp}
        </span>
      </div>
      <div
        className={`cp-field cp-pool cp-pool--flat cp-psychosis cp-psychosis--${psychosis.level}`}
        title={psychosis.note}
      >
        <span className="cp-label">Cyberpsychoza</span>
        <span className="cp-pool-value">{psychosis.label}</span>
      </div>
    </div>
  );
}

interface BodyProps {
  characterId: string;
  data: CpredCharacterData;
  selectedId: string | null;
  onSelect: (rowId: string) => void;
}

interface Lead {
  slot: CyberwareBodySlot;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  on: boolean;
}

export function CyberwareBody({ characterId, data, selectedId, onSelect }: BodyProps) {
  const info = useCyberwareRowInfo();
  const startInstall = useCompendiumStore((s) => s.startCyberwareInstall);
  const { windows, unplaced } = useMemo(
    () => cyberwareBodyWindows<Row>(data.cyberware),
    [data.cyberware],
  );
  const byId = useMemo(() => new Map(windows.map((window) => [window.id, window])), [windows]);
  // Etap 79g2 (G2): chrom wyłączony impulsem EMP — kratki przygaszone, linia nad sylwetką.
  const empOff = useMemo(() => cpredEmpOffRowIds(data), [data]);
  const empNames = data.cyberware
    .filter((row) => (data.empOff?.rowIds ?? []).includes(row.id))
    .map((row) => cpredEmpRowLabel(data.cyberware, row));
  const zones = windows.filter((window) => window.kind === 'zone');

  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  // Etap 77c: gracz przy Medyku z Chirurgią — „+” otwiera jego okno z tym
  // miejscem; daleko od Medyka — Kompendium z „Kup do Wyposażenia”. MG montuje
  // jak dotąd, z Kompendium.
  const surgeon = useSurgeonNear(characterId);
  const surgeonTokenId = !isGm ? (surgeon?.id ?? null) : null;

  const ctx: WindowContext = {
    info,
    selectedId,
    onSelect,
    // Czip „Bez operacji” gracz wkłada sam z Wyposażenia — przez Kompendium.
    onInstall: (spot) =>
      surgeonTokenId && spot.kind !== 'chip'
        ? useChromeClinicStore.getState().open(surgeonTokenId, { characterId, spot })
        : startInstall(characterId, spot),
    via: isGm ? 'gm' : surgeonTokenId ? 'medtech' : 'shop',
    empOff,
  };

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const figureRef = useRef<SVGSVGElement | null>(null);
  const leads = useLeads(bodyRef, figureRef, windows);

  const column = (slots: CyberwareBodySlot[], side: 'left' | 'right') => (
    <div className={`cw-col cw-col--${side}`}>
      {slots.map((slot) => {
        const window = byId.get(slot);
        return window ? <BodyWindow key={slot} window={window} ctx={ctx} /> : null;
      })}
    </div>
  );

  return (
    <div className="cw-page">
      {empNames.length > 0 ? (
        <p className="cw-emp" role="status">
          <span className="cw-emp-label">EMP</span>
          nie działa: {empNames.join(', ')} — do zejścia statusu EMP
        </p>
      ) : null}
      {unplaced.length > 0 ? (
        <div className="cw-unplaced" role="group" aria-label="Wszczepy bez miejsca na ciele">
          <span className="cw-unplaced-label">Bez miejsca</span>
          {unplaced.map((item) => (
            <WareChip key={item.row.id} item={item} where="bez miejsca" ctx={ctx} />
          ))}
          <span className="cw-unplaced-hint">
            Kliknij i wybierz w szczegółach, które oko albo która kończyna.
          </span>
        </div>
      ) : null}

      <div className="cw-body" ref={bodyRef}>
        {column(LEFT_COLUMN, 'left')}
        <div className="cw-figure">
          <svg
            ref={figureRef}
            viewBox={`0 0 ${BODY_SILHOUETTE_SIZE.width} ${BODY_SILHOUETTE_SIZE.height}`}
            role="img"
            aria-label="Sylwetka z oknami cyborgizacji"
          >
            <path className="cp-body-shape" d={BODY_SILHOUETTE_PATH} />
          </svg>
        </div>
        {column(RIGHT_COLUMN, 'right')}
        <svg className="cw-leads" aria-hidden>
          {leads.map((lead) => (
            <g key={lead.slot} className={`cp-body-lead ${lead.on ? 'cp-body-lead--on' : ''}`}>
              <line x1={lead.x1} y1={lead.y1} x2={lead.x2} y2={lead.y2} />
              <circle cx={lead.x2} cy={lead.y2} r={4.5} />
            </g>
          ))}
        </svg>
      </div>

      <div className="cw-zones">
        {zones.map((window) => (
          <BodyWindow key={window.id} window={window} ctx={ctx} />
        ))}
      </div>
    </div>
  );
}

/**
 * Odnośniki od okna do punktu na sylwetce. Okna stoją w kolumnach siatki
 * i rosną z treścią, więc kreski liczy się z pomiaru, a nie z procentów
 * `viewBox` jak przed 76c. Wąska karta chowa rysunek — wtedy kresek nie ma.
 */
function useLeads(
  bodyRef: React.RefObject<HTMLDivElement | null>,
  figureRef: React.RefObject<SVGSVGElement | null>,
  windows: readonly Window[],
): Lead[] {
  const [leads, setLeads] = useState<Lead[]>([]);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const figure = figureRef.current;
    if (!body || !figure) return;
    const measure = () => {
      const box = body.getBoundingClientRect();
      const fig = figure.getBoundingClientRect();
      if (fig.width === 0 || fig.height === 0) {
        setLeads((current) => (current.length === 0 ? current : []));
        return;
      }
      // `preserveAspectRatio` domyślne (xMidYMid meet): kontur wpisany w środek.
      const { width, height } = BODY_SILHOUETTE_SIZE;
      const scale = Math.min(fig.width / width, fig.height / height);
      const offsetX = fig.left - box.left + (fig.width - width * scale) / 2;
      const offsetY = fig.top - box.top + (fig.height - height * scale) / 2;
      const next: Lead[] = [];
      for (const window of windows) {
        if (window.kind !== 'place') continue;
        const slot = window.id as CyberwareBodySlot;
        const element = body.querySelector<HTMLElement>(`[data-cw-window="${slot}"] .cw-head`);
        if (!element) continue;
        const rect = element.getBoundingClientRect();
        const left = LEFT_COLUMN.includes(slot);
        const point = SLOT_POINTS[slot];
        next.push({
          slot,
          x1: (left ? rect.right : rect.left) - box.left,
          y1: rect.top + rect.height / 2 - box.top,
          x2: offsetX + point.x * scale,
          y2: offsetY + point.y * scale,
          on: window.foundations.length > 0 || window.items.length > 0 || window.strip.length > 0,
        });
      }
      setLeads(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    for (const column of body.querySelectorAll('.cw-col')) observer.observe(column);
    return () => observer.disconnect();
  }, [bodyRef, figureRef, windows]);
  return leads;
}

interface WindowContext {
  info: RowInfo;
  selectedId: string | null;
  onSelect: (rowId: string) => void;
  onInstall: (spot: CyberwareInstallSpot) => void;
  /** Co zrobi „+” (etap 77c) — końcówka etykiety kratki. */
  via: InstallVia;
  /** Etap 79g2 (G2): wiersze, które nie działają przez EMP (także opcje wyłączonej podstawy). */
  empOff: ReadonlySet<string>;
}

/**
 * MG montuje z Kompendium; gracz przy Medyku z Chirurgią wszczepia u niego,
 * a daleko od Medyka kupuje do Wyposażenia (etap 77c).
 */
type InstallVia = 'gm' | 'medtech' | 'shop';

const VIA_WORDS: Record<InstallVia, { piece: string; socket: string }> = {
  gm: { piece: 'zamontuj z Kompendium', socket: 'zamontuj Gniazdo z Kompendium' },
  medtech: { piece: 'wszczep u Medyka', socket: 'wszczep Gniazdo u Medyka' },
  shop: { piece: 'kup w Kompendium', socket: 'kup Gniazdo w Kompendium' },
};

function BodyWindow({ window, ctx }: { window: Window; ctx: WindowContext }) {
  const place = window.kind === 'place';
  const hasBase = window.foundations.length > 0;
  const empty =
    place &&
    !hasBase &&
    window.items.length === 0 &&
    window.strip.length === 0 &&
    (window.chips?.items.length ?? 0) === 0;
  const spot = (kind: CyberwareInstallKind): CyberwareInstallSpot => ({ window: window.id, kind });
  const where = window.label;

  // Kratki zajęte po kolei; to, co wychodzi poza pojemność, rysuje się na czerwono.
  let filled = 0;
  const cells = window.items.map((item) => {
    const start = filled;
    filled += item.span;
    const over = window.capacity !== null && start + item.span > window.capacity;
    return { item, over };
  });

  const count =
    window.capacity === null
      ? `${window.used}`
      : place && !hasBase && window.used === 0
        ? null
        : `${window.used} / ${window.capacity}`;

  return (
    <section
      className={`cw-window cw-window--${window.kind} ${empty ? 'cw-window--empty' : ''}`}
      data-cw-window={window.id}
      aria-label={where}
    >
      <header className="cw-head">
        <span className="cw-head-label">{window.label}</span>
        {count !== null ? (
          <span
            className={`cw-head-count ${window.overflow > 0 || window.missingFoundation ? 'cw-head-count--over' : ''}`}
            title={
              window.kind === 'zone'
                ? window.capacity === null
                  ? 'Borgizacje nie mają limitu sztuk — ogranicza je Człowieczeństwo.'
                  : 'Rodzina bez cyborgizacji podstawowej — limit 7 sztuk (s. 111).'
                : 'Zajęte gniazda modyfikacji z gniazd podstawy w tym miejscu.'
            }
          >
            {count}
          </span>
        ) : null}
      </header>

      {hasBase ? (
        <div className="cw-base">
          {window.foundations.map((row) => (
            <WareChip
              key={row.id}
              item={{ row, span: 1, unpaired: false }}
              where={where}
              ctx={ctx}
              base
            />
          ))}
        </div>
      ) : null}

      {window.missingFoundation ? (
        <p className="cw-warn" title="Opcje bez cyborgizacji podstawowej w tym miejscu (s. 111).">
          nie ma w czym
        </p>
      ) : null}

      {cells.length > 0 || window.free > 0 || window.capacity === null ? (
        <div
          className={place ? 'cw-grid cw-grid--slots' : 'cw-grid'}
          style={place ? slotColumns(Math.max(window.capacity ?? 0, filled)) : undefined}
        >
          {cells.map(({ item, over }) => (
            <WareCell key={item.row.id} item={item} over={over} where={where} ctx={ctx} />
          ))}
          {Array.from({ length: window.free }, (_, index) => (
            <PlusCell
              key={`free-${index}`}
              label={`Wolne gniazdo: ${where} — ${VIA_WORDS[ctx.via].piece}`}
              onClick={() => ctx.onInstall(spot('option'))}
            />
          ))}
          {window.capacity === null ? (
            <PlusCell
              label={`${where} — ${VIA_WORDS[ctx.via].piece}`}
              onClick={() => ctx.onInstall(spot('option'))}
            />
          ) : null}
        </div>
      ) : null}

      {place && !hasBase ? (
        <div className="cw-grid">
          <PlusCell
            label={`${where}: brak cyborgizacji podstawowej — ${VIA_WORDS[ctx.via].piece}`}
            onClick={() => ctx.onInstall(spot('foundation'))}
            wide
          />
        </div>
      ) : null}

      {window.strip.length > 0 ? (
        <div className="cw-strip" title="Wszczepy, które nie zajmują gniazda">
          {window.strip.map((item) => (
            <WareChip key={item.row.id} item={item} where={where} ctx={ctx} />
          ))}
        </div>
      ) : null}

      {window.chips && (hasBase || window.chips.items.length > 0) ? (
        <ChipRow window={window} chips={window.chips} ctx={ctx} />
      ) : null}
    </section>
  );
}

/** Rząd „Gniazda czipów" w oknie Sprzęgu: kratka na każde zamontowane Gniazdo. */
function ChipRow({
  window,
  chips,
  ctx,
}: {
  window: Window;
  chips: NonNullable<Window['chips']>;
  ctx: WindowContext;
}) {
  const spot = (kind: CyberwareInstallKind): CyberwareInstallSpot => ({ window: window.id, kind });
  return (
    <div className="cw-chips">
      <span className="cw-chips-label">
        Gniazda czipów
        {chips.capacity > 0 ? ` ${chips.items.length} / ${chips.capacity}` : ''}
      </span>
      {chips.capacity === 0 && chips.items.length === 0 ? (
        <>
          <p className="cw-chips-none">brak Gniazd czipów</p>
          <div className="cw-grid">
            <PlusCell
              label={`Brak Gniazd czipów — ${VIA_WORDS[ctx.via].socket}`}
              onClick={() => ctx.onInstall(spot('chipSocket'))}
              wide
            />
          </div>
        </>
      ) : (
        <div
          className="cw-grid cw-grid--slots"
          style={slotColumns(Math.max(chips.capacity, chips.items.length))}
        >
          {chips.items.map((item, index) => (
            <WareCell
              key={item.row.id}
              item={item}
              over={index >= chips.capacity}
              where="Gniazdo czipów"
              ctx={ctx}
            />
          ))}
          {Array.from({ length: chips.free }, (_, index) => (
            <PlusCell
              key={`chip-${index}`}
              label="Wolne Gniazdo czipów — włóż czip z Kompendium"
              onClick={() => ctx.onInstall(spot('chip'))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Okno części ciała ma tyle kolumn, ile gniazd daje podstawa (Cyberręka — 4),
 * więc kratki wypełniają okno, a nie zostawiają obok czerwonego pasa. Strefy
 * (7 sztuk) zawijają się po swojemu.
 */
function slotColumns(count: number): CSSProperties {
  return { '--cw-cols': Math.max(1, count) } as CSSProperties;
}

function tipOf(item: Item, info: RowInfo, where: string, off = false): HudTipContent {
  return {
    title: item.row.name || 'bez nazwy',
    cost: where,
    body: info.summaryOf(item.row),
    refusal: off
      ? 'Wyłączone przez EMP — nie działa, dopóki nie zejdzie status EMP.'
      : item.unpaired
        ? 'Bez pary — ten wszczep działa w parze, a w drugim oku albo nodze go nie ma.'
        : null,
  };
}

/** Zajęta kratka: ikona i nazwa skrócona do linii, na tylu kratkach, ile gniazd. */
function WareCell({
  item,
  over,
  where,
  ctx,
}: {
  item: Item;
  over: boolean;
  where: string;
  ctx: WindowContext;
}) {
  const off = ctx.empOff.has(item.row.id);
  const tip = useHudTip(tipOf(item, ctx.info, where, off));
  const name = item.row.name || 'bez nazwy';
  const style = item.span > 1 ? ({ gridColumn: `span ${item.span}` } as CSSProperties) : undefined;
  const classes = [
    'cw-cell',
    'cw-cell--ware',
    ctx.selectedId === item.row.id ? 'cw-cell--on' : '',
    over ? 'cw-cell--over' : '',
    off ? 'cw-cell--emp' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      className={classes}
      style={style}
      aria-label={`${name} — ${where}${item.span > 1 ? `, ${item.span} gniazda` : ''}${item.unpaired ? ', bez pary' : ''}${off ? ', wyłączone przez EMP' : ''}`}
      aria-pressed={ctx.selectedId === item.row.id}
      onClick={() => ctx.onSelect(item.row.id)}
      {...tip}
    >
      <HudIcon name={ctx.info.iconOf(item.row)} className="cw-cell-icon" />
      <span className="cw-cell-name">{name}</span>
      {item.unpaired ? <span className="cw-unpaired" aria-hidden /> : null}
    </button>
  );
}

/** Wszczep poza kratkami: podstawa w nagłówku, pasek za 0 gniazd, „Bez miejsca". */
function WareChip({
  item,
  where,
  ctx,
  base = false,
}: {
  item: Item;
  where: string;
  ctx: WindowContext;
  base?: boolean;
}) {
  const off = ctx.empOff.has(item.row.id);
  const tip = useHudTip(tipOf(item, ctx.info, base ? `${where} — podstawa` : where, off));
  const name = item.row.name || 'bez nazwy';
  const classes = [
    'cw-chip',
    base ? 'cw-chip--base' : '',
    ctx.selectedId === item.row.id ? 'cw-chip--on' : '',
    off ? 'cw-chip--emp' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      className={classes}
      aria-label={`${name} — ${where}${base ? ', cyborgizacja podstawowa' : ''}${item.unpaired ? ', bez pary' : ''}${off ? ', wyłączone przez EMP' : ''}`}
      aria-pressed={ctx.selectedId === item.row.id}
      onClick={() => ctx.onSelect(item.row.id)}
      {...tip}
    >
      <HudIcon name={ctx.info.iconOf(item.row)} className="cw-chip-icon" />
      <span className="cw-chip-name">{name}</span>
      {base && item.row.slots ? (
        <span className="cw-chip-slots" aria-hidden>
          ⬡ {item.row.slots}
        </span>
      ) : null}
      {item.unpaired ? <span className="cw-unpaired" aria-hidden /> : null}
    </button>
  );
}

/** Wolna kratka — wyszarzona, z „+", który otwiera Kompendium zawężone do miejsca. */
function PlusCell({
  label,
  onClick,
  wide = false,
}: {
  label: string;
  onClick: () => void;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      className={`cw-cell cw-cell--free ${wide ? 'cw-cell--wide' : ''}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      +
    </button>
  );
}
