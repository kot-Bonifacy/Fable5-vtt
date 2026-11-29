import { describe, expect, it } from 'vitest';
import {
  chaseBodyContains,
  chaseFrameTempo,
  chaseLimitMove,
  chaseOffscreen,
  chaseRoadsideStep,
  chaseShiftAlong,
  chaseRoadSpanPx,
  chaseScrollSpeed,
  clampChaseVehicle,
  defaultChaseDirection,
  sanitizeChasePatch,
  seatAtPoint,
  seatedTokenPosition,
  vehicleExitCentres,
  vehicleSeatCentre,
  type ChaseBody,
  chaseBodyNearestPoint,
  vehicleSideFacing,
  vehiclePlainShot,
} from './chase.js';
import { sanitizeScenePatch } from './scenes.js';

const CAR: ChaseBody = { widthSq: 3, lengthSq: 5, layout: 'car-4' };
const SCENE = { width: 2400, height: 1800, gridSizePx: 100, gridOffsetX: 0, gridOffsetY: 0 };

describe('vehicleSeatCentre', () => {
  it('stawia kierowcę z przodu po lewej burcie auta jadącego w górę', () => {
    const seat = vehicleSeatCentre({ x: 1000, y: 1000 }, CAR, 0, 'up', 100);
    // x: (0,3 − 0,5) × 300 = −60, y: (0,38 − 0,5) × 500 = −60
    expect(seat).toEqual({ x: 940, y: 940 });
  });

  it('obraca układ z kierunkiem jazdy — w prawo kierowca jest u góry z przodu', () => {
    const seat = vehicleSeatCentre({ x: 1000, y: 1000 }, CAR, 0, 'right', 100)!;
    expect(seat.x).toBeCloseTo(1060);
    expect(seat.y).toBeCloseTo(940);
  });

  it('w dół i w lewo lustrzanie do góry i prawa', () => {
    const down = vehicleSeatCentre({ x: 0, y: 0 }, CAR, 0, 'down', 100)!;
    const left = vehicleSeatCentre({ x: 0, y: 0 }, CAR, 0, 'left', 100)!;
    expect(down.x).toBeCloseTo(60);
    expect(down.y).toBeCloseTo(60);
    expect(left.x).toBeCloseTo(-60);
    expect(left.y).toBeCloseTo(60);
  });

  it('fotel spoza układu to null', () => {
    expect(vehicleSeatCentre({ x: 0, y: 0 }, CAR, 4, 'up', 100)).toBeNull();
  });

  it('figura w fotelu stoi rogiem pół boku od środka fotela', () => {
    expect(seatedTokenPosition({ x: 940, y: 940 }, 1, 100)).toEqual({ x: 890, y: 890 });
  });
});

describe('vehicleExitCentres', () => {
  it('kierowca auta jadącego w prawo wysiada najpierw nad lewą burtą, na wysokości fotela', () => {
    const spots = vehicleExitCentres({ x: 1000, y: 1000 }, CAR, 0, 'right', 100, 1);
    // pół szerokości bryły (150) + pół figury (50) nad środkiem
    expect(spots[0]!.x).toBeCloseTo(1060);
    expect(spots[0]!.y).toBeCloseTo(800);
    expect(spots[1]!.y).toBeCloseTo(1200);
    // potem za tyłem (w lewo) i przed przodem
    expect(spots[2]!.x).toBeCloseTo(700);
    expect(spots[3]!.x).toBeCloseTo(1300);
  });

  it('pasażer z prawej burty auta jadącego w górę wysiada w prawo', () => {
    const spots = vehicleExitCentres({ x: 1000, y: 1000 }, CAR, 1, 'up', 100, 1);
    expect(spots[0]!.x).toBeCloseTo(1200);
    expect(spots[2]!.y).toBeCloseTo(1300);
  });

  it('fotel spoza układu nie ma miejsc', () => {
    expect(vehicleExitCentres({ x: 0, y: 0 }, CAR, 9, 'up', 100, 1)).toEqual([]);
  });
});

describe('seatAtPoint', () => {
  it('trafia fotel w promieniu pół kratki i nic poza nim', () => {
    const centre = { x: 1000, y: 1000 };
    expect(seatAtPoint(centre, CAR, 'right', 100, { x: 1070, y: 935 })).toBe(0);
    expect(seatAtPoint(centre, CAR, 'right', 100, { x: 1000, y: 1000 })).toBeNull();
  });
});

