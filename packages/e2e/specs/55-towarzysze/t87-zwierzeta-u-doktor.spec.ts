import { join } from 'node:path';
import type { Locator } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test, type Actor } from '../../fixtures/actors.ts';
import { compendiumEntry } from '../../fixtures/kompendium.ts';
import { characterId, userId } from '../../fixtures/nocna-zmiana.ts';
import { queryOne, seat, startFromPoT6 } from '../../fixtures/regresja.ts';
import { dataOf, gmSocket } from '../../fixtures/role.ts';
import { centreCamera } from '../../fixtures/scene.ts';
import { worldToClient } from '../../fixtures/canvas.ts';
import { DEAD_GATEWAY } from '../../fixtures/security.ts';
import { emitAck } from '../../fixtures/socket.ts';
import { closeNotices } from '../../fixtures/table.ts';
import { closeSheet, openSheet } from '../../fixtures/walka.ts';
import { REPO_DIR } from '../../instance/paths.ts';

/**
 * Etap 87 — zwierzęta u Doktor Wróbel („Klinika weterynaryjna” ze wzorca).
 *
 * Na ladzie stoi jeden owczarek z portretem Avatar 57; portret i charakter widać
 * przed zakupem, kupiony znika z lady u wszystkich, a następnego wykłada MG
 * z karty Doktor. Zestaw portretów suita ma zwykle wyłączony, więc ten plik
 * włącza go sobie sam. Reguły i odmowy: `animals.test.ts` na serwerze.
 */

const SCENE = 'Klinika weterynaryjna';
const DOCTOR = 'Doktor Wróbel';
const DOG = 'Bosman';
const G = 64;
const SAMPLES = join(REPO_DIR, 'packages/server/assets/sample-portraits');

const tokenRow = (name: string) =>
  queryOne<{ id: string; characterId: string; x: number; y: number; imageUrl: string | null }>(
    `SELECT t.id, t.characterId, t.x, t.y, t.imageUrl FROM Token t
       JOIN Scene s ON s.id = t.sceneId WHERE s.name = ? AND t.name = ?`,
    SCENE,
    name,
  );
const avatarUrl = (name: string) =>
  queryOne<{ url: string }>('SELECT url FROM PortraitAsset WHERE name = ?', name)!.url;

async function openCounter(actor: Actor): Promise<Locator> {
  const { page } = actor;
  const doctor = tokenRow(DOCTOR)!;
  const centre = { x: doctor.x + G / 2, y: doctor.y + G / 2 };
  await centreCamera(page, centre);
  await page.waitForTimeout(500);
  const at = await worldToClient(page, centre);
  await page.mouse.dblclick(at.x, at.y);
  const window = page.locator('section[aria-label="Wymiana"]');
  await expect(window).toHaveAttribute('data-exchange-mode', 'merchant');
  return window;
}

/** Portret naprawdę się wczytał — nie sam znacznik `<img>`. */
async function expectLoaded(image: Locator, url: string): Promise<void> {
  await expect(image).toHaveAttribute('src', url);
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
}

