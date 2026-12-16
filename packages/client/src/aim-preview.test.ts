import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CHASE_SETTINGS,
  ROLE_GM,
  buildLightMask,
  createDefaultCharacterData,
  type CompendiumEntry,
  type CpredCharacterData,
  type CpredSkillDefinition,
  type LightSource,
  type SceneView,
  type TokenView,
  type WeaponTypeDefinition,
} from '@vtt/shared';
import { intentFromTargeting, planAttackPreview } from './attack-targeting.js';
import type { AttackTargeting } from './stores/attackStore.js';
import { useAuthStore } from './stores/authStore.js';
import { useCharacterStore } from './stores/characterStore.js';
import { useCompendiumStore } from './stores/compendiumStore.js';
import { useCoverStore } from './stores/coverStore.js';
import { useLightStore } from './stores/lightStore.js';
import { useSceneStore } from './stores/sceneStore.js';
import { useSmokeStore } from './stores/smokeStore.js';
import { useTokenStore } from './stores/tokenStore.js';
import { useWallStore } from './stores/wallStore.js';

/**
 * Dymek celowania a nabój w komorze (błąd #4 z sesji testów walki 08.08).
 *
 * Z załadowaną amunicją śrutową dymek nad celem wypisywał przedział i PT
 * **z tabeli kul** („Przedział 7–12 m · PT 15"), klik ładował kubek, a dopiero
 * rzut wracał odmową „Cel jest poza zasięgiem tej broni". Przyczyna: klient
 * budował podgląd bez profilu naboju, choć planer przyjmuje go od etapu 16g
 * i serwer mu go podaje.
 *
 * Test chodzi po prawdziwym `planAttackPreview` z podstawionymi sklepami —
 * bo naprawiona umowa mieszka dokładnie na styku sklepu kompendium i planera.
 */

const SAMPLE = resolve(import.meta.dirname, '../../../data/public/cpred/compendium/sample.json');
const SKILLS = resolve(import.meta.dirname, '../../../data/public/cpred/skills.json');
const SCENE: SceneView = {
  id: 'scene-1',
  name: 'Strzelnica',
  active: true,
  background: null,
  width: 4000,
  height: 3000,
  gridMode: 'grid',
  grid: {
    sizePx: 100,
    offsetX: 0,
    offsetY: 0,
    color: '#ffffff',
    alpha: 0.2,
    visible: true,
    players: false,
  },
  playerMove: 'explore',
  // Kratka 100 px = 2 m, czyli skala Poligonu.
  metersPerSquare: 2,
  visibility: 'open',
  dark: false,
  darkSightM: 2,
  explore: false,
  partySight: false,
  spawn: null,
  kind: 'map',
  chase: DEFAULT_CHASE_SETTINGS,
};

function token(id: string, x: number): TokenView {
  return {
    id,
    sceneId: SCENE.id,
    name: id,
    imageUrl: null,
    x,
    y: 1000,
    size: 1,
    ownerId: null,
    hidden: false,
    statuses: [],
    vehicleSeat: null,
  };
}

/** Karta z jedną strzelbą — magazynek pełny, żeby nic innego nie odmówiło. */
function shooterSheet(ammoId: string | undefined): CpredCharacterData {
  const base = createDefaultCharacterData();
  return {
    ...base,
    stats: { ...base.stats, ref: 8, dex: 6 },
    skills: { ...base.skills, 'shoulder-arms': 6 },
    weapons: [
      {
        id: 'w-shotgun',
        name: 'Huk 12',
        notes: '',
        compendiumId: 'weapon.huk-12',
        damage: '5k6',
        ammoCurrent: 4,
        ammoMax: 4,
        ammoType: '',
        rof: '1',
        ...(ammoId ? { ammoId } : {}),
      },
    ],
  };
}

function loadShooter(ammoId: string | undefined): void {
  useCharacterStore.setState({
    characters: {
      'char-1': {
        id: 'char-1',
        name: 'Rico',
        ownerId: null,
        portraitUrl: null,
        playReady: true,
        template: false,
        templateId: null,
        data: shooterSheet(ammoId),
        revision: 0,
        updatedAt: new Date().toISOString(),
      },
    },
  });
}

/**
 * Karta z karabinem i strzelbą podwieszaną pod lufą (etap 31): jeden wiersz
 * ekwipunku, dwa sposoby zrobienia komuś krzywdy — i dwa osobne magazynki.
 */
