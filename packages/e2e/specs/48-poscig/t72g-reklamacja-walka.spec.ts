import type { Page } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { sceneListRow } from '../../fixtures/brama.ts';
import { query, queryOne } from '../../fixtures/db.ts';
import { worldToClient, type WorldPoint } from '../../fixtures/canvas.ts';
import { campaignId, characterId } from '../../fixtures/nocna-zmiana.ts';
import { MG_ENGINE, PLAYER_ENGINE } from '../../fixtures/regresja.ts';
import {
  ROLES,
  dataOf,
  gmSocket,
  keepPartyOnScene,
  lastMessageId,
  messagesAfter,
  rollAfter,
  startFromRoleStart,
} from '../../fixtures/role.ts';
import { centreCamera, clickOnMap, tokenCentre } from '../../fixtures/scene.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices, createInvitation } from '../../fixtures/table.ts';
import { armFirstWeapon, damageToCup, queueOf, rollAndWait } from '../../fixtures/walka.ts';
import { scriptDice } from '../../instance/instance.ts';

/**
 * Etap 72g — druga strona „Reklamacji”: **walka o furgon**, której stały
 * przebieg `t72g-reklamacja` (Wyścig, kolczatka, plan, autopilot) nie dotyka.
 * Dwoje graczy w kombi z dziupli, jak w rozegraniu 21.11:
 *
 * - **Koleina** (Nomada, gracz Damian — **Firefox**) za kierownicą,
 * - **Brzytwa** (Solo, ciężki pistolet, gracz Ada — Chromium, osobny kontekst)
 *   w fotelu pasażera,
 * - MG (Chromium) prowadzi furgon Militechu i rzuca Wyścig za Koleinę.
 *
 * Kroki („Haczyk” i „Morale” z notatek wzorca):
 *
 * 1. przed walką gracz widzi furgon z obsadą, ale nie radiowóz w rezerwie, jego
 *    załogę, plan rund, zamiary aut ani pinezek MG;
 * 2. runda 1: MG rzuca Wyścig za Koleinę z panelu decyzji („Rzuć za: …”);
 * 3. Brzytwa celuje w Wektora — szyba kuloodporna pyta „Cel za szybą”,
 *    „Ostrzelaj szybę” rozbija tylną szybę (15 → 0), a pierwszy atak budzi furgon
 *    z „Jedź spokojnie” na „Uciekaj” (gracz zamiaru nie widzi);
 * 4. Koleina odpala Nitro z belki i „Jedź” dobija do furgonu: pytanie
 *    „Zderzenie” → „Taranuj”; Pług z Nitro bije 6k6 + 2k6 w furgon, kombi nie
 *    bierze nic, a jadący w furgonie — także skuta Piotrówna — dostają Ranę
 *    krytyczną (zakończenie „sukces z kosztem”);
 * 5. runda 2: Brzytwa strzela w Wektora przez rozbitą szybę bez pytania;
 *    Wektor pada (MG zbija PW na karcie) — furgon traci kierowcę, a na początku
 *    każdej rundy jego prędkość spada o połowę, aż stanie (wygrana sceny).
 *
 * Liczby (obrażenia, OB, prędkości) sprawdzają testy `shared` i serwera; tu —
 * że te drogi gra się na stole klikami graczy w dwóch silnikach.
 */

const NOMAD = ROLES.nomad;
const SOLO = ROLES.solo;
const SCENE = 'Reklamacja';
const CELL = 100;
/** Rana z tarana (s. 192) — wpis kompendium, który dostaje każdy jadący w uderzonym aucie. */
const RAM_INJURY = 'Odgięciowy uraz kręgosłupa szyjnego';

