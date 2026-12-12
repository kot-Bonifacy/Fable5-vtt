/**
 * EMP wyłącza chrom (etap 79g2, G2, #90; bramka MG z 04.12, decyzje z 05.12).
 *
 * Do 79g2 impuls EMP losował dwie **nazwy** i zapisywał je przy statusie figury
 * — na czacie stało „wyłączone: Kerenzikov, Cyberoko”, a Kerenzikov dalej
 * dokładał +2 do Inicjatywy, bo żaden moduł skutków tej listy nie czytał.
 * Ten moduł robi z niej **stan karty** (`CpredCharacterData.empOff`), który
 * czyta każdy skutek chromu: `cpredActiveChrome` (Cechy, Umiejętności,
 * Inicjatywa, ataki, zmysły, Rolki, Skok, Sandevistan), czipy, Edytor bólu,
 * cios cyberręki i cyberbroń — wszystkie przez `cpredWorkingCyberware`.
 *
 * Rozstrzygnięcia:
 *
 * 1. **Stan trwa, dopóki figura karty nosi status EMP.** Termin ma status
 *    figury (runda albo przycisk MG „Minęła minuta”), więc karta trzyma tylko
 *    listę wierszy; serwer czyści ją, gdy status schodzi którąkolwiek drogą —
 *    termin, przycisk, „Cofnij”, zdjęcie ręką MG (`realtime/chrome-emp.ts`).
 * 2. **Podstawa gaśnie z opcjami** (decyzja MG z 05.12): wyłączona Cyberręka,
 *    Cybernoga, Cyberoko, Zestaw cyberaudio albo Sprzęg neuralny gasi wszystko,
 *    co siedzi w tym samym miejscu ciała — w Sprzęgu także czipy.
 * 3. **Pancerz z chromu jest odporny** (decyzja MG z 05.12) i nie trafia do
 *    losowania, tak samo jak kończyna z Wzmocnioną osłoną razem z jej opcjami
 *    (bramka B2 / G2, NOG-11).
 * 4. **Losowanie z całego chromu** (decyzja MG z 05.12, jak od 04.09): także
 *    ozdoby. Opcja w podstawie, która już padła, nie zjada drugiego losu.
 * 5. **Część ciała bezwładna** (decyzja MG z 05.12): wyłączona cyberręka nie
 *    trzyma broni (jej dłoń liczy się jako zajęta — `cpredEmpDeadArms`),
 *    cybernoga zabiera RUCH jak Złamana noga (−4, `cpredEmpMoveModifiers`),
 *    a dwa wyłączone cyberoczy dają figurze status Oślepiony na ten sam czas.
 * 6. **Ramownica wg FAQ**: BC i Przeżywalność wracają do liczby bez wszczepu,
 *    PW zostają — pule liczą chrom bez EMP (`cpredChromeStats(…, { emp: false })`).
 *
 * Moduł nie importuje ani karty, ani `cyberware.ts` (ten importuje
 * `chromestats.ts`, a `chromestats.ts` — ten plik): miejsce w ciele liczy
 * własny, strukturalny `cpredEmpPlace`, zgodny z `cyberwarePlacedSlot`.
 */

/** Ile cyborgizacji wyłącza jeden oblany Test (s. 347). */
export const CPRED_EMP_OFF_COUNT = 2;

/** Górna granica listy na karcie — więcej wierszy chromu ciało nie mieści. */
export const CPRED_EMP_OFF_MAX = 60;

/** RUCH, który zabiera wyłączona cybernoga — jak Złamana noga (s. 187). */
export const CPRED_EMP_LEG_MOVE_PENALTY = -4;

/** Stan na karcie: wiersze chromu wylosowane przez impulsy, które trwają. */
export interface CpredEmpOffState {
  rowIds: string[];
}

/** Wiersz chromu oczami tego modułu. */
export interface CpredEmpRow {
  id?: string;
  name: string;
  compendiumId?: string;
  type?: string;
  foundation?: boolean;
  bodySlot?: string;
  slotFamily?: string;
}

