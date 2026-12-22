import { describe, expect, it } from 'vitest';
import { blockAfter, mapSource } from './map/source-text.js';

/**
 * Strażnik kolejności znaczeń kliknięcia w mapę (sesja naprawcza 22.08).
 *
 * Błąd #8 z sesji testów walki 08.08: z gumką osłon w ręku kliknięcie kasowało
 * osłonę **i jednocześnie** wysyłało zaznaczoną figurę w marsz albo ładowało
 * kubek atakiem. Przyczyną było to, że `viewport.on('clicked')` wyliczał
 * narzędzia z ręki, a gałąź osłon (a później stref z 26f i gniazd z 26b)
 * dopisała się wyłącznie do `pointerdown`. Każde nowe narzędzie mapy powtórzy
 * ten błąd, jeśli nikt nie przypilnuje, że jest wymienione w którymś ze
 * strażników.
 *
 * Test czyta plik jako tekst — z tego samego powodu, co `shortcuts.test.ts`:
 * mapa ciągnie za sobą Pixi, canvas i pół sklepu stanu, a sprawdzane
 * jest jedno zdanie o kształcie kodu, nie zachowanie renderera.
 */

const POINTER = mapSource('MapPointer');
const TOOLS = mapSource('map-tools');
const AIM = mapSource('AimGesture');
const DRAG = mapSource('TokenDragGesture');

/** Nazwy narzędzi (`tools.cover.armed` → `cover`) plus flagi bez `.armed`. */
function toolsIn(fragment: string): Set<string> {
  const names = new Set<string>();
  for (const match of fragment.matchAll(/(?:this|tools)\.(\w+)\.armed/g)) names.add(match[1] ?? '');
  for (const flag of ['rulerMode', 'notePlacing', 'spawnPlacing']) {
    if (new RegExp(`(this|tools)\\.${flag}\\b`).test(fragment)) names.add(flag);
  }
  return names;
}

describe('kolejność znaczeń kliknięcia w mapę (błąd #8)', () => {
  const clicked = blockAfter(
    POINTER,
    'private onClick(pointer: FederatedPointerEvent, world: ScenePoint): void {',
  );
  const pointerDown = blockAfter(
    POINTER,
    'private onDown(viewport: Viewport, event: FederatedPointerEvent): void {',
  );

  it('żadne narzędzie z pointerdown nie jest pominięte w strażnikach kliknięcia', () => {
    const spent = toolsIn(blockAfter(TOOLS, 'get toolSpentThisClick(): boolean {'));
    // Pędzle (mgła, rysowanie, gumka, linijka) kończą gest na pointerup, więc
    // odmawia im dopiero strażnik w środku `clicked` — ale odmawia.
    const guarded = new Set([...spent, ...toolsIn(clicked)]);
    const armedOnPointerDown = toolsIn(pointerDown);
    expect(armedOnPointerDown.size, 'nie znalazłem gałęzi narzędzi w pointerdown').toBeGreaterThan(
      3,
    );
    expect([...armedOnPointerDown].filter((tool) => !guarded.has(tool))).toEqual([]);
  });

  it('strażnik kliknięcia wyprzedza celownik i marsz', () => {
    const guard = clicked.indexOf('if (tools.toolSpentThisClick) return;');
    expect(guard, 'strażnik zniknął albo znów jest listą z ręki').toBeGreaterThan(0);
    // Kolejność jest całą treścią poprawki: kubek (`onMapClick`) i marsz
    // (`walkTo`) muszą być **za** strażnikiem, inaczej klik znów płaci dwa razy.
    expect(clicked.indexOf('events.onMapClick?.(')).toBeGreaterThan(guard);
    expect(clicked.indexOf('this.map.walkOrder.walkTo(')).toBeGreaterThan(guard);
  });

  it('klik w mapę to tylko lewy przycisk (oględziny 50b)', () => {
    // Prawy klik w figurę otwiera menu na `pointerdown`, a puszczenie na tle
    // menu przechodziło jako `clicked` i prowadzona figura szła na tamto pole.
    const button = clicked.indexOf('.button !== 0) return;');
    expect(button, 'strażnik przycisku zniknął').toBeGreaterThan(0);
    expect(clicked.indexOf('this.map.walkOrder.walkTo(')).toBeGreaterThan(button);
    expect(clicked.indexOf('events.onMapClick?.(')).toBeGreaterThan(button);
  });

  it('pozostałe strażniki pytają o narzędzia jednym getterem', () => {
    // Cztery miejsca pytały „czy narzędzie jest w ręku" czterema listami
    // pisanymi ręcznie i trzy z nich się rozjechały. Po poprawce lista jest
    // jedna; ten test przewraca się, gdy ktoś dopisze piątą.
    for (const [source, header, question] of [
      [
        AIM,
        'aimTargetFor(node: TokenNode | null, altKey: boolean): TokenNode | null {',
        'this.map.tools.mapToolArmed',
      ],
      [
        mapSource('WalkPreview'),
        'trackWalkHover(point: ScenePoint): void {',
        'this.map.tools.mapToolArmed',
      ],
      [TOOLS, 'applyMapCursor(): void {', 'this.mapToolArmed'],
    ] as const) {
      expect(blockAfter(source, header), header).toContain(question);
    }
  });
});

