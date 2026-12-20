import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { StatusIcon } from './HudIcon.js';
import { HEAT_LEVELS, HEAT_LEVEL_LABELS, autoHeatOfToken } from '@vtt/shared';
import type {
  CampaignDetail,
  CpredStatistQuick,
  HeatLevel,
  TokenDisposition,
  TokenPatch,
  TokenView,
  WeaponEntry,
} from '@vtt/shared';
import {
  ARMOR_SP_MAX,
  CONTAINER_LOCK_LABELS,
  CPRED_INTIMIDATED_STATUS_ID,
  CPRED_COMBAT_VALUE_MAX,
  CPRED_STAT_MAX,
  CPRED_STAT_MIN,
  LIGHT_COLORS,
  ROLE_GM,
  LIGHT_DEFAULT_COLOR,
  LIGHT_RADIUS_MAX_METRES,
  SKILL_LEVEL_MAX,
  STATIST_SKILL_MAX,
  TOKEN_HP_LIMIT,
  TOKEN_LIGHT_DEFAULT_BRIGHT_M,
  TOKEN_LIGHT_DEFAULT_DIM_M,
  TOKEN_SIZE_MAX,
  TOKEN_SPOT_DV_MAX,
  TOKEN_SIZE_MIN,
  VISION_RANGE_MAX_METRES,
  cpredStatistQuickFits,
  createDefaultStatistQuick,
  isContainerCard,
  isWeaponEntry,
  resolveWeapon,
  statistQuick,
  TOKEN_UNLABELLED_TABLE_NAME,
} from '@vtt/shared';
import { apiGet } from '../api.js';
import {
  deleteToken,
  duplicateToken,
  toggleTokenLight,
  setTokenFeared,
  statToken,
  configMerchant,
  merchantErrorText,
  updateToken,
  sneakErrorText,
  stopSneak,
} from '../socket.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { noteAck } from '../notices.js';
import { useAuthStore } from '../stores/authStore.js';
import { useSightingStore } from '../stores/sightingStore.js';
import { askAboutFigureCard } from '../figure-cards.js';
import { tokenErrorText } from '../mapErrors.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useChromeClinicStore } from '../stores/chromeClinicStore.js';
import { useClinicStore } from '../stores/clinicStore.js';
import { useRepairShopStore } from '../stores/repairShopStore.js';
import { useExchangeStore } from '../stores/exchangeStore.js';
import { openExchangeAtToken } from './exchange/open.js';
import { approachThen } from '../map/map-approach.js';
import { useCombatStore } from '../stores/combatStore.js';
import { useSelectionStore } from '../stores/selectionStore.js';
import { encounterState, toggleEncounter } from '../combat-encounter.js';
import {
  DISPOSITION_HINTS,
  TOKEN_DISPOSITIONS,
  TOKEN_DISPOSITION_LABELS,
  dispositionOf,
  setDisposition,
} from '../disposition.js';
import { takeFigure, toggleTarget } from '../hud.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { AttackLauncher } from './AttackLauncher.js';
import { FacedownLauncher } from './FacedownLauncher.js';
import { TokenImagePicker } from './TokenImagePicker.js';
import { GuardAreaPanel, NetDeviceSwitchItem, hasGuardArea } from './GuardAreaPanel.js';
import type { TokenMenuState } from './MapArea.js';
import { NumberStepper } from './NumberStepper.js';
import { useZoneStore } from '../stores/zoneStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { startDisarm, zonesWithinReach } from '../zone-disarm.js';

const MENU_WIDTH = 240;
/** Odstęp menu od krawędzi okna. */
const MENU_MARGIN = 8;

/**
 * Górna krawędź menu mierzona po wyrenderowaniu (zaległość z 15.10).
 *
 * Menu MG z paskiem PW, naklejkami i rozwiniętym „🎯 Atak…” bywa dwa razy
 * wyższe niż stałe 320 px, które tu kiedyś odejmowano — figura nisko na mapie
 * miała „🗑 Usuń” pod krawędzią okna. Wysokość czyta `ResizeObserver`, bo
 * rozwinięcie podmenu zmienia ją bez zmiany pozycji kursora. Menu, które nie
 * mieści się pod kursorem, staje nad nim; wyższe od okna przewija się samo
 * (`max-height` w `05-tokens.css`).
 */
export function useMenuTop(y: number): {
  ref: (element: HTMLDivElement | null) => void;
  top: number;
} {
  const [height, setHeight] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!element) return;
    setHeight(element.offsetHeight);
    observer.current = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.current.observe(element);
  }, []);
  useEffect(() => () => observer.current?.disconnect(), []);
  const bottom = window.innerHeight - MENU_MARGIN;
  const top =
    y + height <= bottom ? y : Math.max(MENU_MARGIN, Math.min(y - height, bottom - height));
  return { ref, top };
}

/**
 * Esc zamyka otwarte menu — i tylko menu (05.11, wzór z menu figury z 21.10):
 * nasłuch w fazie przechwytywania na `window` łapie klawisz także wtedy, gdy
 * fokus stoi na checkboksie menu, a drabinka Esc mapy go nie widzi, bo pomija
 * pola formularzy.
 */
export function useMenuEscape(open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, close]);
}

/**
 * Tło pod menu: klik gdziekolwiek obok je zamyka, prawy przycisk też.
 *
 * Prawy przycisk zamyka **tylko wtedy, gdy wciśnięto go na tym tle** (25.09).
 * Na Windows `contextmenu` przychodzi dopiero po puszczeniu przycisku, czyli
 * już po `pointerdown` na mapie, który to menu otworzył — a lewy górny róg
 * menu stoi pod kursorem i od skórki z 18.09 jest ścięty (`clip-path`), więc
 * to zdarzenie trafiało w tło i gasiło menu w tej samej chwili, w której się
 * pokazało. `contextmenu` z gestu otwierającego nie ma tu poprzedzającego
 * `pointerdown`, więc tylko je połykamy.
 */
export function MenuBackdrop({
  onClose,
  onRightDown,
  className,
}: {
  onClose: () => void;
  onRightDown?: (event: ReactPointerEvent) => void;
  /** Własna warstwa — menu otwierane nad pływającymi oknami. */
  className?: string;
}) {
  const rightPressed = useRef(false);
  return (
    <div
      className={`context-menu-backdrop${className ? ` ${className}` : ''}`}
      onClick={onClose}
      onPointerDown={(e) => {
        if (e.button !== 2) return;
        rightPressed.current = true;
        onRightDown?.(e);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (rightPressed.current) onClose();
      }}
    />
  );
}

/** Ile po otwarciu menu drugi prawy klik liczy się jako podwójny (etap 50c). */
const DOUBLE_RIGHT_MS = 400;

/**
 * Podwójny prawy klik w figurę — trwały cel wzorem Foundry (etap 50c).
 *
 * Pierwszy prawy klik otwiera to menu, więc drugi nie trafia już w mapę, tylko
 * w tło menu albo w jego róg pod kursorem. Tu się go łapie: zamyka menu
 * i przełącza figurę jako cel prowadzonej figury.
 */
function useDoubleRightTarget(tokenId: string, onClose: () => void) {
  const openedAt = useRef(performance.now());
  return (event: ReactPointerEvent) => {
    if (event.button !== 2) return;
    if (performance.now() - openedAt.current > DOUBLE_RIGHT_MS) return;
    event.preventDefault();
    onClose();
    toggleTarget(tokenId);
  };
}