/** Karta oczami tego modułu. */
export interface CpredEmpSheet<R extends CpredEmpRow = CpredEmpRow> {
  cyberware?: readonly R[];
  empOff?: CpredEmpOffState | null;
}

/** Czytnik pola karty — stara karta i śmieci dają `null`. */
export function readCpredEmpOff(raw: unknown): CpredEmpOffState | null {
  if (!raw || typeof raw !== 'object') return null;
  const ids = (raw as { rowIds?: unknown }).rowIds;
  if (!Array.isArray(ids)) return null;
  const clean = new Set<string>();
  for (const id of ids) {
    if (typeof id !== 'string' || id.length === 0 || id.length > 120) continue;
    clean.add(id);
    if (clean.size >= CPRED_EMP_OFF_MAX) break;
  }
  return clean.size > 0 ? { rowIds: [...clean] } : null;
}

/**
 * Miejsce w ciele, w którym wiersz siedzi — to samo, co `cyberwarePlacedSlot`
 * dla rodzin z pudełkiem: Sprzęg i cyberaudio mają jedno, oko i kończyna —
 * wybrane (`bodySlot`). Rodzina bez pudełka (wnętrze, pod skórą, moda,
 * borgizacje) — `null`: taki wiersz jest sam sobie jednostką.
 */
export function cpredEmpPlace(row: CpredEmpRow): string | null {
  const family = row.foundation === true ? row.type : (row.slotFamily ?? row.type);
  if (family === 'neuralware') return 'neural';
  if (family === 'cyberaudio') return 'cyberaudio';
  if (family === 'cyberoptics' || family === 'cyberlimb') return row.bodySlot ?? null;
  return null;
}

const CHROME_PLATING_IDS = new Set(['cyberware.pancerz-podskorny', 'cyberware.splot-skorny']);
const CHROME_PLATING_NAMES = new Set(['pancerz podskórny', 'splot skórny']);
const SHIELDING_ID = 'cyberware.wzmocniona-oslona';
const SHIELDING_NAME = 'wzmocniona osłona';

function nameIs(row: CpredEmpRow, names: ReadonlySet<string>): boolean {
  return names.has(row.name.trim().toLocaleLowerCase('pl'));
}

/** Pancerz z chromu (Pancerz podskórny, Splot skórny) — EMP go nie rusza. */
export function cpredEmpIsPlating(row: CpredEmpRow): boolean {
  return (
    (row.compendiumId !== undefined && CHROME_PLATING_IDS.has(row.compendiumId)) ||
    nameIs(row, CHROME_PLATING_NAMES)
  );
}

/** Wzmocniona osłona — kończyna i jej opcje odporne na EMP. */
export function cpredEmpIsShielding(row: Pick<CpredEmpRow, 'compendiumId' | 'name'>): boolean {
  return (
    row.compendiumId === SHIELDING_ID || row.name.trim().toLocaleLowerCase('pl') === SHIELDING_NAME
  );
}

/** Miejsca ciała z Wzmocnioną osłoną — kończyna i jej chrom odporne. */
function shieldedPlaces(rows: readonly CpredEmpRow[]): Set<string> {
  const places = new Set<string>();
  for (const row of rows) {
    if (!cpredEmpIsShielding(row)) continue;
    const place = cpredEmpPlace(row);
    if (place) places.add(place);
  }
  return places;
}

/** Czy EMP może ten wiersz wylosować (pancerz z chromu i osłonięta kończyna — nie). */
export function cpredEmpImmune(rows: readonly CpredEmpRow[], row: CpredEmpRow): boolean {
  if (cpredEmpIsPlating(row)) return true;
  const place = cpredEmpPlace(row);
  return place !== null && shieldedPlaces(rows).has(place);
}