function loadRifleWithUnderbarrel(): void {
  const base = createDefaultCharacterData();
  useCharacterStore.setState({
    characters: {
      'char-1': {
        id: 'char-1',
        name: 'Rico',
        ownerId: null,
        portraitUrl: null,
        playReady: true,
        template: false,
        templateId: null,
        data: {
          ...base,
          stats: { ...base.stats, ref: 8, dex: 6 },
          skills: { ...base.skills, 'shoulder-arms': 6 },
          weapons: [
            {
              id: 'w-rifle',
              name: 'Grzechotnik',
              notes: '',
              compendiumId: 'weapon.grzechotnik',
              damage: '5k6',
              ammoCurrent: 25,
              ammoMax: 25,
              ammoType: '',
              rof: '1',
              attachmentIds: ['attachment.sample-underbarrel'],
              attachmentAmmo: { 'attachment.sample-underbarrel': 2 },
            },
          ],
        },
        revision: 0,
        updatedAt: new Date().toISOString(),
      },
    },
  });
}

beforeAll(() => {
  const sample = JSON.parse(readFileSync(SAMPLE, 'utf8')) as {
    entries: CompendiumEntry[];
    weaponTypes: WeaponTypeDefinition[];
  };
  const entries: Record<string, CompendiumEntry> = {};
  for (const entry of sample.entries) entries[entry.id] = entry;
  const weaponTypeById: Record<string, WeaponTypeDefinition> = {};
  for (const type of sample.weaponTypes) weaponTypeById[type.id] = type;
  useCompendiumStore.setState({ entries, order: Object.keys(entries), weaponTypeById });

  // Rejestr umiejętności — bez niego planer nie wie, czym się strzela, i każdy
  // podgląd kończy się odmową jeszcze przed pytaniem o zasięg.
  const skills = (JSON.parse(readFileSync(SKILLS, 'utf8')) as { skills: CpredSkillDefinition[] })
    .skills;
  useCharacterStore.setState({
    registry: {
      skills,
      skillIds: new Set(skills.map((skill) => skill.id)),
      roles: [],
      roleIds: new Set(),
      creation: null,
      lifepath: null,
      netrunning: null,
    },
  });

  useSceneStore.setState({ scene: SCENE, effectiveScene: SCENE });
  useCoverStore.setState({ covers: [] });
  // Strzelec i cel dziesięć metrów od siebie — poza stożkiem śrutu (6 m),
  // a wewnątrz drugiego przedziału tabeli kul.
  useTokenStore.setState({
    tokens: { shooter: token('shooter', 1000), target: token('target', 1000 + 10 * 50) },
  });
});

const intent = { characterId: 'char-1', attackerTokenId: 'shooter', weaponRowId: 'w-shotgun' };

describe('dymek celowania czyta nabój z komory (błąd #4)', () => {
  it('bez naboju wycenia strzał z tabeli przedziałów', () => {
    loadShooter(undefined);
    const preview = planAttackPreview({ ...intent, mode: 'single' }, 'target');
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.metres).toBe(10);
    expect(preview.attack.dvSource).toBe('range');
    expect(preview.attack.rangeLabel).toBeTruthy();
  });

  it('ze śrutem w komorze odmawia strzału za stożek zamiast wyceniać go z tabeli kul', () => {
    loadShooter('ammo.sample-shot');
    // Stożek sięga 25 m (zasada domowa 28.11) — 30 m to już za nim.
    useTokenStore.setState({
      tokens: { shooter: token('shooter', 1000), target: token('target', 1000 + 30 * 50) },
    });
    const preview = planAttackPreview({ ...intent, mode: 'single' }, 'target');
    // To jest cała treść poprawki: do 22.08 dymek wyceniał tu strzał z tabeli,
    // a odmowa przychodziła dopiero po rzucie.
    expect(preview.ok).toBe(false);
    if (preview.ok) return;
    expect(preview.message).toContain('zasięg');
  });

  it('ze śrutem do 6 m podaje PT 13 naboju', () => {
    loadShooter('ammo.sample-shot');
    useTokenStore.setState({
      tokens: { shooter: token('shooter', 1000), target: token('target', 1000 + 4 * 50) },
    });
    const preview = planAttackPreview({ ...intent, mode: 'single' }, 'target');
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.attack.dvSource).toBe('spread');
    expect(preview.attack.dv).toBe(13);
    expect(preview.attack.coneRangeM).toBe(25);
    expect(preview.attack.rangeLabel?.replace(/\s/g, ' ')).toBe('0–6 m');
  });

  it('ze śrutem dalej niż 6 m podaje PT z tabeli zasięgów broni (zasada domowa 28.11)', () => {
    loadShooter('ammo.sample-shot');
    useTokenStore.setState({
      tokens: { shooter: token('shooter', 1000), target: token('target', 1000 + 10 * 50) },
    });
    const preview = planAttackPreview({ ...intent, mode: 'single' }, 'target');
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.metres).toBe(10);
    expect(preview.attack.dvSource).toBe('spread');
    expect(preview.attack.dv).toBe(preview.attack.coneDvTable?.[1]);
    expect(preview.attack.rangeLabel?.replace(/\s/g, ' ')).toBe('7–12 m');
  });
});