describe('MG w walce prowadzi jedną figurę (etap 50b)', () => {
  it('celownik traktuje każdą inną figurę jak cudzą, gdy blokada jest włączona', () => {
    const aim = blockAfter(
      AIM,
      'aimTargetFor(node: TokenNode | null, altKey: boolean): TokenNode | null {',
    );
    // Wyjątek: NPC, którego jest tura — tego MG prowadzi z urzędu.
    expect(aim).toMatch(/const steerable =[^;]*\(!this\.steerLock \|\| this\.isTurnNpc\(node\)\);/);
  });

  it('klik bez przeciągnięcia w inną figurę tylko ją pokazuje', () => {
    // Od 83f puszczenie bez przeciągnięcia i klik spod grota idą jedną drogą.
    const click = blockAfter(
      DRAG,
      'clickFigure(node: TokenNode, globalX: number, globalY: number): void {',
    );
    const locked = click.indexOf('this.map.aim.steerLock');
    const preview = click.indexOf('this.map.events.onTokenPreview?.(node.tokenId)', locked);
    const select = click.indexOf('this.map.selection.setSelection(node.tokenId)');
    expect(preview, 'klik pod blokadą znów zaznacza').toBeGreaterThan(0);
    expect(locked).toBeGreaterThan(0);
    // Podgląd musi wyprzedzić zaznaczenie — inaczej klik zaznacza i dopiero
    // potem (albo wcale) pokazuje.
    expect(select).toBeGreaterThan(preview);
  });

  it('z bronią w ręku klik w miejscu celuje, a chwyt dalej przeciąga', () => {
    // `pointerdown` celował od razu, więc MG z bronią NPC-a w ręku nie mógł
    // przesunąć figury gracza — cel rozstrzyga się dopiero przy puszczeniu.
    const end = blockAfter(DRAG, 'endDrag(commit: boolean): void {');
    expect(end).toContain('this.clickFigure(drag.node, drag.startGlobalX, drag.startGlobalY)');
    // Od 03.11 cel idzie przez `emitTokenTarget` — pojedynczy albo wybór ze stosu.
    expect(
      blockAfter(DRAG, 'clickFigure(node: TokenNode, globalX: number, globalY: number): void {'),
    ).toContain('this.map.aim.emitTokenTarget(');
    expect(DRAG).toMatch(
      /this\.map\.aim\.aimTargetFor\(node, event\.altKey === true\) &&\s*!this\.map\.aim\.aimsOnRelease\(/,
    );
  });

  it('klik bez ruchu w grot sąsiada oddaje figurę pod nim (83f)', () => {
    // Pies przy nodze patrzy na pana: grot psa leży na środku figury pana.
    expect(DRAG).toContain('this.map.facing.grabFacingKnob(world, event.global, node)');
    const release = blockAfter(
      mapSource('FacingGesture'),
      'private readonly onRotateEnd = (): void => {',
    );
    const click = release.indexOf('this.map.tokenDrag.clickFigure(under,');
    expect(click).toBeGreaterThan(release.indexOf('if (!rotating?.moved)'));
    expect(click).toBeLessThan(release.indexOf('this.map.events.onTokenFacing?.('));
  });
});