test.describe.serial('@szybkie T87 zwierzęta u Doktor Wróbel', () => {
  let gm: Socket;
  let mg: Actor;
  let marek: Actor;
  let ola: Actor;

  test.beforeAll(async ({ cast }) => {
    await startFromPoT6({ ...DEAD_GATEWAY, SAMPLE_PORTRAITS_DIR: SAMPLES });
    test.setTimeout(5 * 60_000);
    gm = await gmSocket();
    const { sceneId } = dataOf<{ sceneId: string }>(
      await emitAck(gm, 'scene:from-template', { templateId: 'klinika-weterynaryjna' }),
      'scene:from-template',
    );
    const doctor = tokenRow(DOCTOR)!;
    for (const [name, owner, dy] of [
      ['Kowal', 'Marek', 0],
      ['Iskra', 'Ola', 1],
    ] as const) {
      dataOf(
        await emitAck(gm, 'token:create', {
          sceneId,
          name,
          x: doctor.x + G,
          y: doctor.y + dy * G,
          ownerId: userId(owner),
          characterId: characterId(name),
        }),
        `token:create ${name}`,
      );
      dataOf(
        await emitAck(gm, 'economy:adjust', { characterId: characterId(name), balance: 12_500 }),
        `economy:adjust ${name}`,
      );
    }
    dataOf(await emitAck(gm, 'scene:activate', { sceneId }), 'scene:activate');
    const seated = await seat(cast, ['Marek', 'Ola'], SCENE);
    mg = seated.mg;
    [marek, ola] = seated.players as [Actor, Actor];
    for (const actor of [mg, marek, ola]) await closeNotices(actor.page);
  });

  test.afterAll(async ({ cast }) => {
    gm?.close();
    await cast.closeAll();
  });

  test('portret i charakter widać przed zakupem; kupiony pies znika z lady u obojga', async () => {
    const seen = await openCounter(ola);
    const olaAnimals = seen.getByRole('region', { name: 'Zwierzęta na sprzedaż' });
    await expect(olaAnimals.locator('.animal-offer')).toHaveCount(1);

    const window = await openCounter(marek);
    const offer = window.locator('.animal-offer');
    await expect(offer).toHaveCount(1);
    await expectLoaded(offer.locator('img'), avatarUrl('Avatar 57'));
    await expect(offer).toContainText('czujny');
    await expect(offer).toContainText('Jedyny egzemplarz');
    // Zwierzę widać od razu po otwarciu sklepu, bez przewijania pustej półki.
    await expect(offer).toBeInViewport({ ratio: 1 });
    await marek.page.screenshot({ path: test.info().outputPath('1-lada.png') });

    await offer.getByRole('button', { name: /^Kup — 10\s000/ }).click();
    const dialog = marek.page.getByRole('dialog', { name: 'Nowy pies' });
    await expectLoaded(dialog.locator('img'), avatarUrl('Avatar 57'));
    await expect(dialog).toContainText('Charakter: czujny');
    await expect(dialog.getByRole('radio')).toHaveCount(0);
    const pay = dialog.getByRole('button', { name: /^Zapłać/ });
    await expect(pay).toBeDisabled();
    await dialog.getByLabel('Imię psa').fill(DOG);
    await marek.page.screenshot({ path: test.info().outputPath('2-nowy-pies.png') });
    await pay.click();
    await expect(dialog).toHaveCount(0);

    await expect(window.locator('.animal-offer')).toHaveCount(0);
    await expect(olaAnimals).toHaveCount(0);
    await expect.poll(() => tokenRow(DOG)?.imageUrl).toBe(avatarUrl('Avatar 57'));
    await marek.page.waitForTimeout(800);
    await marek.page.screenshot({ path: test.info().outputPath('3-po-zakupie.png') });
  });

  test('Kompendium tylko opisuje psa — bez „Kup”', async () => {
    dataOf(await emitAck(gm, 'shop:tier', { tier: 4 }), 'shop:tier');
    await closeNotices(marek.page);
    const entry = await compendiumEntry(marek, 'Pies bojowy');
    await expect(entry).toContainText('kupuje się tylko u handlarza');
    await expect(entry.getByRole('button', { name: /^Kup/ })).toHaveCount(0);
  });

  test('MG wykłada następne zwierzę wyborem portretu; Ola widzi je od razu', async () => {
    const card = await openSheet(mg, DOCTOR);
    // Sekcja „Sklep” stoi w zakładce Ekwipunku karty NPC-a.
    await card.getByRole('button', { name: 'Ekwipunek', exact: true }).click();
    const stock = card.getByTestId('merchant-animals');
    await stock.scrollIntoViewIfNeeded();
    await expect(stock).toContainText('Zwierzęta na sprzedaż (0)');
    await stock.getByRole('button', { name: '＋ Dodaj zwierzę' }).click();
    const gallery = mg.page.getByRole('dialog', { name: 'Wybierz portret' });
    // Portret kupionego psa jest zajęty — serwer odmawia, galeria zostaje.
    await gallery.getByRole('button', { name: 'Wybierz portret „Avatar 57”' }).click();
    await expect(gallery).toContainText('Nie udało się wybrać portretu');
    await gallery.getByRole('button', { name: 'Wybierz portret „Avatar 56”' }).click();
    await expect(gallery).toHaveCount(0);
    await mg.page.keyboard.press('Escape');
    await expect(stock).toContainText('Zwierzęta na sprzedaż (1)');
    await stock.getByLabel('Charakter zwierzęcia').selectOption({ label: 'przylepny' });
    const price = stock.getByLabel('Cena zwierzęcia');
    await price.fill('7000');
    await price.press('Enter');
    await closeNotices(mg.page);
    await stock.scrollIntoViewIfNeeded();
    await mg.page.screenshot({ path: test.info().outputPath('4-karta-doktor.png') });

    const offer = ola.page.locator('section[aria-label="Wymiana"] .animal-offer');
    await expect(offer).toContainText('przylepny');
    await expect(offer.getByRole('button', { name: /^Kup — 7\s000/ })).toBeEnabled();
    await expectLoaded(offer.locator('img'), avatarUrl('Avatar 56'));
    await offer.scrollIntoViewIfNeeded();
    await ola.page.screenshot({ path: test.info().outputPath('5-ola-nowy-pies.png') });

    // Za niski poziom „Zwierzęta” chowa ladę graczom, a MG ma przycisk naprawy.
    await card.getByLabel('Poziom: Zwierzęta').selectOption('3');
    await expect(offer).toHaveCount(0);
    await expect(stock).toContainText('Gracze nie widzą zwierząt');
    await stock.getByRole('button', { name: 'Ustaw 4' }).click();
    await expect(offer).toHaveCount(1);
    await closeSheet(mg.page);
  });
});
