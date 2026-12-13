import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { worldToClient } from '../../fixtures/canvas.ts';
import {
  CHROME_EXTRAS,
  CHROME_SCENE,
  DOCTOR,
  G,
  LABOUR,
  PRICE_SCALE,
  bringToDoctor,
  cardOf,
  centreOfFigure,
  chromeEntry,
  clinicItem,
  clinicTab,
  closeClinic,
  edLabel,
  gearCount,
  lastChatId,
  openClinic,
  rollCardAfter,
  rowsOf,
  shelfInstall,
  startFromChromeStart,
  tokenOn,
} from '../../fixtures/chrom.ts';
import { compendiumEntry } from '../../fixtures/kompendium.ts';
import { characterId } from '../../fixtures/nocna-zmiana.ts';
import { seat } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { clickOnMap } from '../../fixtures/scene.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { pendingDice, scriptDice } from '../../instance/instance.ts';

/**
 * Etap 79c1, konfiguracja **K18 — łup i wymiana chromu** (`etap-79-chrom-weryfikacja.md`,
 * wiersze PRZ-12, PRZ-13, PRZ-14 macierzy `chrom-macierz.md`). Stan dzisiejszy.
 *
 * Kuba („Chrom REK-B”) i Lena („Chrom REK-C”) grają w Firefoksie, MG w Chromium.
 * Wyjęty u Doktor Wróbel chrom to zwykły wiersz Wyposażenia (znaleziony wszczep
 * z 48c): da się go sprzedać handlarzowi „Szrot”, przekazać drugiej postaci,
 * zabrać z ciała i wszczepić z powrotem za samą robociznę. Wszczepiony chrom
 * z ciała łup nie bierze — od 79h2 (G14) wycina go Medyk: Kuba zamawia u Wróbel
 * „Z ciała” Cyberrękę Rębajły (Test o PT montażu, robocizna szpitala).
 */

const KUBA = { player: 'Kuba', card: 'Chrom REK-B' } as const;
const LENA = { player: 'Lena', card: 'Chrom REK-C' } as const;
const SZROT = CHROME_EXTRAS.merchant.card;
const REBAJLO = CHROME_EXTRAS.npc.card;
const ARM = chromeEntry('cyberreka');
const EYE = chromeEntry('cyberoko');
/** Test montażu Wróbel: TECH 8 + Chirurgia 8 (przydział 4 w Medycynie) + 9 = 25 — przechodzi i szpital (PT 17). */
const PASS = 9;