describe('pas jezdni', () => {
  it('bez pasa auto ma całą scenę, przycięte do bryły', () => {
    const at = clampChaseVehicle({ x: 10, y: 10 }, CAR, { direction: 'right', road: null }, SCENE);
    // Jazda w prawo: wzdłuż (x) pół długości 250, w poprzek (y) pół szerokości 150.
    expect(at).toEqual({ x: 250, y: 150 });
  });

  it('w poprzek trzyma auto w pasie, wzdłuż — na scenie', () => {
    const settings = { direction: 'right' as const, road: { from: 6, to: 12 } };
    expect(chaseRoadSpanPx(settings, SCENE)).toEqual({ from: 600, to: 1200 });
    expect(clampChaseVehicle({ x: 5000, y: 100 }, CAR, settings, SCENE)).toEqual({
      x: 2150,
      y: 750,
    });
    expect(clampChaseVehicle({ x: 900, y: 1700 }, CAR, settings, SCENE)).toEqual({
      x: 900,
      y: 1050,
    });
  });

  it('pas w pionie liczy kolumny; za wąski stawia auto na środku pasa', () => {
    const settings = { direction: 'up' as const, road: { from: 4, to: 6 } };
    expect(clampChaseVehicle({ x: 0, y: 900 }, CAR, settings, SCENE)).toEqual({ x: 500, y: 900 });
  });

  it('bryła zawiera punkt po obrocie', () => {
    expect(chaseBodyContains({ x: 0, y: 0 }, CAR, 'right', 100, { x: 240, y: 0 })).toBe(true);
    expect(chaseBodyContains({ x: 0, y: 0 }, CAR, 'up', 100, { x: 240, y: 0 })).toBe(false);
  });
});

describe('ustawienia pościgu', () => {
  it('kierunek z proporcji tła', () => {
    expect(defaultChaseDirection(2400, 1800)).toBe('left');
    expect(defaultChaseDirection(1000, 3000)).toBe('up');
  });

  it('bieżnia jedzie tempo / 2 kratek na rundę', () => {
    expect(chaseScrollSpeed(40, 100)).toBeCloseTo((20 * 100) / 3);
    expect(chaseScrollSpeed(-5, 100)).toBe(0);
  });

  it('łata odrzuca złe pola i przycina tempo', () => {
    expect(
      sanitizeChasePatch({
        direction: 'diagonal',
        tempo: 999,
        running: false,
        road: { from: 5, to: 3 },
      }),
    ).toEqual({ tempo: 200, running: false });
    expect(sanitizeChasePatch({ road: null })).toEqual({ road: null });
    // Etap 72f1: liczba pasów MG (przycięta), powrót „z drogi” i rola drużyny.
    expect(sanitizeChasePatch({ lanes: 4.4, role: 'flee' })).toEqual({
      lanes: 4,
      lanesFromRoad: false,
      role: 'flee',
    });
    expect(sanitizeChasePatch({ lanes: 40 })).toEqual({ lanes: 8, lanesFromRoad: false });
    expect(sanitizeChasePatch({ lanesFromRoad: true, role: 'chase' })).toEqual({
      lanesFromRoad: true,
    });
    expect(sanitizeChasePatch({ lanesFromRoad: false, lanes: 'x' })).toEqual({});
    expect(sanitizeChasePatch({ road: { from: 2, to: 8 } })).toEqual({ road: { from: 2, to: 8 } });
  });

  it('łata sceny niesie rodzaj i ustawienia pościgu', () => {
    expect(sanitizeScenePatch({ kind: 'chase', chase: { direction: 'left' } })).toEqual({
      kind: 'chase',
      chase: { direction: 'left' },
    });
    expect(sanitizeScenePatch({ kind: 'boat' })).toEqual({});
  });
});