describe('katalog naboi jest czytany ze sklepu kompendium', () => {
  it('nie zna naboju, którego nie ma w kampanii', () => {
    loadShooter('ammo.nie-ma-takiego');
    useTokenStore.setState({
      tokens: { shooter: token('shooter', 1000), target: token('target', 1000 + 4 * 50) },
    });
    const preview = planAttackPreview({ ...intent, mode: 'single' }, 'target');
    // Nieznany nabój nie jest wymówką, żeby przestać celować — strzał wraca do
    // tabeli broni, dokładnie jak na serwerze.
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.attack.dvSource).toBe('range');
  });
});

/**
 * Dymek celowania a broń podwieszana (zaległość z oględzin etapu 31, 01.09).
 *
 * Z uzbrojonym bagnetem chmurka nad celem mówiła nazwę **wiersza karty**
 * („Militech Dragon"), choć baner nad mapą i karta ataku mówiły „Bagnet".
 * Przyczyna nie była w planerze — ten obsługuje `attachmentId` od 31 — tylko
 * w tym, że dymek celownika (`TargetTooltip`, usunięty 23.10) budował intencję **własną kopią** kodu z
 * `loadAttackAtToken` i przy okazji gubił to pole. Test pilnuje więc jednego
 * budowniczego intencji, nie dwóch.
 */
describe('dymek celowania nazywa broń podwieszaną, nie wiersz karty', () => {
  const targeting: AttackTargeting = {
    characterId: 'char-1',
    characterName: 'Rico',
    attackerTokenId: 'shooter',
    weaponRowId: 'w-rifle',
    weaponName: 'Grzechotnik · Strzelba podwieszana (próbka)',
    mode: 'single',
    modifier: 0,
    melee: false,
    attachmentId: 'attachment.sample-underbarrel',
    attachmentName: 'Strzelba podwieszana (próbka)',
  };

  beforeEach(() => {
    loadRifleWithUnderbarrel();
    useTokenStore.setState({
      tokens: { shooter: token('shooter', 1000), target: token('target', 1000 + 10 * 50) },
    });
  });

  it('przenosi `attachmentId` z uzbrojonego celownika do intencji', () => {
    const built = intentFromTargeting(targeting, useTokenStore.getState().tokens);
    expect(built?.attachmentId).toBe('attachment.sample-underbarrel');
  });

  it('wycenia strzał z podwieszanej i podpisuje go jej nazwą', () => {
    const built = intentFromTargeting(targeting, useTokenStore.getState().tokens);
    expect(built).not.toBeNull();
    if (!built) return;
    const preview = planAttackPreview(built, 'target');
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.attack.weaponName).toBe('Strzelba podwieszana (próbka)');
    // Magazynek też jest jej własny — dwa naboje, nie dwadzieścia pięć karabinu.
    expect(preview.attack.ammoBefore).toBe(2);
  });

  it('bez `attachmentId` ta sama karta wycenia strzał z karabinu', () => {
    const { attachmentId: _drop, ...bare } = targeting;
    const built = intentFromTargeting(bare, useTokenStore.getState().tokens);
    expect(built).not.toBeNull();
    if (!built) return;
    const preview = planAttackPreview(built, 'target');
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.attack.weaponName).toBe('Grzechotnik');
  });

  it('nie zwraca intencji, gdy strzelec nie ma tokenu na scenie', () => {
    expect(intentFromTargeting(targeting, {})).toBeNull();
  });
});

/**
 * Kara za ciemność i reszta sytuacji strzelca na kubku (16.12, zaległość z psa
 * 83f: „kubek pokazuje o 1 za dużo”). Cel stoi środkiem w (1550, 1050).
 */
