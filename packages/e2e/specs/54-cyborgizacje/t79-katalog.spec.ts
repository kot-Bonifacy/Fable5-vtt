import type { APIRequestContext } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import { expect, test } from '../../fixtures/actors.ts';
import {
  CHROME_BATCHES,
  CHIP_SKILL,
  bringToDoctor,
  BUILT_IN_GIFTS,
  buyAndInstall,
  cardOf,
  chromeEntry,
  chromeOffer,
  chromeSteps,
  playerSocket,
  rowsOf,
  type ChromeCard,
  type ChromeRoute,
  startFromChromeStart,
} from '../../fixtures/chrom.ts';
import { apiGm } from '../../fixtures/nocna-zmiana.ts';
import { gmSocket } from '../../fixtures/role.ts';
import {
  CPRED_EAR_INJURY_ID,
  CPRED_EYE_INJURY_ID,
  cpredAmmoGuard,
  cpredChromeHearingModifiers,
  cpredChromeRadar,
  cpredSmokeIgnoredBy,
  cpredActiveChrome,
  cpredChromeAttackModifiers,
  cpredChromeInitiative,
  cpredChromeJumpCost,
  cpredChromeModOf,
  cpredChromeRunBonus,
  cpredSandevistanStatus,
  cpredChromeSenses,
  cpredChromeSkillBonus,
  cpredChromeStats,
  cpredChromeWeaponRowId,
  cpredChromeWeaponSpecOf,
  cpredChromeCarrierSpecOf,
  cpredHealRate,
  cpredSkillLevel,
  cpredWoundSuspensionSource,
  CYBERWARE_BODY_SLOT_LABELS,
  cyberwareBodyWindows,
  hasCyberarm,
} from '../../../shared/src/index.ts';

/**
 * Etap 79b — pętla katalogu chromu na punkcie `chrom-start`: **każdy z 96 wpisów**
 * kupiony (półka Wróbel albo Kompendium) i wszczepiony u Medyka w poprawne
 * miejsce, partiami po kartach „Chromiarzy” (`fixtures/chrom.ts`).
 *
 * Krok sprawdza z bazy: jeden nowy wiersz z wpisem i pudełkiem sylwetki, UC na
 * wierszu i w puli (z sufitem), ed pacjenta i zapłatę na karcie Wróbel, pusty
 * plecak i zużyte kości. Wiersz ✅ z macierzy dostaje do tego **skutek** —
 * liczony tym samym kodem `shared`, który czyta serwer i karta (rozpoznanie
 * wiersza po `id` katalogu i nazwie to dokładnie to, co mogłoby się rozjechać).
 *
 * Znane błędy z 79a były `test.fail` — opisywały, jak **powinno** być. Po naprawie
 * (bramka MG) `test.fail` zdejmuje się razem z wierszem ⚠️ — #91 (ręka
 * biologiczna) i #93 (System nasłuchowy) zdjęte w 79d1, #89 (Pancerz podskórny
 * bez OB) w 79g1.
 *
 * Bez UI i bez przeglądarek: konfiguracje klikane to 79c. Poza `@szybkie`.
 */

const routes: { step: string; route: ChromeRoute }[] = [];

const active = (card: ChromeCard) => cpredActiveChrome(card).map((entry) => entry.mod.id);

/** Pozycja półki Wróbel dla tej karty — musi na niej być. */
async function shelfItem(socket: Socket, card: string, slug: string) {
  const item = (await chromeOffer(socket, card)).find(
    (candidate) => candidate.id === `shelf:cyberware.${slug}`,
  );
  if (!item) throw new Error(`E2E: ${slug} not on the shelf`);
  return item;
}

type Check = (ctx: { gm: Socket; socket: Socket; card: string }) => Promise<void> | void;

/**
 * Skutki po partii (wiersze ✅ macierzy) i znane błędy. Tytuł zaczynający się
 * od `#` to błąd z `testy-rejestr.md` — `test.fail`, opis stanu docelowego; tuż
 * przed nim zwykły test „stan dzisiejszy” dowodzi, że `test.fail` pada z tego
 * powodu, a nie z innego.
 */