describe('jazda w pościgu (65c)', () => {
  it('przesuwa środek wzdłuż kierunku jazdy', () => {
    expect(chaseShiftAlong({ x: 500, y: 500 }, 'right', -2, 100)).toEqual({ x: 300, y: 500 });
    expect(chaseShiftAlong({ x: 500, y: 500 }, 'up', 3, 100)).toEqual({ x: 500, y: 200 });
  });

  it('odpada dopiero bryła cała za krawędzią: w tyle albo ucieka', () => {
    expect(chaseOffscreen({ x: -240, y: 900 }, CAR, 'right', SCENE)).toBeNull();
    expect(chaseOffscreen({ x: -250, y: 900 }, CAR, 'right', SCENE)).toBe('behind');
    expect(chaseOffscreen({ x: 2650, y: 900 }, CAR, 'right', SCENE)).toBe('escaped');
    expect(chaseOffscreen({ x: 1200, y: 2050 }, CAR, 'up', SCENE)).toBe('behind');
  });

  it('pieszy i dym jadą z drogą w tył kadru, a za tylną krawędzią stają (28.11, MG)', () => {
    // Jazda w lewo: tył kadru to prawa krawędź (x = 2400).
    expect(chaseRoadsideStep({ x: 1000, y: 900 }, 1, 'left', -10, SCENE)).toEqual({
      centre: { x: 2000, y: 900 },
      behind: false,
    });
    // Cały kwadrat za krawędzią dopiero, gdy jego przód ją minie.
    expect(chaseRoadsideStep({ x: 2000, y: 900 }, 1, 'left', -4, SCENE)).toEqual({
      centre: { x: 2400, y: 900 },
      behind: false,
    });
    expect(chaseRoadsideStep({ x: 2000, y: 900 }, 1, 'left', -5, SCENE)).toEqual({
      centre: { x: 2500, y: 900 },
      behind: true,
    });
    // Duża chmura (10 kratek) wyjeżdża później niż figura.
    expect(chaseRoadsideStep({ x: 2000, y: 900 }, 10, 'left', -5, SCENE)?.behind).toBe(false);
    // Już za krawędzią — nie jedzie dalej.
    expect(chaseRoadsideStep({ x: 2500, y: 900 }, 1, 'left', -5, SCENE)).toBeNull();
    // Jazda w górę: tył kadru to dolna krawędź.
    expect(chaseRoadsideStep({ x: 500, y: 1000 }, 2, 'up', -3, SCENE)).toEqual({
      centre: { x: 500, y: 1300 },
      behind: false,
    });
  });

  it('rama jedzie z autem drużyny: stojące zatrzymuje drogę (decyzja MG z 05.11)', () => {
    const party = { status: 'racing' as const, party: true, control: 'driver' as const };
    const npc = { status: 'racing' as const, party: false, control: 'driver' as const };
    // Bez auta drużyny w kadrze droga stoi, choćby NPC jechał (24.11, MG).
    expect(chaseFrameTempo(40, [{ ...npc, speed: 0, control: 'none' }])).toBe(0);
    expect(chaseFrameTempo(40, [{ ...npc, speed: 40 }])).toBe(0);
    // Auto drużyny z kierowcą — tempo sceny, nawet wolniejsze od tempa.
    expect(
      chaseFrameTempo(40, [
        { ...party, speed: 20 },
        { ...npc, speed: 40 },
      ]),
    ).toBe(40);
    // Auto drużyny bez kierowcy stoi — droga stoi.
    expect(chaseFrameTempo(40, [{ ...party, speed: 0, control: 'none' }])).toBe(0);
    // …toczy się — droga zwalnia razem z nim, najwyżej do tempa.
    expect(chaseFrameTempo(40, [{ ...party, speed: 20, control: 'none' }])).toBe(20);
    // Wrak drużyny w kadrze też stoi; auto za krawędzią się nie liczy.
    expect(chaseFrameTempo(40, [{ ...party, status: 'wrecked', speed: 0 }])).toBe(0);
    expect(chaseFrameTempo(40, [{ ...party, status: 'behind', speed: 0, control: 'none' }])).toBe(
      0,
    );
    // Dwa auta drużyny: wystarczy, że jedno jedzie z kierowcą.
    expect(
      chaseFrameTempo(40, [
        { ...party, speed: 0, control: 'none' },
        { ...party, speed: 40 },
      ]),
    ).toBe(40);
  });

  it('przycina przeciągnięcie do budżetu w linii prostej', () => {
    expect(chaseLimitMove({ x: 0, y: 0 }, { x: 300, y: 400 }, 250)).toEqual({ x: 150, y: 200 });
    expect(chaseLimitMove({ x: 0, y: 0 }, { x: 30, y: 40 }, 250)).toEqual({ x: 30, y: 40 });
  });
});