describe('kubek zna sytuację strzelca', () => {
  const DARK: SceneView = { ...SCENE, visibility: 'dynamic', dark: true };
  const everywhere = [
    [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
    ],
  ];
  const maskOf = (sources: LightSource[]) =>
    buildLightMask({
      bounds: { x: 0, y: 0, width: 4000, height: 3000 },
      cellPx: 50,
      sources,
      segments: [],
      polygons: everywhere,
    });
  const lampAt = (x: number, brightPx: number, dimPx: number): LightSource => ({
    origin: { x, y: 1050 },
    brightPx,
    dimPx,
    color: '#ffffff',
    flicker: false,
  });
  const totalOf = () => {
    const preview = planAttackPreview({ ...intent, mode: 'single' }, 'target');
    if (!preview.ok) throw new Error(preview.message);
    return preview;
  };
  const player = { id: 'u', name: 'Gracz', role: 'player' } as const;

  beforeEach(() => {
    loadShooter(undefined);
    useTokenStore.setState({
      tokens: { shooter: token('shooter', 1000), target: token('target', 1000 + 10 * 50) },
    });
    useSceneStore.setState({ scene: DARK, effectiveScene: DARK });
    useWallStore.setState({ walls: [], polygons: everywhere });
    useAuthStore.setState({ user: player as never });
  });
  afterEach(() => {
    useSceneStore.setState({ scene: SCENE, effectiveScene: SCENE });
    useWallStore.setState({ walls: [], polygons: [] });
    useLightStore.setState({ lights: [], mask: null, glows: [] });
    useSmokeStore.setState({ smoke: [] });
    useAuthStore.setState({ user: null });
  });

  it('gracz: półmrok −1, ciemność −4, w świetle nic — z jego maski', () => {
    useLightStore.setState({ mask: maskOf([lampAt(1550, 200, 200)]) });
    const lit = totalOf();
    expect(lit.darkness).toBeUndefined();

    useLightStore.setState({ mask: maskOf([lampAt(1550, 0, 200)]) });
    const dim = totalOf();
    expect(dim.darkness).toEqual({ label: 'Cel w półmroku', value: -1 });
    expect(dim.modifierTotal).toBe(lit.modifierTotal - 1);

    // Widać go tylko noktowizją, a strzelec w niej nie patrzy — dalej ciemność.
    useLightStore.setState({ mask: maskOf([{ ...lampAt(1550, 0, 200), night: true }]) });
    const dark = totalOf();
    expect(dark.darkness).toEqual({ label: 'Cel w ciemności', value: -4 });
    expect(dark.modifierTotal).toBe(lit.modifierTotal - 4);
  });

  it('MG: to samo z lamp i ścian, które trzyma', () => {
    useAuthStore.setState({ user: { ...player, role: ROLE_GM } as never });
    const lamp = {
      id: 1,
      sceneId: SCENE.id,
      x: 1550,
      y: 1250,
      brightM: 0,
      dimM: 6,
      color: '#ffffff',
      flicker: false,
      enabled: true,
    };
    useLightStore.setState({ lights: [lamp], mask: null });
    expect(totalOf().darkness?.value).toBe(-1);
    useLightStore.setState({ lights: [{ ...lamp, enabled: false }] });
    expect(totalOf().darkness?.value).toBe(-4);
  });

  it('jasna scena nie dokłada niczego', () => {
    useSceneStore.setState({ scene: SCENE, effectiveScene: SCENE });
    expect(totalOf().darkness).toBeUndefined();
  });

  it('dym przy strzelcu wchodzi w sumę, ale nie udaje ciemności przy celu', () => {
    useSceneStore.setState({ scene: SCENE, effectiveScene: SCENE });
    const clear = totalOf();
    useSmokeStore.setState({
      smoke: [{ id: 1, sceneId: SCENE.id, name: 'Dym', x: 1050, y: 1050, sideM: 10, penalty: -4 }],
    });
    const smoky = totalOf();
    expect(smoky.modifierTotal).toBe(clear.modifierTotal - 4);
    expect(smoky.darkness).toBeUndefined();
  });
});

/** Wspólny katalog testów: ścieżka pliku próbki musi istnieć. */
it('próbka kompendium leży tam, gdzie test jej szuka', () => {
  expect(() => readFileSync(join(SAMPLE), 'utf8')).not.toThrow();
});
