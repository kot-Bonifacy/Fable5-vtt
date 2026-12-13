import { useMemo, useState, type ReactNode } from 'react';
import {
  CYBERWARE_INSTALL_COST,
  cpredChromeCleanPrice,
  CYBERWARE_INSTALL_DV,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_POOL_LIMIT,
  CYBERWARE_TYPE_LABELS,
  HUMANITY_MAX_PENALTY_BORGWARE,
  HUMANITY_MAX_PENALTY_CYBERWARE,
  ROLE_GM,
  cpredChromeFoundationGuide,
  cpredChromePoolGuide,
  empFromHumanity,
  formatEddies,
  humanityMax,
  humanityMaxWith,
  type CompendiumEntry,
  type CpredChromeFoundationSpot,
  type CpredChromeFoundationStatus,
  type CpredChromeGuideLink,
  type CyberwareBodySlot,
} from '@vtt/shared';
import { slotsWord } from '../compendium-chrome-ui.js';
import { BODY_SILHOUETTE_PATH, BODY_SILHOUETTE_SIZE, BODY_SLOT_POINTS } from './body-silhouette.js';
import { HudIcon } from './HudIcon.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore, type CharacterSheetView } from '../stores/characterStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';

/**
 * Zakładka „Cyborgizacja” Poradnika pod „?” (etap 81, zlecenie MG z 10.12.2026):
 * chrom jest skomplikowany, a gracz najczęściej potyka się o to, że opcji nie
 * ma gdzie wszczepić bez **podstawy**. Zakładka pokazuje więc pięć podstaw na
 * sylwetce, przy każdej stan wybranej postaci i odsyłacz do Kompendium, a pod
 * spodem drogę wszczepu, gniazda, rodziny bez podstawy i Człowieczeństwo.
 *
 * Stan liczy `shared` (`chromeguide.ts`) z karty postaci — gracz niczego nie
 * zaznacza ręką (decyzja MG z 10.12). Odsyłacz działa, gdy wpis jest
 * w Kompendium, które klient dostał; bez niego nazwa zostaje zwykłym tekstem.
 * Grafiki to zasoby stołu: kontur z karty („Cyborgizacje”) i ikony `cw-*`.
 */

/**
 * Pinezki głowy rozsunięte względem punktów odnośników karty: przy pinezce
 * czytelnej w 160 px oczy, ucho i kark nachodziły na siebie (oględziny 10.12).
 */
const PIN_POINTS: Partial<Record<CyberwareBodySlot, { x: number; y: number }>> = {
  eyeRight: { x: 405, y: 118 },
  eyeLeft: { x: 555, y: 118 },
  cyberaudio: { x: 640, y: 215 },
  neural: { x: 480, y: 315 },
};

/** Ile przykładowych opcji stoi przy podstawie, zanim „i N więcej”. */
const OPTIONS_SHOWN = 6;

/** Postacie, dla których poradnik liczy stan: gracz — swoje, MG — graczy i otwartego NPC-a. */
function useGuideCharacters(): CharacterSheetView[] {
  const characters = useCharacterStore((s) => s.characters);
  const order = useCharacterStore((s) => s.order);
  const openSheets = useCharacterStore((s) => s.openSheets);
  const user = useAuthStore((s) => s.user);
  const isGm = user?.role === ROLE_GM;
  return useMemo(() => {
    const all = order
      .map((id) => characters[id])
      // Etap 83c2: psa nie da się schromować — Poradnik go nie pokazuje.
      .filter((c): c is CharacterSheetView => c !== undefined && !c.template && !c.data.creature);
    if (!isGm) return all.filter((c) => c.ownerId === user?.id);
    const players = all.filter((c) => c.ownerId !== null);
    const openNpc = openSheets
      .map((id) => characters[id])
      .findLast((c) => c !== undefined && !c.template && c.ownerId === null);
    return openNpc ? [...players, openNpc] : players;
  }, [characters, order, openSheets, isGm, user?.id]);
}