const BATCH_EFFECTS: Record<string, Record<string, Check>> = {
  'Chrom MOD': {
    'MOD-02 + MOD-06 Chemskóra z Techfryzem i MOD-04 trzy Tatuaże działają': ({ card }) => {
      const ids = active(cardOf(card));
      expect(ids).toEqual(expect.arrayContaining(['chemskin', 'techhair', 'light-tattoo']));
    },
    // Etap 79d1 (B3, #91 naprawiony): opcja „jedyna w ręce biologicznej”.
    'PRZ-04 Pazury wchodzą w rękę biologiczną — jedna opcja na rękę': async ({
      gm,
      socket,
      card,
    }) => {
      const offered = await shelfItem(socket, card, 'pazury');
      expect(offered.blocked).toBeUndefined();
      expect(offered.slots).toEqual([
        { slot: 'armRight', refusal: null, bio: true, slotsUsed: 0, slotsCapacity: 1 },
        { slot: 'armLeft', refusal: null, bio: true, slotsUsed: 0, slotsCapacity: 1 },
      ]);
      const { row } = await buyAndInstall(
        gm,
        socket,
        card,
        { nr: 'REK-08', slug: 'pazury', slot: 'armLeft' },
        true,
      );
      expect(row).toMatchObject({ bodySlot: 'armLeft', bioLimb: true });
      const left = cyberwareBodyWindows(cardOf(card).cyberware as never).windows.find(
        (window) => window.id === 'armLeft',
      );
      expect(left).toMatchObject({ label: 'Lewa ręka (biologiczna)', capacity: 1, used: 1 });
      const again = await shelfItem(socket, card, 'pazury');
      expect(again.slots?.find((slot) => slot.slot === 'armLeft')?.refusal).toBe('BIO_LIMB_FULL');
    },
  },
  'Chrom WEW-A': {
    'WEW-01 AudioVox i WEW-04 Detoksykator działają': ({ card }) => {
      expect(active(cardOf(card))).toEqual(expect.arrayContaining(['audiovox', 'toxin-binders']));
    },
    // Etap 79g1 (G1, #89 naprawiony): wiersze pancerza głowy i korpusu z chromu.
    'ZEW-02/03 Pancerz podskórny OB 11 i Splot skórny OB 7 na głowie i korpusie': ({ card }) => {
      const data = cardOf(card);
      const plating = (slug: string) => {
        const piece = rowsOf(data, slug)[0]!;
        return (data.armor as unknown as { id: string; location: string; sp: number }[])
          .filter((row) => row.id.startsWith(`chrome:${piece.id}/`))
          .map((row) => [row.location, row.sp]);
      };
      expect(plating('pancerz-podskorny')).toEqual([
        ['head', 11],
        ['body', 11],
      ]);
      expect(plating('splot-skorny')).toEqual([
        ['head', 7],
        ['body', 7],
      ]);
    },
  },
  'Chrom WEW-B': {
    'WEW-09 dwa Przeszczepy i BOR-01/02 Ramownice: BC 6 → 14': ({ card }) => {
      const data = cardOf(card);
      expect(rowsOf(data, 'przeszczep-splotu-miesniowokostnego')).toHaveLength(2);
      expect(data.stats.body).toBe(6);
      expect(cpredChromeStats(data.stats, data as never).body).toBe(14);
    },
    'WEW-12 Ulepszone przeciwciała podwajają leczenie dnia': ({ card }) => {
      const rate = cpredHealRate(cardOf(card) as never);
      expect(rate.sources[0]?.label).toContain('Ulepszone przeciwciała');
      expect(rate.perDay).toBeGreaterThanOrEqual(2 * 6);
    },
    // Etap 79h1 (G10, G12): radar 50 m, własne powietrze — gaz i dym nie działają.
    'WEW-10 Radar/Sonar 50 m i WEW-08 Niezależny zapas powietrza': ({ card }) => {
      const data = cardOf(card) as never;
      expect(cpredChromeRadar(data)).toEqual({ label: 'Radar/Sonar', rangeM: 50 });
      expect(cpredSmokeIgnoredBy(data)).toBe('Niezależny zapas powietrza');
    },
  },
  'Chrom SYN-A': {
    'SYN-09 Kerenzikov: +2 do Inicjatywy': ({ card }) => {
      expect(cpredChromeInitiative(cardOf(card) as never)?.value).toBe(2);
    },
    'SYN-07 Edytor bólu zawiesza kary Poważnie rannego': ({ card }) => {
      expect(cpredWoundSuspensionSource(cardOf(card) as never)).toBe('Edytor bólu');
    },
    // Etap 79d2 (B8): Umiejętność wybiera się przed włożeniem — pętla wkłada
    // czip z `CHIP_SKILL`, a bez niej serwer odmawia (`CHIP_SKILL_REQUIRED`, K07).
    'SYN-03 Czip Umiejętności: włożony z Pistoletem, gra poziomem 3': ({ card }) => {
      const chip = rowsOf(cardOf(card), 'czip-umiejetnosci')[0]!;
      expect(chip.skillId).toBe(CHIP_SKILL);
      expect(cpredSkillLevel(cardOf(card) as never, CHIP_SKILL)).toBe(3);
    },
  },
  'Chrom OPT-A': {
    'OPT-10 Widzenie w ciemności: noktowizja i termowizja; OPT-07 Poprawa obrazu +2': ({
      card,
    }) => {
      const data = cardOf(card);
      expect(cpredChromeSenses(data as never)).toEqual({ night: true, thermal: true });
      expect(cpredChromeSkillBonus(data as never, 'perception')?.value).toBe(2);
    },
  },
  'Chrom OPT-B': {
    'OPT-02 Celownik i OPT-09 Teleskop przy Celowaniu': ({ card }) => {
      const rows = cpredChromeAttackModifiers(cardOf(card) as never, {
        metres: 60,
        single: true,
        aimed: true,
        melee: false,
      });
      expect(rows.map((row) => row.value)).toEqual([1, 1]);
    },
  },
  // Etap 79h1 (G11, G12): słuch w Percepcji serwera, hukbłysk bez Urazu ucha.
  'Chrom OPT-C': {
    'AUD-09 Ulepszony słuch +2 i AUD-10 Wygłuszacz przeciw hukbłyskowi': ({ card }) => {
      const data = cardOf(card) as never;
      expect(cpredChromeHearingModifiers(data).map((row) => row.value)).toEqual([2]);
      const flash = {
        id: 'ammo.flashbang',
        check: { failure: { injuries: [CPRED_EAR_INJURY_ID, CPRED_EYE_INJURY_ID] } },
      };
      expect(cpredAmmoGuard(data, flash, { viaArea: true }).dropInjuries).toEqual([
        CPRED_EAR_INJURY_ID,
      ]);
    },
  },
  'Chrom OPT-D': {
    // Etap 79d1 (B5, #93 naprawiony): System nasłuchowy daje +5 gniazd.
    'BOR-05 System nasłuchowy: cyberaudio 3 + 5, czwarta opcja wchodzi': async ({
      gm,
      socket,
      card,
    }) => {
      for (const [nr, slug] of [
        ['AUD-04', 'koder-dekoder'],
        ['AUD-02', 'agent-wewnetrzny'],
      ] as const) {
        await buyAndInstall(gm, socket, card, { nr, slug, slot: 'cyberaudio' }, true);
      }
      const audioBox = cyberwareBodyWindows(cardOf(card).cyberware as never).windows.find(
        (window) => window.id === 'cyberaudio',
      );
      expect(audioBox).toMatchObject({ capacity: 8, used: 4, free: 4, overflow: 0 });
    },
  },
  'Chrom REK-A': {
    'REK-01 cyberręka w barehands i REK-11 Skaner medyczny +2': ({ card }) => {
      const data = cardOf(card);
      expect(hasCyberarm(data.cyberware as never)).toBe(true);
      expect(cpredChromeSkillBonus(data as never, 'first-aid')?.value).toBe(2);
    },
  },
  'Chrom REK-B': {
    'REK-13 Techskaner +2 do Podstaw techniki': ({ card }) => {
      expect(cpredChromeSkillBonus(cardOf(card) as never, 'basic-tech')?.value).toBe(2);
    },
  },
  // Etap 79f (G5): Sandevistan działa tylko włączony — wyłączony nie daje Inicjatywy.
  'Chrom SYN-B': {
    'SYN-11 Sandevistan wyłączony: bez premii do Inicjatywy, gotowy do włączenia': ({ card }) => {
      const data = cardOf(card) as never;
      expect(cpredChromeInitiative(data)).toBeNull();
      expect(cpredSandevistanStatus(data, 0)).toEqual({ kind: 'ready' });
      expect(
        cpredChromeInitiative({ ...(cardOf(card) as object), sandevistan: { on: true } } as never)
          ?.value,
      ).toBe(3);
    },
  },
  // Etap 79f (G6, G7): pary nóg — Rolki +6 m przy Biegu, Dopalacz skoku za 4 m.
  'Chrom NOG-A': {
    'NOG-05 Rolki i NOG-04 Dopalacz skoku w parze nóg działają': ({ card }) => {
      const data = cardOf(card) as never;
      expect(cpredChromeRunBonus(data)).toEqual({ label: 'Rolki', metres: 6 });
      expect(cpredChromeJumpCost(data)).toBe(4);
    },
  },
  'Chrom NOG-B': {
    'NOG-10 Pokrycie Superchrom działa': ({ card }) => {
      expect(active(cardOf(card))).toContain('superchrome');
    },
  },
};