interface PlayerOption {
  id: string;
  name: string;
}

/**
 * The figure's fighting numbers (stage 16b, przepisane w 38a).
 *
 * Kilkanaście pól zamiast karty postaci, i krótkość jest tu funkcją: ganger,
 * który istnieje po to, żeby oddać trzy strzały i paść, ma dać się
 * ostatystykować między dwoma zdaniami narracji. Wszystko, o co ten formularz
 * nie pyta, jest przeciętnym człowiekiem z podręcznika.
 *
 * Od etapu 38a te liczby **zapisują się na karcie postaci** figury (zdarzenie
 * `token:stat`), a nie w kolumnie JSON żetonu — ale formularz jest ten sam,
 * bo szybkość była całym powodem etapu 16b.
 */
function StatistProfileFields({
  profile,
  onChange,
  hpFromBar,
}: {
  profile: CpredStatistQuick;
  onChange: (next: CpredStatistQuick) => void;
  /** Czy PW karty przyjdą z „Paska HP" nad formularzem — od tego zależy podpowiedź. */
  hpFromBar: boolean;
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);

  const weapons = order
    .map((id) => entries[id])
    .filter((entry): entry is WeaponEntry => !!entry && isWeaponEntry(entry));

  function set<K extends keyof CpredStatistQuick>(key: K, value: CpredStatistQuick[K]) {
    onChange({ ...profile, [key]: value });
  }

  /**
   * Picking a weapon copies its numbers, the way a sheet row does — and like a
   * sheet row it has to read them *resolved*. Obrażenia i magazynek mieszkają na
   * typie broni, nie na wpisie: żaden ze stu wpisów katalogu nie niesie własnego
   * `damage` ani `magazine`, więc czytanie ich wprost z wpisu dawało statyście
   * pięści (1k6) i magazynek 0 niezależnie od tego, co MG wybrał.
   */
  function pickWeapon(compendiumId: string) {
    const entry = weapons.find((weapon) => weapon.id === compendiumId);
    if (!entry) {
      onChange({ ...profile, weaponId: null, weaponName: 'Pięści', weaponDamage: '1k6' });
      return;
    }
    const resolved = resolveWeapon(entry, {
      weaponTypeById: new Map(Object.entries(weaponTypeById)),
    });
    const magazine = resolved.magazine ?? 0;
    onChange({
      ...profile,
      weaponId: entry.id,
      weaponName: entry.name,
      weaponDamage: resolved.damage,
      ammoMax: magazine,
      ammoCurrent: magazine,
    });
  }

  const statFields: { key: 'ref' | 'dex' | 'body' | 'will'; label: string }[] = [
    { key: 'ref', label: 'REF' },
    { key: 'dex', label: 'ZW' },
    { key: 'body', label: 'BC' },
    { key: 'will', label: 'SW' },
  ];
  // Wartość bojowa podstawia się pod Umiejętność broni i pod Unik w każdym
  // rzucie (`cpredSheetRollSheet`), więc przy niej te pola nic nie znaczą —
  // i mają to pokazać, zamiast przyjmować liczby, które nigdzie nie pójdą.
  // Cech to nie dotyczy w całości: REF nadal liczy Inicjatywę (`sheets.ts`).
  const combat = profile.combatValue !== null;

  return (
    <>
      <div className="scene-editor-row">
        {statFields.map((field) => (
          <span key={field.key} className="auth-label" title={`Cecha ${field.label}`}>
            {field.label}
            <NumberStepper
              min={CPRED_STAT_MIN}
              max={CPRED_STAT_MAX}
              value={profile[field.key]}
              onChange={(value) => set(field.key, value)}
              label={`Cecha ${field.label}`}
            />
          </span>
        ))}
      </div>
      <div className="scene-editor-row">
        <span
          className="auth-label"
          title={
            combat
              ? 'Przy Wartości bojowej atak liczy się z niej, nie z tego poziomu'
              : 'Poziom umiejętności, którą strzela ta broń'
          }
        >
          Umiejętność
          <NumberStepper
            min={0}
            max={SKILL_LEVEL_MAX}
            value={profile.skillLevel}
            onChange={(value) => set('skillLevel', value)}
            label="Poziom umiejętności broni"
            readOnly={combat}
          />
        </span>
        <span
          className="auth-label"
          title={
            combat
              ? 'Przy Wartości bojowej obrona liczy się z niej, nie z Uniku'
              : 'Poziom Uniku — z niego liczy się PT obrony statysty'
          }
        >
          Unik
          <NumberStepper
            min={0}
            max={SKILL_LEVEL_MAX}
            value={profile.evasion}
            onChange={(value) => set('evasion', value)}
            label="Poziom Uniku"
            readOnly={combat}
          />
        </span>
        <span className="auth-label" title="OB pancerza; schodzi automatycznie przy trafieniu">
          Pancerz OB
          <NumberStepper
            min={0}
            max={ARMOR_SP_MAX}
            value={profile.armorSp}
            onChange={(value) => set('armorSp', value)}
            label="OB pancerza statysty"
          />
        </span>
      </div>
      {/*
        Wartość bojowa (s. 158) — jedna liczba zamiast Cech i Umiejętności.
        Wystawiona od etapu 38a, bo do tej pory dostawał ją wyłącznie
        funkcjonariusz Wsparcia z reguły, a MG stawiający C-SWAT ręką nie miał
        czym: wpisana Umiejętność 14 dawała REF **plus** czternaście, czyli
        Cechę policzoną dwa razy.
      */}
      <label className="auth-label">
        <input
          type="checkbox"
          checked={profile.combatValue !== null}
          onChange={(e) => set('combatValue', e.target.checked ? profile.skillLevel : null)}
        />{' '}
        Wartość bojowa zamiast Cech
      </label>
      {profile.combatValue !== null && (
        <div className="scene-editor-row">
          <NumberStepper
            min={0}
            max={CPRED_COMBAT_VALUE_MAX}
            value={profile.combatValue}
            onChange={(value) => set('combatValue', value)}
            label="Wartość bojowa"
          />
          <span className="auth-hint">
            Atak i obrona jedną liczbą, z Cechą już w środku (s. 158). Tak liczą się funkcjonariusze
            Wsparcia, Demony i wieżyczki. Umiejętność, Unik i poziomy Testów niżej nic wtedy nie
            znaczą; REF nadal liczy Inicjatywę.
          </span>
        </div>
      )}
      <label className="auth-label">
        <input
          type="checkbox"
          checked={profile.noBulletDodge}
          onChange={(e) => set('noBulletDodge', e.target.checked)}
        />{' '}
        Nie unika pocisków (s. 158)
      </label>

      <label className="auth-label" htmlFor="statist-weapon">
        Broń
      </label>
      <select
        id="statist-weapon"
        value={profile.weaponId ?? ''}
        onChange={(e) => pickWeapon(e.target.value)}
      >
        <option value="">— bez broni (pięści) —</option>
        {weapons.map((weapon) => (
          <option key={weapon.id} value={weapon.id}>
            {weapon.name}
          </option>
        ))}
      </select>
      <div className="scene-editor-row">
        <span className="auth-label" title="Naboje w magazynku">
          Amunicja
          <NumberStepper
            min={0}
            max={profile.ammoMax}
            value={Math.min(profile.ammoCurrent, profile.ammoMax)}
            onChange={(value) => set('ammoCurrent', value)}
            label="Naboje w magazynku statysty"
          />
        </span>
        <span className="auth-hint">z {profile.ammoMax}</span>
      </div>
      <StatistSkillFields profile={profile} onChange={onChange} />
      <p className="auth-hint">
        Reszta Cech to 5 (przeciętny człowiek).{' '}
        {hpFromBar
          ? 'PW bierze się z paska powyżej.'
          : `Bez zaznaczonego „Paska HP" karta ma PW ${profile.hpCurrent}/${profile.hpMax} — zaznacz go, żeby wpisać inne.`}{' '}
        Zapis zakłada figurze kartę postaci — stanie w panelu postaci obok reszty i da się ją tam
        dopisać.
      </p>
    </>
  );
}