export function ChromeGuide() {
  const candidates = useGuideCharacters();
  const openSheets = useCharacterStore((s) => s.openSheets);
  const entries = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const [pickedId, setPickedId] = useState('');
  const [hot, setHot] = useState<CpredChromeFoundationSpot | null>(null);

  const ids = candidates.map((c) => c.id);
  const characterId =
    [pickedId, openSheets.findLast((id) => ids.includes(id)), ids[0]].find(
      (id) => id !== undefined && id !== '' && ids.includes(id),
    ) ?? '';
  const character = candidates.find((c) => c.id === characterId);

  const catalog = useMemo(
    () => order.map((id) => entries[id]).filter((e): e is CompendiumEntry => e !== undefined),
    [entries, order],
  );
  const cyberware = character?.data.cyberware;
  const gear = character?.data.gear;
  const statuses = useMemo(
    () => cpredChromeFoundationGuide(cyberware ?? [], gear ?? [], catalog),
    [cyberware, gear, catalog],
  );
  const pools = useMemo(() => cpredChromePoolGuide(cyberware ?? []), [cyberware]);

  return (
    <div className="settings-window-body chrome-guide">
      <p className="chrome-guide-lead">
        <strong>Chrom</strong> to wszczepy: oko, które widzi w ciemności, ostrze w przedramieniu,
        czip z umiejętnością. Większość z nich to <strong>opcje</strong>, które wkłada się w gniazda
        <strong> podstawy</strong> — bez cyberręki nie ma gdzie wszczepić ostrza. Zacznij więc od
        podstaw.
      </p>

      <div className="chrome-guide-who">
        {candidates.length === 0 ? (
          <span className="chrome-guide-muted">
            Brak postaci — poradnik pokazuje same zasady, bez stanu karty.
          </span>
        ) : candidates.length === 1 ? (
          <span>
            Stan postaci: <strong>{character?.name}</strong>
          </span>
        ) : (
          <label>
            Stan postaci:{' '}
            <select value={characterId} onChange={(event) => setPickedId(event.target.value)}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <h3 className="settings-group-title">Podstawy — od nich wszystko się zaczyna</h3>
      <div className="chrome-guide-foundations">
        <FoundationFigure statuses={statuses} hasCharacter={!!character} hot={hot} />
        <ol className="chrome-guide-cards">
          {statuses.map((status, index) => (
            <FoundationCard
              key={status.spec.spot}
              number={index + 1}
              status={status}
              hasCharacter={!!character}
              onHover={setHot}
            />
          ))}
        </ol>
      </div>

      <h3 className="settings-group-title">Gniazda</h3>
      <SlotsExplainer />

      <h3 className="settings-group-title">Droga wszczepu</h3>
      <InstallFlow />

      <h3 className="settings-group-title">Bez podstawy</h3>
      <div className="chrome-guide-pools">
        {pools.map((pool) => (
          <div key={pool.type} className="chrome-guide-pool">
            <span className="chrome-guide-pool-name">{CYBERWARE_TYPE_LABELS[pool.type]}</span>
            <PoolDots used={character ? pool.used : 0} limit={pool.limit} />
            {character ? (
              <span className="chrome-guide-pool-count">
                {pool.used} / {pool.limit}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <p className="chrome-guide-note">
        Cybermoda oraz cyborgizacje wewnętrzne i zewnętrzne nie potrzebują podstawy — każdej z tych
        trzech rodzin wszczepisz najwyżej {CYBERWARE_POOL_LIMIT} sztuk. <strong>Borgizacje</strong>{' '}
        (ramownice, stelaże) są podstawą same dla siebie: ogranicza je tylko cena i Człowieczeństwo.
      </p>

      <h3 className="settings-group-title">Człowieczeństwo</h3>
      <HumanityExplainer character={character} />

      <h3 className="settings-group-title">Dobrze wiedzieć</h3>
      <ul className="chrome-guide-tips">
        <li>
          Karta wpisu chromu w <strong>Kompendium</strong> mówi, czy rzecz pasuje do Twojej postaci
          (✓ / ⚠), i odsyła do brakującej podstawy. Zakup bez podstawy wymaga drugiego kliknięcia
          „Kup mimo to” — na zapas wolno.
        </li>
        <li>
          Kupując podstawę i opcję naraz, kup najpierw podstawę: leżąca w Wyposażeniu liczy się już
          przy sprawdzaniu, czy opcja pasuje.
        </li>
        <li>
          <strong>Wyjęcie</strong> też robi Medyk: wszczep wraca do Wyposażenia, a Ty płacisz
          robociznę. Podstawy nie wyjmiesz, dopóki siedzą w niej opcje.
        </li>
        <li>
          <strong>Terapia</strong> u Medyka z Technologią Medyczną oddaje utracone Człowieczeństwo,
          ale tylko do sufitu — sufit wraca dopiero po wyjęciu wszczepu.
        </li>
        <li>
          Chrom wycięty z ciała w terenie jest <strong>brudny</strong>: nie wszczepi się, handlarz
          da za niego połowę, a Medyk może go oczyścić (z ryzykiem, że się zniszczy).
        </li>
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Sylwetka z pinezkami podstaw
 * ------------------------------------------------------------------ */

type PinState = 'on' | 'gear' | 'off' | 'neutral';

function pinState(
  status: CpredChromeFoundationStatus,
  box: CyberwareBodySlot,
  hasCharacter: boolean,
): PinState {
  if (!hasCharacter) return 'neutral';
  if (status.installedBoxes.includes(box)) return 'on';
  return status.inGear > 0 ? 'gear' : 'off';
}

function FoundationFigure({
  statuses,
  hasCharacter,
  hot,
}: {
  statuses: CpredChromeFoundationStatus[];
  hasCharacter: boolean;
  hot: CpredChromeFoundationSpot | null;
}) {
  const { width, height } = BODY_SILHOUETTE_SIZE;
  return (
    <figure className="chrome-guide-figure" aria-hidden>
      <svg viewBox={`-40 -40 ${width + 80} ${height + 80}`} role="presentation">
        <path className="chrome-guide-body" d={BODY_SILHOUETTE_PATH} />
        {statuses.map((status, index) =>
          status.spec.boxes.map((box) => {
            const point = PIN_POINTS[box] ?? BODY_SLOT_POINTS[box];
            const state = pinState(status, box, hasCharacter);
            const isHot = hot === status.spec.spot;
            return (
              <g
                key={box}
                className={`chrome-guide-pin chrome-guide-pin--${state}${isHot ? ' chrome-guide-pin--hot' : ''}`}
                data-spot={status.spec.spot}
                data-box={box}
                data-state={state}
                transform={`translate(${point.x} ${point.y})`}
              >
                <circle r={isHot ? 58 : 46} />
                <text dy="0.36em">{index + 1}</text>
              </g>
            );
          }),
        )}
      </svg>
      {hasCharacter ? (
        <figcaption className="chrome-guide-legend">
          <span className="chrome-guide-legend-item chrome-guide-legend-item--on">wszczepione</span>
          <span className="chrome-guide-legend-item chrome-guide-legend-item--gear">
            w Wyposażeniu
          </span>
          <span className="chrome-guide-legend-item chrome-guide-legend-item--off">brak</span>
        </figcaption>
      ) : null}
    </figure>
  );
}

/* ------------------------------------------------------------------ *
 * Karta jednej podstawy
 * ------------------------------------------------------------------ */

/** Odsyłacz do wpisu Kompendium — działa, gdy wpis jest w Kompendium klienta. */
function CompendiumLink({ link, children }: { link: CpredChromeGuideLink; children?: ReactNode }) {
  const known = useCompendiumStore((s) => link.entryId in s.entries);
  const reveal = useCompendiumStore((s) => s.reveal);
  if (!known) {
    return (
      <span
        className="chrome-guide-link chrome-guide-link--off"
        title="Tego wpisu nie ma w Kompendium"
      >
        {children ?? link.name}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="chrome-guide-link"
      title={`Otwórz „${link.name}” w Kompendium`}
      onClick={() => reveal(link.entryId)}
    >
      {children ?? link.name}
    </button>
  );
}

function statusLine(status: CpredChromeFoundationStatus): { text: string; state: PinState } {
  const places = status.spec.boxes.length;
  const extra: string[] = [];
  if (status.installed > 0 && status.inGear > 0) extra.push(`+${status.inGear} w Wyposażeniu`);
  if (status.dirtyInGear > 0) extra.push(`${status.dirtyInGear} brudne — najpierw Oczyszczenie`);
  const tail = extra.length > 0 ? ` · ${extra.join(' · ')}` : '';
  if (status.installed > 0) {
    const count = places > 1 ? ` (${status.installed} z ${places})` : '';
    return { text: `✓ Wszczepione${count}${tail}`, state: 'on' };
  }
  if (status.inGear > 0) {
    return { text: `▣ W Wyposażeniu — czeka na Medyka${tail}`, state: 'gear' };
  }
  return { text: `✗ Brak${tail}`, state: 'off' };
}

function FoundationCard({
  number,
  status,
  hasCharacter,
  onHover,
}: {
  number: number;
  status: CpredChromeFoundationStatus;
  hasCharacter: boolean;
  onHover: (spot: CpredChromeFoundationSpot | null) => void;
}) {
  const { spec, entry } = status;
  const name = entry?.name ?? spec.fallbackName;
  const line = hasCharacter ? statusLine(status) : null;
  const shown = status.options.slice(0, OPTIONS_SHOWN);
  const more = status.options.length - shown.length;
  const place = entry?.install ? CYBERWARE_INSTALL_LABELS[entry.install] : null;
  return (
    <li
      className="chrome-guide-card"
      data-spot={spec.spot}
      onMouseEnter={() => onHover(spec.spot)}
      onMouseLeave={() => onHover(null)}
    >
      <div className="chrome-guide-card-head">
        <span className="chrome-guide-num" aria-hidden>
          {number}
        </span>
        <HudIcon name={spec.icon} className="chrome-guide-icon" />
        <h4>{name}</h4>
        {spec.boxes.length > 1 ? (
          <span className="chrome-guide-places" title="Tyle sztuk mieści ciało">
            ×{spec.boxes.length}
          </span>
        ) : null}
      </div>
      {line ? (
        <p className={`chrome-guide-status chrome-guide-status--${line.state}`} role="status">
          {line.text}
        </p>
      ) : null}
      <p className="chrome-guide-blurb">{spec.blurb}</p>
      <div className="chrome-guide-facts">
        {entry?.slots !== undefined ? (
          <span
            className="chrome-guide-slots"
            title={`${entry.slots} ${slotsWord(entry.slots ?? 0)} na opcje`}
          >
            {Array.from({ length: entry.slots }, (_, i) => (
              <span key={i} className="chrome-guide-slot" />
            ))}
            <span>
              {entry.slots} {slotsWord(entry.slots ?? 0)}
            </span>
          </span>
        ) : null}
        {place && status.installDv !== null ? (
          <span title="Gdzie się to wszczepia i z jakim PT Testu montażu">
            {place} · PT {status.installDv}
          </span>
        ) : null}
        {entry ? (
          <CompendiumLink link={entry}>W Kompendium →</CompendiumLink>
        ) : (
          <span className="chrome-guide-muted">Brak wpisu w Kompendium</span>
        )}
      </div>
      {shown.length > 0 ? (
        <p className="chrome-guide-options">
          <span className="chrome-guide-muted">Opcje: </span>
          {shown.map((option, index) => (
            <span key={option.entryId}>
              {index > 0 ? ', ' : null}
              <CompendiumLink link={option} />
              {option.bioLimb ? (
                <span
                  className="chrome-guide-bio"
                  title="Wejdzie też do zwykłej kończyny — jako jedyna rzecz"
                >
                  {' '}
                  (też bez cyber)
                </span>
              ) : null}
            </span>
          ))}
          {more > 0 ? <span className="chrome-guide-muted"> i {more} więcej</span> : null}
        </p>
      ) : null}
    </li>
  );
}

/* ------------------------------------------------------------------ *
 * Gniazda — rysunek podstawy z opcjami
 * ------------------------------------------------------------------ */

function SlotsExplainer() {
  return (
    <div className="chrome-guide-slots-demo">
      <div className="chrome-guide-socket-frame" aria-hidden>
        <div className="chrome-guide-socket-label">
          <HudIcon name="cw-arm" /> Cyberręka
        </div>
        <div className="chrome-guide-socket-row">
          <span className="chrome-guide-socket chrome-guide-socket--full">
            <HudIcon name="cw-gun" />
          </span>
          <span className="chrome-guide-socket chrome-guide-socket--full chrome-guide-socket--wide">
            <HudIcon name="cw-medscan" />
          </span>
          <span className="chrome-guide-socket">+</span>
        </div>
      </div>
      <p className="chrome-guide-note">
        Podstawa to obudowa z <strong>gniazdami</strong>. Opcja zajmuje zwykle jedno gniazdo,
        większe dwa albo trzy; pełna podstawa nie przyjmie już nic. Druga ręka czy drugie oko to
        druga pula gniazd. <strong>Czipy</strong> siedzą w Gnieździe czipów (jedno gniazdo — jeden
        czip), a samo Gniazdo — w Sprzęgu neuralnym. Czip, który nie wymaga operacji, wkładasz i
        wyjmujesz sam, z Wyposażenia.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Droga wszczepu
 * ------------------------------------------------------------------ */

const FLOW: { icon: string; title: string; text: string }[] = [
  {
    icon: 'notebook',
    title: 'Kup',
    text: 'W Kompendium albo z półki Medyka-ripperdoca — operacja jest w cenie.',
  },
  {
    icon: 'swap-bag',
    title: 'Wyposażenie',
    text: 'Chrom z Kompendium czeka w plecaku, aż wszczepi go Medyk.',
  },
  {
    icon: 'first-aid',
    title: 'Medyk obok',
    text: 'Stań przy figurze Medyka z Chirurgią i wybierz z jej menu „🦾 Cyborgizacje…”.',
  },
  {
    icon: 'd10',
    title: 'Test montażu',
    text: 'Medyk rzuca na PT miejsca. Porażka niszczy wszczep — słaby chirurg to ryzyko.',
  },
  {
    icon: 'emp',
    title: 'Człowieczeństwo',
    text: 'Każdy udany wszczep kosztuje rzut Utraty Człowieczeństwa i obniża jego sufit.',
  },
];

function InstallFlow() {
  const places = (['gallery', 'clinic', 'hospital'] as const).map((place) => ({
    place,
    label: CYBERWARE_INSTALL_LABELS[place],
    dv: CYBERWARE_INSTALL_DV[place],
    cost: CYBERWARE_INSTALL_COST[place],
    clean: cpredChromeCleanPrice(place),
  }));
  return (
    <>
      <ol className="chrome-guide-flow">
        {FLOW.map((step, index) => (
          <li key={step.title} className="chrome-guide-step">
            <span className="chrome-guide-step-icon">
              <HudIcon name={step.icon} />
              <span className="chrome-guide-step-num" aria-hidden>
                {index + 1}
              </span>
            </span>
            <strong>{step.title}</strong>
            <span>{step.text}</span>
          </li>
        ))}
      </ol>
      <table className="chrome-guide-places-table">
        <thead>
          <tr>
            <th scope="col">Miejsce montażu</th>
            <th scope="col">PT Testu</th>
            <th scope="col">Montaż chromu znalezionego lub wyjętego</th>
            <th scope="col">Oczyszczenie brudnego (z montażem)</th>
          </tr>
        </thead>
        <tbody>
          {places.map((row) => (
            <tr key={row.place}>
              <td>{row.label}</td>
              <td>{row.dv}</td>
              <td>{formatEddies(row.cost)} ed</td>
              <td>{formatEddies(row.clean)} ed</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="chrome-guide-note">
        Nowy wszczep ma operację w cenie: z półki Medyka wchodzi od razu, a kupiony w Kompendium
        czeka w plecaku jako „montaż opłacony”. Płacisz dopiero za montaż chromu znalezionego,
        wyjętego albo odkupionego. Medyk-gracz zatwierdza operację przyciskiem „Operuję”.
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Rodziny bez podstawy i Człowieczeństwo
 * ------------------------------------------------------------------ */

function PoolDots({ used, limit }: { used: number; limit: number }) {
  return (
    <span className="chrome-guide-dots" aria-hidden>
      {Array.from({ length: limit }, (_, i) => (
        <span
          key={i}
          className={i < used ? 'chrome-guide-dot chrome-guide-dot--on' : 'chrome-guide-dot'}
        />
      ))}
    </span>
  );
}

/** Przykład, gdy nie ma postaci: EMP 6, dwa wszczepy, Utrata 12. */
const EXAMPLE = { emp: 6, pieces: 2, loss: 12 };

function HumanityExplainer({ character }: { character: CharacterSheetView | undefined }) {
  const data = character?.data;
  const base = data ? humanityMax(data.stats) : EXAMPLE.emp * 10;
  const ceiling = data
    ? humanityMaxWith(data.stats, data.cyberware)
    : base - EXAMPLE.pieces * HUMANITY_MAX_PENALTY_CYBERWARE;
  const current = data ? data.humanityCurrent : ceiling - EXAMPLE.loss;
  const emp = empFromHumanity(current);
  const scale = Math.max(base, 1);
  const pct = (value: number) => `${Math.max(0, Math.min(100, (value / scale) * 100))}%`;
  return (
    <div className="chrome-guide-humanity">
      <div className="chrome-guide-hbar" aria-hidden>
        <span
          className="chrome-guide-hbar-lost"
          style={{ left: pct(ceiling), width: `calc(100% - ${pct(ceiling)})` }}
        />
        <span className="chrome-guide-hbar-fill" style={{ width: pct(current) }} />
        <span className="chrome-guide-hbar-tick" style={{ left: pct(ceiling) }} />
      </div>
      <div className="chrome-guide-hbar-labels">
        <span>
          {character ? character.name : 'Przykład'}: <strong>{current}</strong> / {ceiling}{' '}
          Człowieczeństwa · EMP {emp}
        </span>
        <span className="chrome-guide-muted">bez chromu: {base}</span>
      </div>
      <p className="chrome-guide-note">
        Człowieczeństwo zaczyna się od EMP × 10. Każdy wszczep zabiera rzut Utraty (np. 2k6) z
        bieżącego Człowieczeństwa i na stałe {HUMANITY_MAX_PENALTY_CYBERWARE} punkty z sufitu
        (borgizacja — {HUMANITY_MAX_PENALTY_BORGWARE}). <strong>EMP</strong> w grze to
        Człowieczeństwo ÷ 10 w dół, więc chrom ściąga też Empatię. Poniżej zera postać popada w
        cyberpsychozę i przejmuje ją MG.
      </p>
    </div>
  );
}