test.describe.serial('t79 katalog chromu', () => {
  test.describe.configure({ timeout: 60_000 });
  let gm: Socket;
  let gmApi: APIRequestContext;
  const sockets = new Map<string, Socket>();
  const players: APIRequestContext[] = [];
  const started = Date.now();

  test.beforeAll(async () => {
    await startFromChromeStart();
    gm = await gmSocket();
    gmApi = await apiGm();
    for (const batch of CHROME_BATCHES) {
      const { socket, api } = await playerSocket(gmApi, batch.player);
      sockets.set(batch.card, socket);
      players.push(api);
    }
  });

  test.afterAll(async () => {
    const counts: Record<string, number> = {};
    for (const { route } of routes) counts[route] = (counts[route] ?? 0) + 1;
    // Na wyjściu listy: czas i drogi zakupu (etap 79b — „czas przebiegu zapisany”).
    console.log(
      `t79-katalog: ${routes.length} montaży w ${Math.round((Date.now() - started) / 1000)} s;`,
      JSON.stringify(counts),
    );
    test
      .info()
      .annotations.push(
        { type: 'czas pętli', description: `${Math.round((Date.now() - started) / 1000)} s` },
        { type: 'drogi zakupu', description: JSON.stringify(routes) },
      );
    gm?.close();
    for (const socket of sockets.values()) socket.close();
    await gmApi?.dispose();
    for (const api of players) await api.dispose();
  });

  test(`${chromeSteps()} montaży w czternastu partiach`, () => {
    expect(CHROME_BATCHES).toHaveLength(14);
  });

  let index = 0;
  for (const batch of CHROME_BATCHES) {
    test(`${batch.card}: pacjent przy Doktor Wróbel`, async () => {
      await bringToDoctor(gm, batch.card);
    });

    batch.steps.forEach((step, i) => {
      const preferShelf = index++ % 2 === 0;
      const entry = chromeEntry(step.slug);
      const where = step.slot ? ` → ${CYBERWARE_BODY_SLOT_LABELS[step.slot]}` : '';
      test(`${step.nr} ${entry.name}${where} [${batch.card} #${i + 1}]`, async () => {
        const { row, route, builtIn } = await buyAndInstall(
          gm,
          sockets.get(batch.card)!,
          batch.card,
          step,
          preferShelf,
        );
        routes.push({ step: `${step.nr} ${batch.card} #${i + 1}`, route });
        test.info().annotations.push({ type: 'droga', description: route });
        // Wiersz ✅ / 🟡: `chromestats.ts` rozpoznaje go po wpisie.
        expect(cpredChromeModOf(row, 'cyberware')?.id ?? null, 'rozpoznanie wiersza').toBe(
          step.mod ?? null,
        );
        // Etap 79e1 (M9): cyberbroń w ciele to wiersz broni `chrome:` z typem z tabeli.
        const spec = cpredChromeWeaponSpecOf(row);
        const weapon = (cardOf(batch.card).weapons as { id: string; compendiumId?: string }[]).find(
          (candidate) => candidate.id === cpredChromeWeaponRowId(row.id),
        );
        // Etap 79e2: broń wniesiona to wiersz z liczbami broni, którą dał MG.
        const carrier = cpredChromeCarrierSpecOf(row);
        expect(weapon?.compendiumId ?? null, 'wiersz cyberbroni').toBe(
          carrier ? BUILT_IN_GIFTS[carrier.carries].compendiumId : (spec?.weaponId ?? null),
        );
        if (carrier) expect(builtIn, 'broń wybrana w oknie').toBeDefined();
        // Etap 79e2: Cyberdek wbudowuje dek (gniazdo więcej), tarcza z ręki to wiersz pancerza.
        const sheet = cardOf(batch.card) as unknown as {
          cyberdeck: { builtIn?: string; slots: number } | null;
          armor: { id: string; location: string }[];
        };
        if (row.compendiumId === 'cyberware.cyberdek') {
          expect(sheet.cyberdeck, 'dek w ręce').toMatchObject({ builtIn: row.id, slots: 8 });
        }
        if (row.compendiumId === 'cyberware.wysuwana-tarcza') {
          expect(sheet.armor.find((a) => a.id === `chrome:${row.id}`)?.location).toBe('shield');
        }
      });
    });

    const checks = BATCH_EFFECTS[batch.card];
    if (checks) {
      for (const [title, run] of Object.entries(checks)) {
        const failing = title.startsWith('#');
        (failing ? test.fail : test)(`${batch.card}: ${title}`, async () => {
          await run({ gm, socket: sockets.get(batch.card)!, card: batch.card });
        });
      }
    }
  }
});