test.describe.serial('t79 K18 łup i wymiana chromu', () => {
  test.describe.configure({ timeout: 4 * 60_000 });
  let gm: Socket;
  let mg: Actor;
  let kuba: Actor;
  let lena: Actor;

  const exchange = (actor: Actor): Locator => actor.page.locator('section[aria-label="Wymiana"]');
  const tileIn = (scope: Locator, name: string): Locator =>
    scope.locator(`.item-tile[data-item-name=${JSON.stringify(name)}]`);

  async function place(name: string, x: number, y: number): Promise<void> {
    dataOf(
      await emitAck(gm, 'token:move', { tokenId: tokenOn(name).id, x, y, final: true }),
      `token:move ${name}`,
    );
    await expect
      .poll(() => Math.abs(tokenOn(name).x - x) <= G / 2 && Math.abs(tokenOn(name).y - y) <= G / 2)
      .toBe(true);
  }

  async function menuOn(actor: Actor, name: string, item: string): Promise<void> {
    await actor.page.keyboard.press('Escape');
    await clickOnMap(actor.page, centreOfFigure(name), 'right');
    await actor.page.locator('.context-menu').getByRole('button', { name: item }).click();
  }

  async function closeExchange(actor: Actor): Promise<void> {
    const close = exchange(actor).getByRole('button', { name: 'Zamknij okno wymiany' });
    if (await close.isVisible().catch(() => false)) await close.click();
  }

  test.beforeAll(async ({ cast }) => {
    await startFromChromeStart();
    gm = await gmSocket();
    await bringToDoctor(gm, KUBA.card);
    // Kuba przy Doktor, Szrot po jego prawej, Lena pod nim, ciało Rębajły obok Leny.
    const kubaAt = tokenOn(KUBA.card);
    await place(SZROT, kubaAt.x + G, kubaAt.y);
    await place(LENA.card, kubaAt.x, kubaAt.y + G);
    await place(REBAJLO, kubaAt.x + G, kubaAt.y + G);

    // Rębajło: Cyberręka wszczepiona ręką MG, Cyberoko w plecaku, zero PW — ciało.
    scriptDice([1, 1]);
    dataOf(
      await emitAck(gm, 'character:cyberware', {
        characterId: characterId(REBAJLO),
        action: 'install',
        entryId: ARM.id,
        payment: 'none',
        bodySlot: 'armRight',
      }),
      'character:cyberware Rębajło',
    );
    expect(pendingDice()).toBe('');
    dataOf(
      await emitAck(gm, 'character:update', {
        characterId: characterId(REBAJLO),
        patch: {
          data: {
            hpCurrent: 0,
            gear: [{ id: 'k18-oko', name: EYE.name, notes: '', qty: 1, compendiumId: EYE.id }],
          },
        },
      }),
      'character:update Rębajło',
    );

    const seated = await seat(cast, [KUBA.player, LENA.player], CHROME_SCENE);
    mg = seated.mg;
    [kuba, lena] = seated.players as [Actor, Actor];
    for (const actor of [mg, kuba, lena]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('K18 PRZ-12 Kuba: Cyberręka z półki, potem „Wyjmij u Medyka…” — wraca do Wyposażenia za robociznę szpitala', async () => {
    await shelfInstall(kuba, KUBA.card, 'cyberreka', [PASS, 1, 1], 'Prawa cyberręka');
    const before = { kuba: cardOf(KUBA.card), doctor: cardOf(DOCTOR) };
    const sheet = await openSheet(kuba, KUBA.card);
    await sheet.getByRole('button', { name: 'Cyborgizacje', exact: true }).click();
    // Karta dochodzi po animacji UC (pułapka 77d) — okno ręki czeka na wiersz.
    const arm = sheet
      .locator('[data-cw-window="armRight"]')
      .getByRole('button', { name: /^Cyberręka — Prawa cyberręka/ });
    await expect(arm).toBeVisible({ timeout: 20_000 });
    await arm.click();
    const details = sheet.getByRole('region', { name: 'Szczegóły: Cyberręka' });
    await details.getByRole('button', { name: 'Wyjmij u Medyka…' }).click();
    const window = kuba.page.getByRole('region', { name: `Cyborgizacje: ${DOCTOR}` });
    await expect(clinicTab(window, 'Wyjęcie')).toHaveAttribute('aria-selected', 'true');
    await window.getByRole('button', { name: `Wyjmij — ${edLabel(LABOUR.hospital)}` }).click();
    await expect.poll(() => rowsOf(cardOf(KUBA.card), 'cyberreka').length).toBe(0);
    const after = cardOf(KUBA.card);
    expect(gearCount(after, ARM.id)).toBe(1);
    expect(after.eddies).toBe(before.kuba.eddies - LABOUR.hospital);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor.eddies + LABOUR.hospital);
    // Wyjęcie podnosi sufit, ale UC nie oddaje (s. 230).
    expect(after.humanityCurrent).toBe(before.kuba.humanityCurrent);
    await closeClinic(kuba.page);
    await closeSheet(kuba.page);
  });

  test('K18 sprzedaż: Szrot skupuje wyjętą Cyberrękę za 50% ceny katalogowej', async () => {
    await menuOn(kuba, SZROT, '🤝 Wymiana…');
    const window = exchange(kuba);
    await expect(window).toHaveAttribute('data-exchange-mode', 'merchant');
    await tileIn(window.locator('.trade-inventory'), ARM.name).dblclick();
    const total = await window.getByTestId('exchange-total').innerText();
    test.info().annotations.push({ type: 'sprzedaż', description: total });
    const sold = Number(/dostajesz ([\d\s]+) ed/.exec(total)![1]!.replace(/\s/g, ''));
    // Katalog × cennik domowy × odkup Szrota 50%.
    expect(sold).toBe(Math.floor((ARM.cost * PRICE_SCALE * 50) / 100));
    const before = { kuba: cardOf(KUBA.card).eddies, szrot: cardOf(SZROT).eddies };
    await window.getByRole('button', { name: 'Zapłać' }).click();
    await expect.poll(() => cardOf(KUBA.card).eddies).toBe(before.kuba + sold);
    expect(cardOf(SZROT).eddies).toBe(before.szrot - sold);
    expect(gearCount(cardOf(KUBA.card), ARM.id)).toBe(0);
    expect(gearCount(cardOf(SZROT), ARM.id)).toBe(1);
    // Stan dzisiejszy (pytanie D5 bramki): odkupiony chrom staje na półce Szrota jak
    // każdy towar — handlarz bez Medyka sprzedaje go dalej do Wyposażenia.
    await expect(
      tileIn(window.locator('.trade-zone', { hasText: 'Towar' }), ARM.name),
    ).toBeVisible();
    await closeExchange(kuba);
  });

  test('K18 przekazanie: Kuba kupuje Cyberoko w Kompendium i oddaje Lenie, Lena przyjmuje', async () => {
    const card = await compendiumEntry(kuba, EYE.name);
    await card
      .getByRole('button', { name: `Kup do Wyposażenia — ${edLabel(EYE.cost * PRICE_SCALE)}` })
      .click();
    await expect.poll(() => gearCount(cardOf(KUBA.card), EYE.id)).toBe(1);

    await menuOn(kuba, LENA.card, '🤝 Wymiana…');
    const window = exchange(kuba);
    await expect(window).toContainText(`Czekasz, aż ${LENA.card} przyjmie zaproszenie`);
    await tileIn(window.locator('.trade-inventory'), EYE.name).dblclick();
    await window.getByRole('button', { name: 'Wyślij bez czekania' }).click();
    const proposal = lena.page
      .locator('[data-testid="inventory-move"]', { hasText: EYE.name })
      .last();
    await expect(proposal).toContainText('Przekazanie');
    await proposal.getByRole('button', { name: 'Przyjmij', exact: true }).click();
    await expect.poll(() => gearCount(cardOf(LENA.card), EYE.id)).toBe(1);
    expect(gearCount(cardOf(KUBA.card), EYE.id)).toBe(0);
    await closeExchange(kuba);
  });

  test('K18 PRZ-13 łup z ciała Rębajły: Cyberoko z plecaka tak, wszczepiona Cyberręka tylko do wycięcia', async () => {
    await lena.page.keyboard.press('Escape');
    const { x, y } = await worldToClient(lena.page, centreOfFigure(REBAJLO));
    await lena.page.mouse.move(x - 4, y - 4);
    await lena.page.mouse.move(x, y, { steps: 4 });
    await lena.page.mouse.dblclick(x, y);
    const window = exchange(lena);
    await expect(window).toHaveAttribute('data-exchange-mode', 'loot');
    await expect(window).toContainText(EYE.name);
    // PRZ-13: chrom w ciele nie jest rzeczą łupu — wycina go Medyk (następny
    // krok) albo, od etapu 80, ktoś w terenie z sekcji „Chrom w ciele” (t80).
    await expect(tileIn(window, ARM.name)).toHaveCount(0);
    await expect(window.getByRole('list', { name: `Chrom w ciele: ${REBAJLO}` })).toContainText(
      ARM.name,
    );
    await window.getByRole('button', { name: 'Zabierz wszystko' }).click();
    await expect.poll(() => gearCount(cardOf(LENA.card), EYE.id)).toBe(2);
    expect(gearCount(cardOf(REBAJLO), EYE.id)).toBe(0);
    expect(rowsOf(cardOf(REBAJLO), 'cyberreka')).toHaveLength(1);
    await closeExchange(lena);
  });

  test('K18 PRZ-13 G14 „Z ciała”: Kuba u Wróbel — Cyberręka Rębajły do Wyposażenia za robociznę szpitala', async () => {
    // Ciało na stole: tuż pod Doktor, na wyciągnięcie jej ręki.
    const doctor = tokenOn(DOCTOR);
    await place(REBAJLO, doctor.x, doctor.y + G);
    const before = { kuba: cardOf(KUBA.card), doctor: cardOf(DOCTOR) };
    const window = await openClinic(kuba);
    await clinicTab(window, 'Z ciała').click();
    await expect(window.locator('.chrome-clinic-group')).toHaveText([REBAJLO]);
    await clinicItem(window, ARM.name).click();
    await expect(window).toContainText('Test Medyka PT 17');
    const since = lastChatId();
    scriptDice([PASS]);
    await window
      .getByRole('button', { name: `Wyjmij z ciała — ${edLabel(LABOUR.hospital)}` })
      .click();
    await expect
      .poll(() => gearCount(cardOf(KUBA.card), ARM.id), { timeout: 20_000 })
      .toBe(gearCount(before.kuba, ARM.id) + 1);
    expect(pendingDice()).toBe('');
    expect(rowsOf(cardOf(REBAJLO), 'cyberreka')).toHaveLength(0);
    expect(cardOf(KUBA.card).eddies).toBe(before.kuba.eddies - LABOUR.hospital);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor.eddies + LABOUR.hospital);
    const card = await rollCardAfter(since, 'Pozyskanie z ciała — Cyberręka');
    expect(card.actor).toBe(DOCTOR);
    // Puste ciało znika z zakładki — od 84b pusta zakładka „Z ciała” chowa się całkiem.
    await expect(clinicTab(window, 'Z ciała')).toHaveCount(0, { timeout: 30_000 });
    await closeClinic(kuba.page);
  });

  // Cyberoko od Kuby (kupione w Kompendium) ma montaż opłacony i stoi osobno — tu
  // Lena bierze zdobyczne, za robociznę.
  test('K18 PRZ-14 znaleziony wszczep: Lena przy Wróbel wszczepia Cyberoko z plecaka za samą robociznę', async () => {
    await bringToDoctor(gm, LENA.card);
    const before = { lena: cardOf(LENA.card), doctor: cardOf(DOCTOR) };
    const window = await openClinic(lena);
    await clinicTab(window, 'Z plecaka').click();
    const eyes = clinicItem(window, EYE.name);
    await expect(eyes).toHaveCount(2);
    await expect(eyes.filter({ hasText: 'montaż opłacony' })).toHaveCount(1);
    await eyes.filter({ hasNotText: 'montaż opłacony' }).click();
    await window
      .getByRole('combobox', { name: 'Miejsce' })
      .selectOption({ label: 'Lewe cyberoko' });
    const since = lastChatId();
    scriptDice([PASS, 2, 3]);
    await window.getByRole('button', { name: `Wszczep — ${edLabel(LABOUR.clinic)}` }).click();
    await expect
      .poll(() => rowsOf(cardOf(LENA.card), 'cyberoko').length, { timeout: 20_000 })
      .toBe(1);
    expect(pendingDice()).toBe('');
    const after = cardOf(LENA.card);
    expect(rowsOf(after, 'cyberoko')[0]!.bodySlot).toBe('eyeLeft');
    expect(gearCount(after, EYE.id)).toBe(1);
    expect(after.eddies).toBe(before.lena.eddies - LABOUR.clinic);
    expect(after.humanityCurrent).toBe(before.lena.humanityCurrent - 5);
    expect(cardOf(DOCTOR).eddies).toBe(before.doctor.eddies + LABOUR.clinic);
    const surgery = await rollCardAfter(since, 'Montaż — Cyberoko');
    expect(surgery.actor).toBe(DOCTOR);
    await closeClinic(lena.page);

    for (const actor of [mg, kuba, lena]) expect(actor.unexpectedErrors(), actor.name).toEqual([]);
  });
});