describe('burty auta i punkt celowania (etap 65d1)', () => {
  const body = { widthSq: 3, lengthSq: 5 };
  const centre = { x: 500, y: 300 };

  it('burta zwrócona do strzelca liczy się względem kierunku jazdy', () => {
    // Jazda w prawo: przód w prawo, lewa burta (kierowca) u góry.
    expect(vehicleSideFacing(centre, body, 'right', { x: 900, y: 310 })).toBe('front');
    expect(vehicleSideFacing(centre, body, 'right', { x: 100, y: 280 })).toBe('rear');
    expect(vehicleSideFacing(centre, body, 'right', { x: 520, y: 100 })).toBe('left');
    expect(vehicleSideFacing(centre, body, 'right', { x: 480, y: 600 })).toBe('right');
    // Jazda w górę: lewa burta po lewej stronie ekranu.
    expect(vehicleSideFacing(centre, body, 'up', { x: 100, y: 300 })).toBe('left');
    expect(vehicleSideFacing(centre, body, 'up', { x: 500, y: 0 })).toBe('front');
  });

  it('strzał w auto celuje w najbliższy punkt bryły', () => {
    // 5 × 3 kratki po 50 px, w prawo: połowy 125 × 75.
    expect(chaseBodyNearestPoint(centre, body, 'right', 50, { x: 900, y: 300 })).toEqual({
      x: 625,
      y: 300,
    });
    expect(chaseBodyNearestPoint(centre, body, 'right', 50, { x: 0, y: 0 })).toEqual({
      x: 375,
      y: 225,
    });
  });
});

describe('vehiclePlainShot — strzał w auto „Bez celowania” (29.11.2026)', () => {
  // Auto 3 × 5 kratek jedzie w prawo, środek (1000, 1000); strzelec z prawej burty (pod autem).
  const pane = { hp: 10, max: 10 };
  const glass = { front: pane, rear: pane, left: pane, right: pane };
  const car = { x: 1000, y: 1000, widthSq: 3, lengthSq: 5, windows: null };
  const shooter = { x: 1000, y: 1600 };
  const driver = { tokenId: 'driver', seat: 0, centre: { x: 1060, y: 940 } };
  const back = { tokenId: 'back', seat: 3, centre: { x: 900, y: 1060 } };

  it('puste auto — kadłub', () => {
    expect(vehiclePlainShot(car, [], 'right', shooter, { x: 1000, y: 1000 })).toEqual({
      kind: 'hull',
    });
  });

  it('bez szyb kuloodpornych — figura najbliżej kliknięcia', () => {
    const occupants = [driver, back];
    expect(vehiclePlainShot(car, occupants, 'right', shooter, { x: 1100, y: 950 })).toEqual({
      kind: 'occupant',
      tokenId: 'driver',
    });
    expect(vehiclePlainShot(car, occupants, 'right', shooter, { x: 850, y: 1080 })).toEqual({
      kind: 'occupant',
      tokenId: 'back',
    });
  });

  it('szyby kuloodporne — szyba burty zwróconej do strzelca', () => {
    const armoured = { ...car, windows: glass };
    expect(vehiclePlainShot(armoured, [driver], 'right', shooter, driver.centre)).toEqual({
      kind: 'window',
      side: 'right',
    });
  });

  it('wybita szyba tej burty — figura za nią', () => {
    const broken = { ...car, windows: { ...glass, right: { hp: 0, max: 10 } } };
    expect(vehiclePlainShot(broken, [driver], 'right', shooter, driver.centre)).toEqual({
      kind: 'occupant',
      tokenId: 'driver',
    });
  });

  it('fotel bez osłony szyb (motocykl) — figura, nie szyba', () => {
    const bike = { ...car, windows: glass, unglazedSeats: [0, 1] };
    expect(vehiclePlainShot(bike, [driver], 'right', shooter, driver.centre)).toEqual({
      kind: 'occupant',
      tokenId: 'driver',
    });
    expect(vehiclePlainShot(bike, [back], 'right', shooter, back.centre)).toEqual({
      kind: 'window',
      side: 'right',
    });
  });

  it('puste auto z szybami — dalej kadłub', () => {
    expect(
      vehiclePlainShot({ ...car, windows: glass }, [], 'right', shooter, { x: 1000, y: 1000 }),
    ).toEqual({ kind: 'hull' });
  });
});