/**
 * Umiejętności figury bez karty (31.08) — lista „co ta figura umie".
 *
 * Do tej pory profil miał **jeden** poziom Umiejętności i należał on do broni.
 * To był świadomy wybór etapu 16b (ganger, który strzela na 4, nie ma być
 * księgowym na 4) i zostaje nim: ta lista jest tym, co dopisuje się osobno,
 * wpis po wpisie. Wsparcie 10. poziomu wpisuje sobie swoje piętnaście samo,
 * przy stawianiu figury (s. 159); tutaj MG dokłada Percepcję ochroniarzowi
 * albo Kryptografię hakerowi zza ściany.
 *
 * Bez rzutu z tej listy Umiejętność nie istnieje — pasek pokazuje wyłącznie to,
 * co tu stoi. Poziom 0 kasuje wpis, bo umieć coś na zero to nie umieć.
 */
function StatistSkillFields({
  profile,
  onChange,
}: {
  profile: CpredStatistQuick;
  onChange: (next: CpredStatistQuick) => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const [picked, setPicked] = useState('');
  const skills = profile.skills ?? {};
  const byId = new Map(registry.skills.map((skill) => [skill.id, skill]));
  const rows = Object.entries(skills)
    .map(([id, level]) => ({ id, level, name: byId.get(id)?.name ?? id }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const free = registry.skills
    .filter((skill) => skills[skill.id] === undefined)
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));

  function write(next: Record<string, number>): void {
    onChange({ ...profile, skills: next });
  }

  return (
    <>
      <p className="auth-label">Testy poza bronią i Unikiem</p>
      <p className="auth-hint">
        Zwykły poziom Umiejętności — Cecha dolicza się na wierzchu, tak jak na karcie postaci.
        Figura z <strong>Wartością bojową</strong> rzuca nią zamiast tego, bo tamta liczba ma Cechę
        już w środku.
      </p>
      {rows.map((row) => (
        <div key={row.id} className="scene-editor-row">
          <span className="auth-hint">{row.name}</span>
          <NumberStepper
            min={0}
            max={SKILL_LEVEL_MAX}
            value={row.level}
            readOnly={profile.combatValue !== null}
            label={`Poziom: ${row.name}`}
            onChange={(level) => {
              const next = { ...skills };
              if (level > 0) next[row.id] = level;
              else delete next[row.id];
              write(next);
            }}
          />
          <button
            type="button"
            className="small-button"
            title={`Usuń Umiejętność: ${row.name}`}
            aria-label={`Usuń Umiejętność: ${row.name}`}
            onClick={() => {
              const next = { ...skills };
              delete next[row.id];
              write(next);
            }}
          >
            ✕
          </button>
        </div>
      ))}
      {rows.length < STATIST_SKILL_MAX && free.length > 0 && (
        <div className="scene-editor-row">
          <select
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
            aria-label="Umiejętność do dodania"
          >
            <option value="">— dodaj Umiejętność —</option>
            {free.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="small-button"
            disabled={picked === ''}
            onClick={() => {
              if (picked === '') return;
              write({ ...skills, [picked]: profile.skillLevel });
              setPicked('');
            }}
          >
            Dodaj
          </button>
        </div>
      )}
    </>
  );
}

function TokenEditDialog({ token, onClose }: { token: TokenView; onClose: () => void }) {
  const [name, setName] = useState(token.name);
  // Trzy stany aliasu z jednej kolumny: brak (gracz widzi prawdziwą nazwę),
  // tekst (widzi tekst) i pusty tekst (nie widzi żadnej etykiety).
  const [hasAlias, setHasAlias] = useState(token.publicName !== undefined);
  const [publicName, setPublicName] = useState(token.publicName ?? '');
  const [size, setSize] = useState(token.size);
  const [ownerId, setOwnerId] = useState<string | ''>(token.ownerId ?? '');
  const [characterId, setCharacterId] = useState<string | ''>(token.characterId ?? '');
  const [hasHp, setHasHp] = useState(token.hp != null);
  const [hpCurrent, setHpCurrent] = useState(token.hp?.current ?? 10);
  const [hpMax, setHpMax] = useState(token.hp?.max ?? 10);
  const [visionRange, setVisionRange] = useState(
    token.visionRange == null ? '' : String(token.visionRange),
  );
  // „Oczy drużyny" (etap 45): '' — samo (figura gracza tak, figura MG nie).
  const [sharedVision, setSharedVision] = useState<'' | 'yes' | 'no'>(
    token.sharedVision == null ? '' : token.sharedVision ? 'yes' : 'no',
  );
  // Postawa (etap 56): '' — samo (figura gracza Przyjazna, NPC Neutralny).
  const [disposition, setDispositionField] = useState<TokenDisposition | ''>(
    token.disposition ?? '',
  );
  // Ciepło dla termowizji (etap 75b): '' — samo (z ikony i pojemnika).
  const [heat, setHeat] = useState<HeatLevel | ''>(token.heat ?? '');
  // PT Percepcji ukrytej figury bez karty (etap 58d): '' — nikt jej sam nie zauważy.
  const [spotDv, setSpotDv] = useState(token.spotDv == null ? '' : String(token.spotDv));
  const [hasLight, setHasLight] = useState(token.light != null);
  const [lightBrightM, setLightBrightM] = useState(
    token.light?.brightM ?? TOKEN_LIGHT_DEFAULT_BRIGHT_M,
  );
  const [lightDimM, setLightDimM] = useState(token.light?.dimM ?? TOKEN_LIGHT_DEFAULT_DIM_M);
  const [lightColor, setLightColor] = useState(token.light?.color ?? LIGHT_DEFAULT_COLOR);
  const [lightFlicker, setLightFlicker] = useState(token.light?.flicker ?? false);
  const [players, setPlayers] = useState<PlayerOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const characters = useCharacterStore((s) => s.characters);
  const characterOrder = useCharacterStore((s) => s.order);
  /**
   * Karta figury prowadzonej przez MG — ta, którą pisze szybki edytor.
   *
   * Karta z właścicielem tędy nie idzie: to postać gracza i statystyki zmienia
   * się na niej, a nie sześcioma polami w menu żetonu.
   */
  const figureCard =
    token.characterId && characters[token.characterId]?.ownerId === null
      ? characters[token.characterId]
      : null;
  const [hasProfile, setHasProfile] = useState(figureCard !== null);
  const [profile, setProfile] = useState<CpredStatistQuick>(() =>
    figureCard ? statistQuick(figureCard.data) : createDefaultStatistQuick(),
  );
  const linked = characterId !== '' && characters[characterId]?.ownerId != null;
  // Pełna karta NPC-a (wzorzec, „Nowa postać”): broń i pancerz w jej wierszach,
  // więc sześć pól kłamałoby („Umiejętność 0”) i dopisywało wiersze statysty
  // obok prawdziwych (66e pkt 13). Zapis dalej idzie przez `token:stat` —
  // z liczbami odczytanymi z karty pisze tylko PW z paska.
  const fullCard = !!figureCard && !cpredStatistQuickFits(figureCard.data);

  useEffect(() => {
    apiGet<CampaignDetail[]>('/api/campaigns')
      .then((campaigns) => {
        const active = campaigns.find((c) => c.open);
        setPlayers(active?.players.map((p) => ({ id: p.id, name: p.name })) ?? []);
      })
      .catch(() => setPlayers([]));
  }, []);

  async function save() {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      setError('Nazwa nie może być pusta.');
      return;
    }
    const parsedRange = visionRange.trim() === '' ? null : Number(visionRange);
    if (parsedRange !== null && (!Number.isFinite(parsedRange) || parsedRange <= 0)) {
      setError('Zasięg widzenia musi być liczbą metrów większą od zera (albo pusty).');
      return;
    }
    const parsedSpotDv = spotDv.trim() === '' ? null : Number(spotDv);
    if (
      parsedSpotDv !== null &&
      (!Number.isInteger(parsedSpotDv) || parsedSpotDv < 1 || parsedSpotDv > TOKEN_SPOT_DV_MAX)
    ) {
      setError(`PT Percepcji musi być liczbą całkowitą od 1 do ${TOKEN_SPOT_DV_MAX} (albo puste).`);
      return;
    }
    // Dopiero po walidacji (13.09): odmowa zasięgu zostawiała guzik
    // w „Zapisywanie…" na zawsze, a okno dawało się już tylko anulować.
    setSaving(true);
    setError(null);
    const patch: TokenPatch = {
      name: trimmed,
      // `null` zdejmuje alias, pusty tekst zostawia figurę bez etykiety.
      publicName: hasAlias ? publicName.trim() : null,
      size,
      ownerId: ownerId === '' ? null : ownerId,
      characterId: characterId === '' ? null : characterId,
      visionRange: parsedRange,
      sharedVision: sharedVision === '' ? null : sharedVision === 'yes',
      disposition: disposition === '' ? null : disposition,
      heat: heat === '' ? null : heat,
      spotDv: parsedSpotDv,
      // Taking the lamp away is `null`, not a lamp of radius zero — see
      // `sanitizeTokenLight`. The switch keeps whatever state it was in, so
      // retuning a lit torch does not put it out.
      light: hasLight
        ? {
            brightM: lightBrightM,
            dimM: lightDimM,
            color: lightColor,
            flicker: lightFlicker,
            on: token.light?.on ?? true,
          }
        : null,
      // Figura z kartą bierze PW z karty — nigdy się ich tu nie pisze.
      ...(linked || hasProfile ? {} : { hp: hasHp ? { current: hpCurrent, max: hpMax } : null }),
      // Odhaczenie „statystyk bojowych" odpina kartę i oddaje żetonowi własny
      // pasek PW. Samej karty **nie kasuje** — o tym pyta dopiero kosz figury,
      // bo skasowanie karty jest nieodwracalne, a odpięcie nie.
      ...(!hasProfile && figureCard ? { characterId: null } : {}),
    };
    const ack = await updateToken(token.id, patch);
    if (!ack.ok) {
      setSaving(false);
      setError('Nie udało się zapisać tokenu.');
      return;
    }
    // Karta po żetonie, nie odwrotnie: `token:update` mogło właśnie zmienić
    // podpięcie, a `token:stat` ma pisać do tego, co z tego wyszło.
    if (hasProfile && !linked) {
      const statAck = await statToken(token.id, {
        ...profile,
        // PW z paska nad formularzem — jeden komplet pól dla figury z kartą
        // i bez, żeby MG nie wpisywał tej samej liczby w dwóch miejscach.
        hpCurrent: hasHp ? hpCurrent : profile.hpCurrent,
        hpMax: hasHp ? hpMax : profile.hpMax,
      });
      if (!statAck.ok) {
        setSaving(false);
        setError('Nie udało się zapisać statystyk figury.');
        return;
      }
    }
    setSaving(false);
    onClose();
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h3 className="panel-section-title">Edycja tokenu</h3>

        <label className="auth-label" htmlFor="token-name">
          Nazwa
        </label>
        <input
          id="token-name"
          type="text"
          maxLength={64}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <label className="auth-label">
          <input
            type="checkbox"
            checked={hasAlias}
            onChange={(e) => setHasAlias(e.target.checked)}
          />{' '}
          Gracze widzą inną nazwę
        </label>
        {hasAlias && (
          <>
            <input
              id="token-public-name"
              type="text"
              maxLength={64}
              placeholder="np. Ochroniarz — puste = bez etykiety"
              value={publicName}
              onChange={(e) => setPublicName(e.target.value)}
              aria-label="Nazwa widoczna dla graczy"
            />
            <p className="auth-hint">
              {publicName.trim() === ''
                ? `Gracze nie zobaczą żadnej nazwy tej figury — ani na mapie, ani w Kolejce Inicjatywy. „${name.trim() || 'Token'}” zostaje u MG.`
                : `Gracze zobaczą „${publicName.trim()}” zamiast „${name.trim() || 'Token'}” — na mapie i w Kolejce Inicjatywy. Prawdziwa nazwa nie opuszcza serwera.`}
            </p>
            <p className="auth-hint">
              {`Karty na czacie piszą „${publicName.trim() || TOKEN_UNLABELLED_TABLE_NAME}” u wszystkich, także u MG. Karty wystawione wcześniej zostają, jak były.`}
            </p>
          </>
        )}

        <label className="auth-label" htmlFor="token-size">
          Rozmiar (kratki)
        </label>
        <select id="token-size" value={size} onChange={(e) => setSize(Number(e.target.value))}>
          {Array.from(
            { length: TOKEN_SIZE_MAX - TOKEN_SIZE_MIN + 1 },
            (_, i) => TOKEN_SIZE_MIN + i,
          ).map((s) => (
            <option key={s} value={s}>
              {s}×{s}
            </option>
          ))}
        </select>

        <label className="auth-label" htmlFor="token-vision">
          Zasięg widzenia (m)
        </label>
        <input
          id="token-vision"
          type="number"
          min={1}
          max={VISION_RANGE_MAX_METRES}
          step={0.5}
          placeholder="bez ograniczenia"
          value={visionRange}
          onChange={(e) => setVisionRange(e.target.value)}
          title="Działa na scenach w trybie „Dynamiczna”. Puste pole = widzi tak daleko, jak pozwalają ściany."
        />
        <p className="auth-hint">
          Puste pole = ograniczają tylko ściany. Ma znaczenie na scenach z trybem „Dynamiczna”.
        </p>

        {/* „Oczy drużyny" (etap 45, wzór: Observer z Foundry). */}
        <label className="auth-label" htmlFor="token-party-vision">
          Oczy drużyny
        </label>
        <select
          id="token-party-vision"
          className="text-input"
          value={sharedVision}
          onChange={(e) => setSharedVision(e.target.value as '' | 'yes' | 'no')}
          title="Figurę „oczu drużyny” każdy gracz widzi zawsze — w mgle, za ścianą, w ciemności — a w trybie „Dynamiczna” patrzy także jej oczami. „Samo” daje to figurom graczy tylko na scenie z włączonym „Gracze dzielą się widokiem” (Edycja sceny → Widoczność). Ukryta figura nie jest niczyimi oczami."
        >
          <option value="">Samo — figura gracza, gdy scena dzieli widok</option>
          <option value="yes">Tak — drużyna widzi ją i patrzy jej oczami</option>
          <option value="no">Nie — tylko jej gracz</option>
        </select>

        {/* Postawa (etap 56, wzór: Disposition z Foundry). */}
        <label className="auth-label" htmlFor="token-disposition">
          Postawa
        </label>
        <select
          id="token-disposition"
          className="text-input"
          value={disposition}
          onChange={(e) => setDispositionField(e.target.value as TokenDisposition | '')}
          title={DISPOSITION_HINTS.hostile}
        >
          <option value="">Samo — figura gracza Przyjazna, NPC Neutralna</option>
          {TOKEN_DISPOSITIONS.map((value) => (
            <option key={value} value={value}>
              {TOKEN_DISPOSITION_LABELS[value]}
            </option>
          ))}
        </select>

        {/* Ciepło dla termowizji (etap 75b). */}
        <label className="auth-label" htmlFor="token-heat">
          Ciepło
        </label>
        <select
          id="token-heat"
          className="text-input"
          value={heat}
          onChange={(e) => setHeat(e.target.value as HeatLevel | '')}
          title="Jak figurę widzi gracz z termowizją na ciemnej scenie: ciepła i gorąca dają plamę w mroku dalej niż noktowizja, zimnej termowizja nie widzi. „Samo”: kamera, mina, czujnik, terminal i pojemnik zimne, reszta ciepła."
        >
          <option value="">
            Samo (
            {
              HEAT_LEVEL_LABELS[
                autoHeatOfToken({ glyph: token.glyph, container: !!token.container })
              ]
            }
            )
          </option>
          {HEAT_LEVELS.map((value) => (
            <option key={value} value={value}>
              {HEAT_LEVEL_LABELS[value]}
            </option>
          ))}
        </select>

        {/* Ukryta figura bez karty (etap 58d): z kartą rzuca Skradanie sama. */}
        {characterId === '' && !hasProfile && (
          <>
            <label className="auth-label" htmlFor="token-spot-dv">
              PT Percepcji, gdy ukryta
            </label>
            <input
              id="token-spot-dv"
              type="number"
              min={1}
              max={TOKEN_SPOT_DV_MAX}
              step={1}
              placeholder="nikt jej sam nie zauważy"
              value={spotDv}
              onChange={(e) => setSpotDv(e.target.value)}
              title="Postać gracza, która podejdzie na 4 m do ukrytej figury, staje i rzuca Percepcję przeciw temu PT. Figura z kartą rzuca zamiast tego Skradanie. Puste — odsłaniasz ją tylko ręką."
            />
          </>
        )}

        <label className="auth-label">
          <input
            type="checkbox"
            checked={hasLight}
            onChange={(e) => setHasLight(e.target.checked)}
          />{' '}
          Nosi światło (latarka, pochodnia)
        </label>
        {hasLight && (
          <>
            <div className="scene-editor-row">
              <label className="auth-label" htmlFor="token-light-bright">
                jasno (m)
              </label>
              <input
                id="token-light-bright"
                type="number"
                className="scene-number-input"
                min={0}
                max={LIGHT_RADIUS_MAX_METRES}
                step={1}
                value={lightBrightM}
                onChange={(e) => setLightBrightM(Number(e.target.value))}
              />
              <label className="auth-label" htmlFor="token-light-dim">
                mrok (m)
              </label>
              <input
                id="token-light-dim"
                type="number"
                className="scene-number-input"
                min={0}
                max={LIGHT_RADIUS_MAX_METRES}
                step={1}
                value={lightDimM}
                onChange={(e) => setLightDimM(Number(e.target.value))}
              />
            </div>
            <div className="map-color-row" role="group" aria-label="Barwa światła tokenu">
              {LIGHT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`map-color${lightColor === color ? ' map-color--active' : ''}`}
                  style={{ background: color }}
                  title={`Barwa ${color}`}
                  aria-label={`Barwa ${color}`}
                  aria-pressed={lightColor === color}
                  onClick={() => setLightColor(color)}
                />
              ))}
            </div>
            <label className="auth-label">
              <input
                type="checkbox"
                checked={lightFlicker}
                onChange={(e) => setLightFlicker(e.target.checked)}
              />{' '}
              Migotanie (ogień, psujący się neon)
            </label>
            <p className="auth-hint">
              Latarkę zapala i gasi także sam gracz — z paska mapy albo z menu tokenu. Widać ją
              tylko na ciemnych scenach w trybie „Dynamiczna”.
            </p>
          </>
        )}

        <label className="auth-label" htmlFor="token-owner">
          Właściciel
        </label>
        <select id="token-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
          <option value="">— MG (NPC) —</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <label className="auth-label" htmlFor="token-character">
          Karta postaci
        </label>
        <select
          id="token-character"
          value={characterId}
          onChange={(e) => setCharacterId(e.target.value)}
          title="Powiązanie z kartą: pasek PW tokenu czyta wtedy wartości z karty"
        >
          <option value="">— brak (własne HP tokenu) —</option>
          {characterOrder.map((id) => {
            const character = characters[id];
            if (!character) return null;
            // Kartę pojemnika (46b) wiąże z figurą narzędzie „📦”, nie ta lista.
            if (isContainerCard(character.data) && id !== characterId) return null;
            return (
              <option key={id} value={id}>
                {character.name}
              </option>
            );
          })}
        </select>

        {linked ? (
          <p className="placeholder-text">
            Pasek PW pochodzi z karty postaci — zmieniaj go na karcie albo skrótami +/− w menu
            tokenu.
          </p>
        ) : (
          <label className="auth-label">
            <input type="checkbox" checked={hasHp} onChange={(e) => setHasHp(e.target.checked)} />{' '}
            Pasek HP
          </label>
        )}
        {!linked && hasHp && (
          <div className="scene-editor-row">
            <input
              type="number"
              className="scene-number-input"
              min={0}
              max={TOKEN_HP_LIMIT}
              value={hpCurrent}
              onChange={(e) => setHpCurrent(Number(e.target.value))}
            />
            <span>/</span>
            <input
              type="number"
              className="scene-number-input"
              min={1}
              max={TOKEN_HP_LIMIT}
              value={hpMax}
              onChange={(e) => setHpMax(Number(e.target.value))}
            />
          </div>
        )}

        {!linked && (
          <>
            <label className="auth-label">
              <input
                type="checkbox"
                checked={hasProfile}
                onChange={(e) => setHasProfile(e.target.checked)}
              />{' '}
              Statystyki bojowe (figura dostaje własną kartę)
            </label>
            {hasProfile && fullCard && figureCard && (
              <div className="scene-editor-row">
                <span className="auth-hint">
                  Figura ma pełną kartę — broń, pancerz i Umiejętności zmieniasz na niej.
                </span>
                <button
                  type="button"
                  className="small-button"
                  onClick={() => {
                    useCharacterStore.getState().openSheet(figureCard.id);
                    onClose();
                  }}
                >
                  📄 Otwórz kartę
                </button>
              </div>
            )}
            {hasProfile && !fullCard && (
              <StatistProfileFields profile={profile} onChange={setProfile} hpFromBar={hasHp} />
            )}
          </>
        )}

        {error && <p className="auth-error">{error}</p>}
        <div className="scene-editor-row">
          <button
            className="primary-button"
            type="button"
            onClick={() => void save()}
            disabled={saving}
          >
            {saving ? 'Zapisywanie…' : 'Zapisz'}
          </button>
          <button type="button" className="small-button" onClick={onClose}>
            Anuluj
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Naklejki, które **same** niczego nie liczą — i muszą to powiedzieć.
 *
 * „Onieśmielony" bierze się z przegranej Konfrontacji (23c) i kara −2 wymaga
 * dwóch rzeczy naraz: naklejki i adresu przeciwnika zapisanego przy figurze.
 * Od 22.08 drugą połowę da się dopisać ręcznie — listą „Boi się:" pod statusami
 * (`token:feared`) — więc zdanie mówi, gdzie ją znaleźć, zamiast samo ostrzegać.
 */