interface Placed {
  id: string;
  name: string;
  x: number;
  y: number;
  lane: number;
  speed: number;
  status: string;
  moved: boolean;
  control: string;
  hp: number;
  hpMax: number;
  armorSp: number;
  nitroLeft: number;
  nitroArmed: boolean;
  raceBonus: number;
  windows: Record<'front' | 'rear' | 'left' | 'right', { hp: number; max: number }> | null;
  intent?: { intent: string; targetId: string | null };
}
interface CombatView {
  round: number;
  activeCombatantId: string | null;
  combatants: { id: string; tokenId: string | null }[];
}
interface TokenRow {
  id: string;
  name: string;
  x: number;
  y: number;
  size: number;
  characterId: string | null;
  statuses: string;
}

const tokenRow = (name: string): TokenRow => {
  const row = queryOne<TokenRow>(
    `SELECT t.id, t.name, t.x, t.y, t.size, t.characterId, t.statuses
       FROM Token t JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?`,
    SCENE,
    name,
  );
  if (!row) throw new Error(`E2E: no token "${name}" on ${SCENE}`);
  return row;
};
const sheetOf = <T = Record<string, unknown>>(id: string): T =>
  JSON.parse(queryOne<{ data: string }>('SELECT data FROM Character WHERE id = ?', id)!.data) as T;
const injuriesOf = (id: string): string[] =>
  (sheetOf<{ criticalInjuries?: { name?: string }[] }>(id).criticalInjuries ?? []).map(
    (row) => row.name ?? '',
  );
const intentKind = (row: Placed | undefined) => row?.intent?.intent ?? null;

/**
 * Kamera gracza tak, żeby oba punkty sceny stały na mapie z zapasem: środek między
 * nimi na środek widoku, potem kółkiem dalej, aż się zmieszczą.
 */
async function frameBoth(page: Page, a: WorldPoint, b: WorldPoint): Promise<void> {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const box = (await page.locator('.map-area').boundingBox())!;
  const inside = async (point: WorldPoint) => {
    const at = await worldToClient(page, point);
    return (
      at.x > box.x + 80 &&
      at.x < box.x + box.width - 80 &&
      at.y > box.y + 120 &&
      at.y < box.y + box.height - 80
    );
  };
  for (let step = 0; step < 12; step += 1) {
    await centreCamera(page, mid);
    if ((await inside(a)) && (await inside(b))) return;
    const at = await worldToClient(page, mid);
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(250);
  }
  throw new Error('E2E: player camera does not frame both points');
}