/**
 * Id wierszy, które teraz nie działają: wylosowane i — przy podstawie —
 * wszystko z jej miejsca ciała. Wiersz, którego już nie ma, po prostu znika.
 */
export function cpredEmpOffRowIds(sheet: CpredEmpSheet): Set<string> {
  const drawn = sheet.empOff?.rowIds ?? [];
  const off = new Set<string>();
  if (drawn.length === 0) return off;
  const rows = sheet.cyberware ?? [];
  const deadPlaces = new Set<string>();
  for (const row of rows) {
    if (!row.id || !drawn.includes(row.id)) continue;
    off.add(row.id);
    const place = row.foundation === true ? cpredEmpPlace(row) : null;
    if (place) deadPlaces.add(place);
  }
  if (deadPlaces.size > 0) {
    for (const row of rows) {
      const place = cpredEmpPlace(row);
      if (row.id && place && deadPlaces.has(place)) off.add(row.id);
    }
  }
  return off;
}

/** Czy ten wiersz chromu nie działa przez EMP (sam albo przez podstawę). */
export function cpredEmpRowOff(sheet: CpredEmpSheet, rowId: string): boolean {
  return cpredEmpOffRowIds(sheet).has(rowId);
}

/** Wiersze chromu, które **działają** — jedyne, które czytają skutki. */
export function cpredWorkingCyberware<R extends CpredEmpRow>(sheet: CpredEmpSheet<R>): R[] {
  const rows = sheet.cyberware ?? [];
  if (!sheet.empOff || sheet.empOff.rowIds.length === 0) return [...rows];
  const off = cpredEmpOffRowIds(sheet);
  return rows.filter((row) => !row.id || !off.has(row.id));
}

/**
 * Losowanie dwóch cyborgizacji, które padają (s. 347). Pula: chrom, który
 * jeszcze działa, bez pancerza z chromu i bez osłoniętej kończyny. Podstawa
 * wylosowana pierwsza zabiera z puli swoje opcje — drugi los idzie gdzie
 * indziej. Zwraca wiersze w kolejności losowania; pusta lista — ciało bez
 * chromu, który mógłby paść.
 */
export function cpredEmpDraw<R extends CpredEmpRow>(
  sheet: CpredEmpSheet<R>,
  rng: (sides: number) => number,
  count = CPRED_EMP_OFF_COUNT,
): R[] {
  const rows = sheet.cyberware ?? [];
  const off = cpredEmpOffRowIds(sheet);
  let pool = rows.filter(
    (row) =>
      row.id !== undefined &&
      !off.has(row.id) &&
      row.name.trim().length > 0 &&
      !cpredEmpImmune(rows, row),
  );
  const picked: R[] = [];
  while (picked.length < count && pool.length > 0) {
    const row = pool[rng(pool.length) - 1]!;
    picked.push(row);
    const place = row.foundation === true ? cpredEmpPlace(row) : null;
    pool = pool.filter(
      (other) => other !== row && (place === null || cpredEmpPlace(other) !== place),
    );
  }
  return picked;
}

/** Stan karty po nowym impulsie: dotychczasowe wiersze i nowo wylosowane. */
export function cpredEmpOffWith(
  current: CpredEmpOffState | null | undefined,
  rowIds: readonly string[],
): CpredEmpOffState | null {
  return readCpredEmpOff({ rowIds: [...(current?.rowIds ?? []), ...rowIds] });
}

/**
 * „Lewa cyberręka (z opcjami)” — jak wylosowany wiersz brzmi na czacie.
 * Podstawa w pudełku sylwetki mówi, którą stronę zgasiło.
 */
const PLACE_NAMES: Readonly<Record<string, string>> = {
  eyeRight: 'prawe',
  eyeLeft: 'lewe',
  armRight: 'prawa',
  armLeft: 'lewa',
  legRight: 'prawa',
  legLeft: 'lewa',
};