const STATUS_HINTS: Record<string, string> = {
  [CPRED_INTIMIDATED_STATUS_ID]:
    'Sama naklejka nie nakłada −2 — kara należy się konkretnemu przeciwnikowi. Zaznacz go na liście „Boi się:" poniżej, inaczej naklejka jest tylko oznaczeniem opisowym.',
};

/**
 * „Boi się:" — druga połowa kary za przegraną Konfrontację (23c).
 *
 * Lista figur sceny z polami wyboru, bo Konfrontacji można przegrać kilka
 * naraz. Bez zaznaczonego kogoś naklejka „Onieśmielony" nic nie liczy, i to
 * jest jedyny powód, dla którego ta sekcja istnieje — pokazuje się wyłącznie
 * przy zaznaczonym statusie, żeby nie zaśmiecać menu każdego żetonu.
 */
function FearedPicker({ token }: { token: TokenView }) {
  const tokens = useTokenStore((s) => s.tokens);
  const feared = token.feared ?? [];
  const others = Object.values(tokens)
    .filter((other) => other.sceneId === token.sceneId && other.id !== token.id)
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));

  function toggle(otherId: string) {
    const next = feared.includes(otherId)
      ? feared.filter((id) => id !== otherId)
      : [...feared, otherId];
    void setTokenFeared(token.id, next);
  }

  return (
    <>
      <p className="context-menu-section">
        Boi się{feared.length === 0 ? ' — nikogo, więc −2 nie działa' : ''}
      </p>
      {others.length === 0 ? (
        <p className="context-menu-empty">Na scenie nie ma nikogo innego.</p>
      ) : (
        <div className="context-menu-statuses">
          {others.map((other) => (
            <label
              key={other.id}
              className="context-menu-status"
              title={`−2 do Testów tej figury przeciwko: ${other.name}`}
            >
              <input
                type="checkbox"
                checked={feared.includes(other.id)}
                onChange={() => toggle(other.id)}
              />
              {other.name}
            </label>
          ))}
        </div>
      )}
    </>
  );
}