test.describe
  .serial('@szybkie T72g „Reklamacja” — walka o furgon: szyba, taran z Nitro, kierowca pada', () => {
  let mg: Actor;
  let damian: Actor;
  let ada: Actor;
  let gm: Socket;
  let sceneId = '';
  let kombi: Placed;
  let van: Placed;
  let police: Placed;
  let koleina = '';
  let brzytwa = '';
  let wektor = '';
  let kamien = '';
  let combatants: Record<string, string> = {};

  const chase = async (actor: Actor) =>
    actor.store<{ vehicles: Placed[]; obstacles: unknown[]; plan: unknown[] }>('chase');
  const vehicle = async (actor: Actor, id: string) =>
    (await chase(actor)).vehicles.find((row) => row.id === id);
  const combatOf = async (actor: Actor) =>
    (await actor.store<{ combat: CombatView | null }>('combat')).combat;
  const decision = () => mg.page.getByTestId('gm-decision');
  /** „Następna tura” MG gniazdem; potem stół MG dogania serwer. */
  const next = async () => {
    const view = dataOf<CombatView>(await emitAck(gm, 'combat:next', undefined), 'combat:next');
    await expect
      .poll(async () => (await combatOf(mg))?.activeCombatantId ?? null)
      .toBe(view.activeCombatantId);
    return view;
  };
  /** Tura figury u wszystkich trojga przy stole. */
  const turnOf = async (tokenId: string) => {
    for (const actor of [mg, damian, ada]) {
      await expect
        .poll(async () => (await combatOf(actor))?.activeCombatantId ?? null, {
          message: `tura u ${actor.name}`,
        })
        .toBe(combatants[tokenId]);
    }
  };
  /** Brzytwa (Ada) zaznacza siebie w fotelu, bierze pistolet i klika w Wektora. */
  const adaAimsAtWektor = async () => {
    const page = ada.page;
    await closeNotices(page);
    // Gracz nie oddali kamery na całą scenę (`fitCamera`) — kadr z nią i celem wystarczy.
    const self = tokenCentre(tokenRow(SOLO.card), CELL);
    const target = tokenCentre(tokenRow('Wektor'), CELL);
    await frameBoth(page, self, target);
    await clickOnMap(page, self);
    await page.waitForTimeout(300);
    const panel = page.getByRole('complementary', { name: 'Panel aktywnej postaci' });
    if (!(await panel.getByText(/^W ręku:/).isVisible())) await armFirstWeapon(page);
    await clickOnMap(page, target);
    await page.waitForTimeout(300);
  };

  test.beforeAll(async ({ cast }) => {
    await startFromRoleStart();
    test.setTimeout(5 * 60_000);
    cast.viewport = { width: 1600, height: 1000 };
    mg = await cast.mg(MG_ENGINE);
    damian = await cast.gracz(
      NOMAD.player,
      PLAYER_ENGINE,
      await createInvitation(mg, campaignId(), NOMAD.player),
    );
    ada = await cast.gracz(
      SOLO.player,
      'chromium',
      await createInvitation(mg, campaignId(), SOLO.player),
    );
    gm = await gmSocket();

    const created = dataOf<{ sceneId: string; missing: string[] }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'reklamacja' }),
      'scene:from-template',
    );
    expect(created.missing).toEqual([]);
    sceneId = created.sceneId;
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    dataOf(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');
    await closeNotices(mg.page);
    await mg.page.getByRole('button', { name: 'Sceny', exact: true }).click();
    await sceneListRow(mg.page, SCENE).getByRole('button', { name: 'Pokaż' }).click();

    await expect
      .poll(async () => (await chase(mg)).vehicles.length, { message: 'auta wzorca u MG' })
      .toBe(3);
    const cars = (await chase(mg)).vehicles;
    const byName = (name: string) => {
      const found = cars.find((row) => row.name === name);
      if (!found) throw new Error(`E2E: no car "${name}" on ${SCENE}`);
      return found;
    };
    kombi = byName('Kombi z dziupli');
    van = byName('Furgon Militechu');
    police = byName('Radiowóz NCPD');

    // Krok 4 notatki „Zanim ruszycie”: drużyna w kombi — Koleina za kierownicą,
    // Brzytwa w fotelu pasażera (sadza MG; klik gracza w fotel sprawdza T65).
    // Obie przyszły z drużyną na start sceny (29.11); reszty Ról tu nie ma.
    [koleina, brzytwa] = await keepPartyOnScene(gm, sceneId, [NOMAD.card, SOLO.card]);
    for (const [id, seat] of [
      [koleina, 0],
      [brzytwa, 1],
    ] as const) {
      dataOf(
        await emitAck(gm, 'vehicle:seat', { tokenId: id, sceneVehicleId: kombi.id, seat }),
        'vehicle:seat',
      );
    }
    wektor = tokenRow('Wektor').id;
    kamien = tokenRow('Kamień').id;
    for (const actor of [damian, ada]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('przed walką: gracz widzi furgon z obsadą, ale nie rezerwę, plan, zamiary ani pinezki MG (Firefox)', async () => {
    // Tajemnice MG jako kanarki podsłuchu: pinezki (📌 ❓ ⚠️ 💬 💰), tekst planu
    // rund, radiowóz w rezerwie i jego załoga — nic z tego nie trafia do gracza.
    const noteIds = query<{ id: string }>('SELECT id FROM MapNote WHERE sceneId = ?', sceneId).map(
      (row) => row.id,
    );
    expect(noteIds).toHaveLength(5);
    const secrets = [
      ...noteIds,
      police.id,
      tokenRow('Gil').id,
      tokenRow('Szpak').id,
      'REKLAMACJA',
      'Syreny',
    ];
    for (const player of [damian, ada]) {
      expect(await player.sniffer.found(secrets), `kanarki u ${player.name}`).toEqual([]);
      await expect
        .poll(async () => (await chase(player)).vehicles.map((row) => row.name).sort(), {
          message: `auta u ${player.name}`,
        })
        .toEqual(['Furgon Militechu', 'Kombi z dziupli']);
      const view = await chase(player);
      expect(view.plan).toEqual([]);
      for (const row of view.vehicles) expect(row.intent ?? undefined).toBeUndefined();
      const names = Object.values(
        (await player.store<{ tokens: Record<string, { name: string }> }>('token')).tokens,
      ).map((row) => row.name);
      expect(names).toEqual(expect.arrayContaining(['Wektor', 'Kamień', NOMAD.card, SOLO.card]));
      // Załoga radiowozu w rezerwie nie istnieje dla gracza.
      expect(names).not.toContain('Gil');
      expect(names).not.toContain('Szpak');
    }
    expect(intentKind(await vehicle(mg, van.id))).toBe('cruise');
    expect(await vehicle(mg, police.id)).toMatchObject({ status: 'behind' });
    // Szyby furgonu są jawne jak PUK — każdy widzi, ile zostało.
    expect((await vehicle(damian, van.id))?.windows?.rear).toEqual({ hp: 15, max: 15 });
    await damian.page.screenshot({ path: test.info().outputPath('walka-start-gracz.png') });
  });

  test('runda 1: MG rzuca Wyścig za Koleinę z panelu decyzji (Chromium)', async () => {
    const combat = dataOf<CombatView>(
      await emitAck(gm, 'combat:start', {
        sceneId,
        tokenIds: [brzytwa, koleina, wektor, kamien],
      }),
      'combat:start',
    );
    combatants = Object.fromEntries(combat.combatants.map((row) => [row.tokenId, row.id]));
    const order: Record<string, number> = {
      [brzytwa]: 20,
      [koleina]: 18,
      [wektor]: 12,
      [kamien]: 10,
    };
    for (const row of combat.combatants) {
      dataOf(
        await emitAck(gm, 'combat:set-initiative', {
          combatantId: row.id,
          initiative: order[row.tokenId ?? ''] ?? 5,
        }),
        'combat:set-initiative',
      );
    }
    // Wektor od serwera: 13 + 4 = 17.
    scriptDice([4]);
    const view = await next();
    expect(view).toMatchObject({ round: 1, activeCombatantId: null });
    await closeNotices(mg.page);
    await expect(decision()).toContainText('Wyścig');
    // Koleina: 17 + 6 = 23 — zryw ⌊(23 − 17) / 2⌋ = 3. Rzut MG nie zakłada nowej
    // karty, tylko wpisuje wynik w wiersz kombi na karcie Wyścigu.
    scriptDice([6]);
    await decision()
      .getByRole('button', { name: `Rzuć za: ${NOMAD.card}` })
      .click();
    await expect.poll(async () => (await vehicle(damian, kombi.id))?.raceBonus).toBe(3);
    const card = queryOne<{ payload: string }>(
      "SELECT payload FROM ChatMessage WHERE kind = 'chaserace' ORDER BY id DESC LIMIT 1",
    )!;
    const rows = (
      JSON.parse(card.payload) as { rows: { vehicleId: string; total?: number; by?: string }[] }
    ).rows;
    expect(rows.find((row) => row.vehicleId === kombi.id)).toMatchObject({ total: 23, by: 'gm' });
    // Gracz widzi tę samą kartę: Wyścig rozstrzygnięty, zryw kombi.
    await damian.page.getByRole('button', { name: /^Czat/ }).first().click();
    const raceCard = damian.page.getByTestId('chase-race').last();
    await expect(raceCard).toHaveAttribute('data-status', 'done');
    await expect(raceCard).toContainText('23 · zryw +3 kr.');
    // Runda rusza od Brzytwy (20).
    await turnOf(brzytwa);
  });

  test('Brzytwa w Wektora: „Cel za szybą” → „Ostrzelaj szybę”, tylna szyba 15 → 0, furgon ucieka (Chromium)', async () => {
    const page = ada.page;
    const ammo = () =>
      sheetOf<{ weapons: { id: string; ammoCurrent: number }[] }>(
        characterId(SOLO.card),
      ).weapons.find((row) => row.id === 'r71-pistolet')!.ammoCurrent;
    const ammoBefore = ammo();
    const before = lastMessageId();
    // Od 16.12 pytanie pada przy wyborze celu, zanim gracz chwyci kubek — nic nie
    // rzucono, nic nie wydano, a kubek nie ma jeszcze ataku.
    await adaAimsAtWektor();
    await expect(page.locator('.dice-cup')).not.toHaveAttribute('title', /Potrząśnij i strzel/);
    await expect(page.getByText(/Wektor siedzi za szybą kuloodporną: .*tylna szyba/)).toBeVisible();
    expect(messagesAfter(before).filter((row) => row.kind === 'roll')).toEqual([]);
    expect(ammo()).toBe(ammoBefore);
    await page.screenshot({ path: test.info().outputPath('walka-cel-za-szyba.png') });
    // Pytanie bez odpowiedzi nie przechodzi na cudzą turę (uwaga z rozegrania 21.11).
    await next();
    await turnOf(koleina);
    await expect(page.getByText(/siedzi za szybą kuloodporną/)).toHaveCount(0);
    dataOf(await emitAck(gm, 'combat:previous', undefined), 'combat:previous');
    await turnOf(brzytwa);
    // Powrót tury przesuwa kamerę gracza na jego figurę — raz na kilka przebiegów już
    // po skadrowaniu, więc celowanie powtarza się, aż kamera stanie.
    await expect(adaAimsAtWektor).toPass({ timeout: 30_000 });
    await expect(page.getByText(/Wektor siedzi za szybą kuloodporną: .*tylna szyba/)).toBeVisible();
    await page.getByRole('button', { name: 'Ostrzelaj szybę' }).last().click();
    await expect(page.locator('.dice-cup')).toHaveAttribute('title', /tylna szyba/);
    const title = 'Furgon Militechu — tylna szyba';
    let since = lastMessageId();
    // Kość ataku 9 (bez 10, która eksploduje): 7 + 6 + 9 = 22 — trafia na każdym dystansie do 25 m.
    scriptDice([9]);
    const attackId = await rollAndWait(ada, since, title);
    const attack = JSON.parse(
      queryOne<{ payload: string }>('SELECT payload FROM ChatMessage WHERE id = ?', attackId)!
        .payload,
    ) as { attack?: { hit?: boolean } };
    expect(attack.attack?.hit).toBe(true);
    // Pierwszy atak budzi furgon: „Jedź spokojnie” → „Uciekaj” (tylko u MG).
    await expect.poll(async () => intentKind(await vehicle(mg, van.id))).toBe('flee');
    expect((await vehicle(ada, van.id))?.intent ?? undefined).toBeUndefined();

    // Obrażenia 5 + 5 + 5 = 15 — dokładnie PW szyby (bez dwóch szóstek: szyba nie ma ran).
    scriptDice([5, 5, 5]);
    since = lastMessageId();
    await damageToCup(page, title);
    await rollAndWait(ada, since, 'obrażenia');
    for (const actor of [mg, damian, ada]) {
      await expect
        .poll(async () => (await vehicle(actor, van.id))?.windows?.rear.hp, {
          message: `tylna szyba u ${actor.name}`,
        })
        .toBe(0);
    }
    // Reszta szyb i kadłub — bez zmian.
    expect((await vehicle(mg, van.id))?.windows?.front.hp).toBe(15);
    expect((await vehicle(mg, van.id))?.hp).toBe(van.hp);
    await page.screenshot({ path: test.info().outputPath('walka-szyba-rozbita.png') });
  });

  test('Koleina: Nitro z belki, „Jedź” dobija do furgonu → „Taranuj” Pługiem (Firefox)', async () => {
    await next();
    await turnOf(koleina);
    const page = damian.page;
    await closeNotices(page);
    const group = page.getByTestId('hud-vehicle');
    await expect(group).toBeVisible();
    const nitro = group.getByRole('button', { name: /^Nitro/ });
    await nitro.click();
    await expect.poll(async () => (await vehicle(damian, kombi.id))?.nitroArmed).toBe(true);
    await expect(group.locator('.hud-vehicle-after')).toContainText('z Nitro');

    // „Po ruchu” +13 m (zryw 3 + Nitro) przy 6,5 m przerwy — „Jedź” staje na zderzaku
    // furgonu i pyta, zanim cokolwiek pójdzie z budżetu.
    await group.getByRole('button', { name: /^Jedź/ }).click();
    const row = group.locator('[data-decision="contact"]');
    await expect(row).toBeVisible();
    await expect(row).toContainText('Na drodze: Furgon Militechu');
    await expect(row.getByRole('button', { name: /^Taranuj/ })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('walka-zderzenie.png') });

    const kombiHp = (await vehicle(damian, kombi.id))!.hp;
    const piotrowna = tokenRow('Piotrówna').characterId!;
    const crew = [tokenRow('Wektor').characterId!, tokenRow('Kamień').characterId!, piotrowna];
    const injuredBefore = crew.map((id) => injuriesOf(id).length);
    const since = lastMessageId();
    // Pług + Nitro: 6k6 + 2k6 po 4 = 32 (bez szóstek — bez rany krytycznej z kości).
    scriptDice([4, 4, 4, 4, 4, 4, 4, 4]);
    await row.getByRole('button', { name: /^Taranuj/ }).click();
    const ram = await rollAfter(since, 'Taranowanie: Kombi z dziupli → Furgon Militechu', 'roll');
    expect(ram.total).toBe(32);
    // Kadłub furgonu: 32 − OB, kombi z Pługiem bez szwanku.
    const expected = Math.max(0, van.hp - Math.max(0, 32 - van.armorSp));
    for (const actor of [mg, damian, ada]) {
      await expect
        .poll(async () => (await vehicle(actor, van.id))?.hp, { message: `PUK u ${actor.name}` })
        .toBe(expected);
    }
    expect((await vehicle(mg, kombi.id))?.hp).toBe(kombiHp);
    expect(
      messagesAfter(since).some((m) => m.text.includes('Furgon Militechu → Kombi z dziupli')),
    ).toBe(false);
    // Każdy w furgonie — także skuta Piotrówna — dostaje ranę z tarana.
    await expect
      .poll(() => crew.map((id) => injuriesOf(id).length))
      .toEqual(injuredBefore.map((count) => count + 1));
    expect(injuriesOf(piotrowna)).toContain(RAM_INJURY);
    expect((await vehicle(damian, kombi.id))?.nitroLeft).toBe(0);
    await page.screenshot({ path: test.info().outputPath('walka-taran.png') });
  });

  test('runda 2: strzał przez rozbitą szybę bez pytania; Wektor pada, furgon zwalnia o połowę co rundę (Firefox)', async () => {
    // Reszta rundy 1: Wektor (autopilot „Uciekaj” na koniec tury) i Kamień — bez akcji.
    await next(); // Wektor
    await next(); // Kamień
    // Runda 2: Wyścig — Wektor od serwera (5), Koleinę MG pomija drugą „Następną turą”.
    scriptDice([5]);
    let view = await next();
    expect(view.round).toBe(2);
    view = await next();
    await closeNotices(mg.page);
    expect(view.activeCombatantId).toBe(combatants[brzytwa]);
    await turnOf(brzytwa);

    await adaAimsAtWektor();
    // Tylna szyba ma 0 PW — kubek ładuje strzał w Wektora od razu, bez karty wyboru.
    await expect(ada.page.getByText(/siedzi za szybą kuloodporną/)).toHaveCount(0);
    await expect(ada.page.locator('.dice-cup')).toHaveAttribute('title', /Wektor/);
    const wektorCard = tokenRow('Wektor').characterId!;
    const wektorHp = () => sheetOf<{ hpCurrent: number }>(wektorCard).hpCurrent;
    const hpBefore = wektorHp();
    let since = lastMessageId();
    // 7 + 6 + 9 = 22 > PT 15; Wektor (REF 7) nie unika pocisku.
    scriptDice([9]);
    const title = 'Ciężki pistolet → Wektor';
    await rollAndWait(ada, since, title);
    // Obrażenia 5 + 5 + 5 = 15 − OB kurtki 11 = 4 — kula doszła przez rozbitą szybę.
    scriptDice([5, 5, 5]);
    since = lastMessageId();
    await damageToCup(ada.page, title);
    await rollAndWait(ada, since, 'obrażenia');
    await expect.poll(wektorHp).toBe(hpBefore - 4);

    // Wektor pada (MG zbija PW na karcie, jak po kolejnych trafieniach) — kierowca
    // Śmiertelnie Ranny nie prowadzi, furgon jedzie bez kontroli u całego stołu.
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: wektorCard,
        patch: { data: { hpCurrent: 0 } },
      }),
      'character:update Wektor 0 PW',
    );
    await expect
      .poll(() => JSON.parse(tokenRow('Wektor').statuses) as string[])
      .toContain('mortally-wounded');
    for (const actor of [mg, damian, ada]) {
      await expect
        .poll(async () => (await vehicle(actor, van.id))?.control, { message: actor.name })
        .toBe('none');
    }

    // Rzut Śmierci w jego turze rzuca serwer (NPC bez gracza): 9 ≥ BC 6 — Martwy,
    // znika z kolejki. Kamień się nie przesiada (notatka „Morale”: decyzja MG).
    scriptDice([9]);
    // Na początku każdej rundy furgon bez kierowcy traci połowę prędkości
    // (`cpredCoastSpeed`), a poniżej 4 punktów Ruchu staje.
    let speed = (await vehicle(mg, van.id))!.speed;
    expect(speed).toBeGreaterThan(0);
    const seen: number[] = [speed];
    const expected: number[] = [speed];
    for (let left = speed; left > 0;) {
      left = Math.floor(left / 2) < 4 ? 0 : Math.floor(left / 2);
      expected.push(left);
    }
    for (let rounds = 0; rounds < 6 && speed > 0; rounds += 1) {
      const round = (await combatOf(mg))!.round;
      while ((await combatOf(mg))!.round === round) await next();
      // Wyścig nowej rundy czeka na kubek Koleiny — MG go pomija.
      if ((await combatOf(mg))!.activeCombatantId === null) await next();
      await closeNotices(mg.page);
      speed = (await vehicle(mg, van.id))!.speed;
      seen.push(speed);
    }
    test.info().annotations.push({ type: 'prędkość furgonu', description: seen.join(' → ') });
    expect(seen).toEqual(expected);
    expect(JSON.parse(tokenRow('Wektor').statuses) as string[]).toContain('dead');
    // Martwy zostaje w danych walki, ale pas kolejki go już nie rysuje — u nikogo.
    for (const actor of [mg, damian, ada]) {
      await expect
        .poll(() => queueOf(actor), { message: `kolejka u ${actor.name}` })
        .toEqual([SOLO.card, NOMAD.card, 'Kamień']);
    }
    // Furgon stoi — wygrana sceny; Piotrówna żyje (Rana z tarana to „sukces z kosztem”).
    await expect.poll(async () => (await vehicle(damian, van.id))?.speed).toBe(0);
    expect(JSON.parse(tokenRow('Piotrówna').statuses) as string[]).not.toContain('dead');
    await damian.page.screenshot({ path: test.info().outputPath('walka-furgon-stoi.png') });
    for (const actor of [mg, damian, ada]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