export function cpredEmpRowLabel(rows: readonly CpredEmpRow[], row: CpredEmpRow): string {
  if (row.foundation !== true) return row.name;
  const place = cpredEmpPlace(row);
  const side = place ? PLACE_NAMES[place] : undefined;
  const name = side ? `${row.name} (${side})` : row.name;
  const hasOptions =
    place !== null && rows.some((other) => other !== row && cpredEmpPlace(other) === place);
  return hasOptions ? `${name} z opcjami` : name;
}

/**
 * Przypomnienie na początku tury (79z, drugie rozegranie „Dnia w Klinice”):
 * **które** wiersze zgasły. Do 79z pasek walki i czat mówiły „MG mówi które”,
 * choć od 79g2 karta to wie. `null`, gdy na karcie nie ma wylosowanych wierszy
 * (impuls trafił urządzenia albo kartę bez chromu) — wtedy zostaje zdanie ogólne.
 */
export function cpredEmpReminder(sheet: CpredEmpSheet): string | null {
  const drawn = sheet.empOff?.rowIds ?? [];
  const rows = sheet.cyberware ?? [];
  const names = drawn
    .map((id) => rows.find((row) => row.id === id))
    .filter((row): row is CpredEmpRow => row !== undefined)
    .map((row) => cpredEmpRowLabel(rows, row));
  if (names.length === 0) return null;
  return `Impuls EMP wyłączył ci: ${names.join(', ')} — do zejścia statusu EMP.`;
}

/* ------------------------------------------------------------------ *
 * Część ciała bezwładna (decyzja MG z 05.12)
 * ------------------------------------------------------------------ */

function deadFoundationPlaces(sheet: CpredEmpSheet): Set<string> {
  const places = new Set<string>();
  if (!sheet.empOff || sheet.empOff.rowIds.length === 0) return places;
  const off = cpredEmpOffRowIds(sheet);
  for (const row of sheet.cyberware ?? []) {
    if (row.foundation !== true || !row.id || !off.has(row.id)) continue;
    const place = cpredEmpPlace(row);
    if (place) places.add(place);
  }
  return places;
}

/** Wyłączone cyberręce — każda zabiera dłoń jak trzymana tarcza. */
export function cpredEmpDeadArms(sheet: CpredEmpSheet): ('armRight' | 'armLeft')[] {
  const places = deadFoundationPlaces(sheet);
  return (['armRight', 'armLeft'] as const).filter((place) => places.has(place));
}

/** Wyłączone cybernogi. */
export function cpredEmpDeadLegs(sheet: CpredEmpSheet): ('legRight' | 'legLeft')[] {
  const places = deadFoundationPlaces(sheet);
  return (['legRight', 'legLeft'] as const).filter((place) => places.has(place));
}

/** Oba oczy to cyberoczy i oba nie działają — figura nie widzi. */
export function cpredEmpBlind(sheet: CpredEmpSheet): boolean {
  const places = deadFoundationPlaces(sheet);
  return places.has('eyeRight') && places.has('eyeLeft');
}

/** Wiersze rozbicia RUCHU od wyłączonych cybernóg („Lewa cybernoga (EMP) −4”). */
export function cpredEmpMoveModifiers(sheet: CpredEmpSheet): { label: string; value: number }[] {
  return cpredEmpDeadLegs(sheet).map((place) => ({
    label: place === 'legLeft' ? 'Lewa cybernoga (EMP)' : 'Prawa cybernoga (EMP)',
    value: CPRED_EMP_LEG_MOVE_PENALTY,
  }));
}

/** Odmowy, które daje wyłączony chrom — wspólne zdania dla planera, paska i serwera. */
export const CPRED_EMP_OFF_REFUSAL =
  'Ten chrom nie działa — wyłączył go impuls EMP. Wróci, gdy zejdzie status EMP.';
export const CPRED_EMP_ARM_REFUSAL =
  'Cyberręka nie działa (EMP) — nie masz wolnej ręki na tę broń, dopóki nie zejdzie status EMP.';