export function TokenContextMenu({ menu, onClose }: { menu: TokenMenuState; onClose: () => void }) {
  const token = useTokenStore((s) => s.tokens[menu.tokenId]);
  const statuses = useTokenStore((s) => s.statuses);
  const combat = useCombatStore((s) => s.combat);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  // Etap 46a: sklep tej figury (u MG lista ma id karty i przełącznik „Otwarte”).
  const shop = useExchangeStore((s) =>
    token?.characterId ? s.shops.find((row) => row.characterId === token.characterId) : undefined,
  );
  const [editing, setEditing] = useState(false);
  const [aiming, setAiming] = useState(false);
  const [staring, setStaring] = useState(false);
  const [picturing, setPicturing] = useState(false);
  const [guarding, setGuarding] = useState(false);
  const groupIds = useSelectionStore((s) => s.groupIds);
  const steered = useSelectionStore((s) => s.tokenId);
  const fightOn = (combat?.round ?? 0) >= 1;
  const encounterIds =
    groupIds.length > 1 && groupIds.includes(menu.tokenId) ? groupIds : [menu.tokenId];
  const encounterAllIn = encounterState(encounterIds, combat).allIn;
  const doubleRight = useDoubleRightTarget(menu.tokenId, onClose);
  const placement = useMenuTop(menu.y);
  // Etap 58b: strefy, które gracz ma w payloadzie (jawne albo zauważone).
  const zones = useZoneStore((s) => s.zones);
  const scene = useSceneStore((s) => s.effectiveScene);

  // The token can vanish under the open menu (deleted in another tab).
  useEffect(() => {
    if (!token) onClose();
  }, [token, onClose]);

  // Esc zamyka menu (21.10) — i tylko menu: nasłuch w fazie przechwytywania
  // zatrzymuje klawisz, zanim drabinka Esc mapy zdejmie przy okazji zaznaczenie.
  // Okno edycji zostaje przy swoich przyciskach.
  useEffect(() => {
    if (editing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editing, onClose]);
  if (!token) return null;

  if (editing) {
    return (
      <TokenEditDialog
        token={token}
        onClose={() => {
          setEditing(false);
          onClose();
        }}
      />
    );
  }

  const left = Math.min(menu.x, window.innerWidth - MENU_WIDTH - MENU_MARGIN);
  const top = placement.top;

  function inspect() {
    if (!token) return;
    useSightingStore.getState().open(token.id);
    onClose();
  }

  /*
   * „Podejdź sam” (20.12.2026, decyzje MG): u gracza te pozycje są czynne
   * także z daleka — zaznaczona postać podchodzi na wyciągnięcie ręki
   * i dopiero wtedy otwiera okno (`approachThen`). MG nie podchodzi.
   */

  /** Etap 66h2: okno płatnego leczenia u tej figury. */
  function openClinic() {
    if (!token) return;
    const doctorId = token.id;
    onClose();
    approachThen({ tokenId: doctorId }, () => useClinicStore.getState().open(doctorId));
  }

  /** Etap 77c: okno chromu u Medyka z Chirurgią przy tej figurze. */
  function openChromeClinic() {
    if (!token) return;
    const surgeonId = token.id;
    onClose();
    approachThen({ tokenId: surgeonId }, (characterId) =>
      useChromeClinicStore.getState().open(surgeonId, characterId ? { characterId } : undefined),
    );
  }

  /** 29.11: okno płatnej naprawy u tej figury. */
  function openRepairShop() {
    if (!token) return;
    const techId = token.id;
    onClose();
    approachThen({ tokenId: techId }, () => useRepairShopStore.getState().open(techId));
  }

  /** Etap 46a: jedno wejście do okna „Wymiana” — handel, łup, sklep, tryb MG. */
  function openExchange() {
    if (!token) return;
    const target = token;
    onClose();
    approachThen({ tokenId: target.id }, (characterId) => {
      // Po marszu figura stoi gdzie indziej — świeży stan z mapy.
      const fresh = useTokenStore.getState().tokens[target.id] ?? target;
      void openExchangeAtToken(fresh, 'menu', characterId);
    });
  }

  /*
   * Etap 41: menu gracza to **jedna pozycja**, i celowo tylko jedna.
   *
   * Cała reszta tego menu jest warsztatem MG — ukrywanie figur, naklejki,
   * kolejka walki, edycja żetonu — a atak i Konfrontację gracz ma z celownika
   * i z paska akcji, gdzie płaci się za nie budżetem tury. Dokładanie ich tutaj
   * dałoby drugie wejście do tego samego, tyle że z pominięciem paska.
   *
   * Etap 38c dołożył drugą pozycję — handel, a 46a zrobił z niej „Wymianę”
   * (handel, łup, sklep w jednym oknie). Nie łamie tamtej zasady: wymiany nie
   * ma na pasku akcji i nie kosztuje budżetu tury, więc to jest jej jedyne
   * wejście z mapy, a nie drugie. Własnej figurze wymiany się nie proponuje.
   */
  // Etap 46b2: pojemnik nie jest kimś — nie ma czego oglądać, nie walczy,
  // nie dostaje naklejek ani kopii. Zostaje okno „Wymiana” i warsztat MG.
  const isContainer = token.container !== undefined;
  if (!isGm) {
    const own = token.ownerId === userId;
    // Etap 58b: „Rozbrój” przy własnej figurze z kartą, gdy w zasięgu ręki
    // leży strefa, którą gracz widzi. Czy da się ją rozbroić, mówi serwer.
    const characterId = token.characterId;
    const disarmable =
      own && characterId && !isContainer && token.sceneId === scene?.id
        ? zonesWithinReach(token, zones, scene)
        : [];
    return (
      <>
        <MenuBackdrop onClose={onClose} onRightDown={doubleRight} />
        <div
          ref={placement.ref}
          className="context-menu"
          style={{ left, top, width: MENU_WIDTH }}
          onPointerDown={doubleRight}
        >
          <p className="context-menu-title">{token.name}</p>
          {!isContainer && (
            <button type="button" className="context-menu-item" onClick={inspect}>
              🔍 Przyjrzyj się…
            </button>
          )}
          {isContainer ? (
            <button type="button" className="context-menu-item" onClick={openExchange}>
              📦 Otwórz… — {CONTAINER_LOCK_LABELS[token.container!.lock].toLowerCase()}
            </button>
          ) : (
            !own && (
              <button type="button" className="context-menu-item" onClick={openExchange}>
                🤝 Wymiana…
              </button>
            )
          )}
          {/* Etap 66h2: płatne leczenie u lekarza-NPC-a — okno z ofertą, bez
              budżetu tury (w walce lekarz nie przyjmuje). */}
          {token.clinic === true && !own && !fightOn && (
            <button type="button" className="context-menu-item" onClick={openClinic}>
              🩺 Leczenie…
            </button>
          )}
          {/* Etap 77c: chrom u Medyka z Chirurgią — także u własnej figury
              Medyka (sam sobie wszczepi z galerii, s. 226). */}
          {token.chromeClinic === true && !fightOn && (
            <button type="button" className="context-menu-item" onClick={openChromeClinic}>
              🦾 Cyborgizacje…
            </button>
          )}
          {token.repairShop === true && !own && !fightOn && (
            <button type="button" className="context-menu-item" onClick={openRepairShop}>
              🔧 Naprawa…
            </button>
          )}
          {disarmable.map((zone) => (
            <button
              key={zone.id}
              type="button"
              className="context-menu-item"
              title="Test Elektroniki i zabezpieczeń z PT systemu; jedna próba na postać, a duża porażka go odpala"
              onClick={() => {
                onClose();
                void startDisarm(zone, characterId!);
              }}
            >
              🛠 Rozbrój: {zone.name}
            </button>
          ))}
        </div>
      </>
    );
  }

  function toggleStatus(statusId: string) {
    if (!token) return;
    const next = token.statuses.includes(statusId)
      ? token.statuses.filter((s) => s !== statusId)
      : [...token.statuses, statusId];
    void updateToken(token.id, { statuses: next });
  }

  /**
   * Quick damage/healing from the map. For a linked token the server writes
   * the value through to the sheet, so both stay in sync.
   */
  function changeHp(delta: number) {
    const hp = token?.hp;
    if (!token || !hp) return;
    const current = Math.max(0, Math.min(hp.max, hp.current + delta));
    if (current === hp.current) return;
    void updateToken(token.id, { hp: { current, max: hp.max } });
  }

  function openSheet() {
    if (!token?.characterId) return;
    useCharacterStore.getState().openSheet(token.characterId);
    onClose();
  }

  /** Etap 46a: „Otwórz sklep / Zamknij sklep” jednym kliknięciem, bez karty. */
  async function toggleShop() {
    if (!token?.characterId || !shop) return;
    const ack = await configMerchant({
      characterId: token.characterId,
      merchant: { open: shop.open !== true },
    });
    noteAck('exchange', ack, merchantErrorText);
    onClose();
  }

  async function duplicate() {
    if (!token) return;
    const ack = await duplicateToken(token.id);
    noteAck('token', ack, tokenErrorText);
    onClose();
  }

  async function remove() {
    if (!token) return;
    if (!window.confirm(`Usunąć token „${token.name}”?`)) return;
    // Drugie pytanie tylko wtedy, gdy jest o co pytać — patrz `figure-cards.ts`.
    await deleteToken(token.id, askAboutFigureCard(token));
    onClose();
  }

  return (
    <>
      <MenuBackdrop onClose={onClose} onRightDown={doubleRight} />
      <div
        ref={placement.ref}
        className="context-menu"
        style={{ left, top, width: MENU_WIDTH }}
        onPointerDown={doubleRight}
      >
        <p className="context-menu-title">{token.name}</p>
        {token.hp && (
          <div className="context-menu-hp">
            <span className="context-menu-hp-value" title="Punkty Wytrzymałości">
              PW {token.hp.current}/{token.hp.max}
            </span>
            <span className="context-menu-hp-buttons">
              {[-5, -1, 1, 5].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  className="small-button"
                  onClick={() => changeHp(delta)}
                  title={delta < 0 ? `Obrażenia ${-delta}` : `Leczenie ${delta}`}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
            </span>
          </div>
        )}
        {/* Etap 50b: w trwającej walce klik na mapie nie zaznacza innej figury
            — MG bierze ją stąd albo z portretu na pasie inicjatywy. */}
        {fightOn && !isContainer && steered !== token.id && (
          <button
            type="button"
            className="context-menu-item"
            title="Zaznacza figurę: klik w podłogę prowadzi ją, a broń z paska strzela z niej."
            onClick={() => {
              takeFigure(token.id, false);
              onClose();
            }}
          >
            🕹 Prowadź tę figurę
          </button>
        )}
        {token.characterId && (
          <button type="button" className="context-menu-item" onClick={openSheet}>
            {isContainer ? '📄 Otwórz kartę pojemnika' : '📄 Otwórz kartę postaci'}
          </button>
        )}
        {/* Etap 46a: jedno okno „Wymiana” zamiast „Przeszukaj” i „Handluj jako
            NPC”. Otwiera się „od strony” tej figury — jej ekwipunek po lewej,
            w trybie MG; handel jako NPC i sklep wybiera się w nagłówku. */}
        {token.characterId && (
          <button type="button" className="context-menu-item" onClick={openExchange}>
            {isContainer ? '📦 Wymiana…' : '🤝 Wymiana…'}
          </button>
        )}
        {shop && (
          <button type="button" className="context-menu-item" onClick={() => void toggleShop()}>
            🛒 {shop.open ? 'Zamknij sklep' : 'Otwórz sklep'}
          </button>
        )}
        {token.clinic === true && (
          <button type="button" className="context-menu-item" onClick={openClinic}>
            🩺 Leczenie…
          </button>
        )}
        {token.chromeClinic === true && (
          <button type="button" className="context-menu-item" onClick={openChromeClinic}>
            🦾 Cyborgizacje…
          </button>
        )}
        {token.repairShop === true && (
          <button type="button" className="context-menu-item" onClick={openRepairShop}>
            🔧 Naprawa…
          </button>
        )}
        {!isContainer && (
          <>
            {/* Etap 41: to samo okno, które widzi gracz — MG zagląda w nie, żeby
                sprawdzić, co druga strona jest w stanie o tej figurze zobaczyć. */}
            <button type="button" className="context-menu-item" onClick={inspect}>
              🔍 Przyjrzyj się…
            </button>
            {/* Stage 16b: the map's own way into the attack. Before it, firing meant
                opening somebody's sheet — and an NPC without one could not fire. */}
            <button
              type="button"
              className="context-menu-item"
              onClick={() => setAiming((open) => !open)}
            >
              🎯 Atak…
            </button>
            {aiming && <AttackLauncher token={token} onArmed={onClose} />}
            {/* Stage 23c: „pojedynek spojrzeń" — the other way a conflict on the
                Street gets settled, and the only one that costs no Action. */}
            <button
              type="button"
              className="context-menu-item"
              onClick={() => setStaring((open) => !open)}
            >
              😠 Konfrontacja…
            </button>
            {staring && <FacedownLauncher target={token} onArmed={onClose} />}
          </>
        )}
        <button
          type="button"
          className="context-menu-item"
          onClick={() => void updateToken(token.id, { hidden: !token.hidden }).then(onClose)}
          title={
            token.spottedBy
              ? `Zauważyło ją ${token.spottedBy} z graczy — widzą ją tylko oni.`
              : undefined
          }
        >
          {token.hidden ? '👁 Pokaż graczom' : '🚫 Ukryj przed graczami'}
          {token.hidden && token.spottedBy ? ` (zauważona: ${token.spottedBy})` : ''}
        </button>
        {/* Skradanie figury gracza (etap 61): MG przerywa tryb jak gracz swoim slotem. */}
        {token.sneaking && (
          <button
            type="button"
            className="context-menu-item"
            title="Postać wychodzi z trybu skradania; gracz dostaje pasek „MG przerywa skradanie”."
            onClick={() =>
              void stopSneak(token.id).then((ack) => {
                noteAck('sneak', ack, sneakErrorText);
                onClose();
              })
            }
          >
            🥷 Przerwij skradanie{typeof token.sneakDv === 'number' ? ` (PT ${token.sneakDv})` : ''}
          </button>
        )}
        {token.light && (
          <button
            type="button"
            className="context-menu-item"
            onClick={() => void toggleTokenLight(token.id).then(onClose)}
          >
            {token.light.on ? '🌑 Zgaś latarkę' : '🔆 Zapal latarkę'}
          </button>
        )}
        {/* Postawa (etap 56, Disposition z Foundry): wroga figura zauważona
            przez drużynę zakłada starcie. Jak „Do starcia” — na całą grupę. */}
        {!isContainer && (
          <div className="context-menu-disposition" role="group" aria-label="Postawa figury">
            {TOKEN_DISPOSITIONS.map((disposition) => (
              <button
                key={disposition}
                type="button"
                className={`disposition-chip disposition-chip--${disposition}`}
                aria-pressed={dispositionOf(token) === disposition}
                title={DISPOSITION_HINTS[disposition]}
                onClick={() => void setDisposition(encounterIds, disposition).then(onClose)}
              >
                {TOKEN_DISPOSITION_LABELS[disposition]}
              </button>
            ))}
          </div>
        )}
        {/* „⚔ Do starcia” (etap 50a, wzór Foundry): także bez walki — pierwsze
            przełączenie zakłada starcie „Przed walką” z drużyną w środku.
            Figura z zaznaczonej grupy przełącza całą grupę, jak w Foundry. */}
        {!isContainer && (
          <button
            type="button"
            className="context-menu-item"
            title="Wpisuje figurę do kolejki inicjatywy albo ją z niej zdejmuje. Bez walki zakłada starcie „Przed walką” z figurami graczy."
            onClick={() => void toggleEncounter(encounterIds).then(onClose)}
          >
            {encounterAllIn ? '⚔ Usuń ze starcia' : '⚔ Do starcia'}
            {encounterIds.length > 1 && ` (${encounterIds.length})`}
          </button>
        )}
        <button type="button" className="context-menu-item" onClick={() => setEditing(true)}>
          ✏️ Edytuj…
        </button>
        {/* Etap 70d: wieżyczka i dron rysują swój obszar straży od figury. */}
        {hasGuardArea(token.glyph) && (
          <button
            type="button"
            className="context-menu-item"
            aria-expanded={guarding}
            title="Prostokąt, na którym figura sama strzela do intruzów, i wpis systemu obronnego z jej liczbami"
            onClick={() => setGuarding((open) => !open)}
          >
            🛡 Obszar straży…
          </button>
        )}
        {guarding && hasGuardArea(token.glyph) && <GuardAreaPanel token={token} onDone={onClose} />}
        {/* Etap 70f: stan urządzenia w Sieci bez runu — MG budzi uśpionego drona. */}
        <NetDeviceSwitchItem token={token} onDone={onClose} />
        <button
          type="button"
          className="context-menu-item"
          title="Obrazek figury z biblioteki zakładki „Grafiki”"
          onClick={() => setPicturing((open) => !open)}
        >
          🖼 Zmień grafikę…
        </button>
        {picturing && <TokenImagePicker token={token} onDone={onClose} />}
        {/* Kopia figury (etap 35). Gestem robi to Alt+przeciągnięcie, ale gest
            trzeba znać — a menu jest miejscem, w którym MG szuka wszystkiego,
            co da się zrobić z tą jedną figurą. */}
        {!isContainer && (
          <button
            type="button"
            className="context-menu-item"
            title="Postaw obok kopię tej figury (Alt+przeciągnięcie robi to gestem)"
            onClick={() => void duplicate()}
          >
            ⧉ Duplikuj
          </button>
        )}
        <button
          type="button"
          className="context-menu-item context-menu-item--danger"
          onClick={() => void remove()}
        >
          🗑 Usuń
        </button>
        {statuses.length > 0 && !isContainer && (
          <>
            <p className="context-menu-section">Statusy</p>
            <div className="context-menu-statuses">
              {statuses.map((status) => (
                <label
                  key={status.id}
                  className="context-menu-status"
                  title={STATUS_HINTS[status.id] ?? status.name}
                >
                  <input
                    type="checkbox"
                    checked={token.statuses.includes(status.id)}
                    onChange={() => toggleStatus(status.id)}
                  />
                  <StatusIcon src={status.icon} />
                  {status.name}
                </label>
              ))}
            </div>
            {token.statuses.includes(CPRED_INTIMIDATED_STATUS_ID) && <FearedPicker token={token} />}
          </>
        )}
      </div>
    </>
  );
}
