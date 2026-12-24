import { useEffect, useRef, useState } from 'react';
import type {
  CpredHotbarActionSlot,
  CpredHotbarSingleGroup,
  CpredHotbarVisionSlot,
  CpredHotbarWeaponGroup,
  CpredHotbarWeaponSlot,
  NetOperatedState,
} from '@vtt/shared';
import {
  CPRED_ACTION_JUMP,
  CPRED_ACTION_SNEAK,
  cpredWeaponModeSlot,
  JUMP_COST_M,
  ROLE_GM,
  tokenHpShareOf,
} from '@vtt/shared';
import { gmSteerLocked } from '../combat-steer.js';
import { activateGroup, activateSlot, pickVisionMode, takeFigure } from '../hud.js';
import { hpRingTone } from '../map/token-ring.js';
import { activateDeviceVerb, startDeviceTurn, stopDeviceTurn } from '../net-operated.js';
import { notifyInfo, notifyRefusal } from '../notices.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useCombatStore } from '../stores/combatStore.js';
import { activeWeaponOf, fireModeKey, useHudStore } from '../stores/hudStore.js';
import { useRollStore } from '../stores/rollStore.js';
import { BackupPanel } from './BackupPanel.js';
import { CombatAwarenessPanel } from './CombatAwarenessPanel.js';
import {
  GrapplePanel,
  HoldActionForm,
  StabilizeNearbyPicker,
  StabilizePicker,
} from './CombatForms.js';
import { FigureInjuries } from './FigureInjuries.js';
import { FigureSkills } from './FigureSkills.js';
import { AnimalVoiceBar } from './HudAnimal.js';
import { AnimalControlBar } from './HudAnimalOrders.js';
import { HudEndTurn, HudEndTurnCompact } from './HudEndTurn.js';
import { HudIcon } from './HudIcon.js';
import { HudTipLayer } from './HudTip.js';
import { HudVehicle, useCockpitVehicle } from './HudVehicle.js';
import { IconEye } from './MapIcons.js';
import { TurnBudget } from './TurnBudget.js';
import { ActionSlots } from './hud/ActionSlots.js';
import { DeviceMoveTile, DeviceVerbTile } from './hud/DeviceTiles.js';
import { IdentityCard } from './hud/IdentityCard.js';
import { ModeDrawer } from './hud/ModeDrawer.js';
import { StatEffectChips, StatusChips } from './hud/StatusChips.js';
import { VisionBar } from './hud/VisionBar.js';
import { aimText, WeaponTile } from './hud/WeaponTile.js';
import { useHudContext } from './hud/hud-context.js';
import { isMediumAction } from './hud/rail-groups.js';

/** Co stan aktywacji przejętego urządzenia znaczy dla gracza — jedno zdanie. */
const DEVICE_STATE_TEXT: Record<NetOperatedState, string> = {
  ready: 'pierwsza czynność: Akcja Sieciowa',
  active: 'aktywne w tej Turze',
  spent: 'czynność wykonana',
  'node-used': 'węzeł użyty w tej Turze',
  free: 'poza walką bez kosztu',
};

export function CombatHud() {
  const context = useHudContext();
  const focusId = context.token?.id ?? null;
  const activeWeapon = useHudStore((s) => s.activeWeapon);
  const jump = useHudStore((s) => s.jump);
  const form = useHudStore((s) => s.form);
  const collapsed = useHudStore((s) => s.collapsed);
  const setCollapsed = useHudStore((s) => s.setCollapsed);
  const setForm = useHudStore((s) => s.setForm);
  const combat = useCombatStore((s) => s.combat);
  const cupBusy = useRollStore((s) => s.pending !== null);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const myId = useAuthStore((s) => s.user?.id ?? null);
  // Gracz bez żadnej własnej karty (#58) — szkic z kreatora też się liczy.
  const noCharacter = useCharacterStore(
    (s) => !isGm && !Object.values(s.characters).some((character) => character.ownerId === myId),
  );

  const token = context.token;
  // Etap 83c2: figura psa, którą ten widz prowadzi (właściciel albo MG).
  const dogOf = useCharacterStore((s) => {
    const card = token?.characterId ? s.characters[token.characterId] : undefined;
    if (!card?.data.creature) return null;
    return isGm || card.ownerId === myId ? card.id : null;
  });
  // Etap 72b2: kierowca w walce na scenie pościgu dostaje grupę „Pojazd”.
  const cockpit = useCockpitVehicle(token);
  const armed = activeWeaponOf(activeWeapon, token?.id ?? null);
  // Skok wzięty z paska (19.10.2026) — jego slot świeci jak broń w ręku.
  const jumping = jump !== null && jump.tokenId === token?.id;
  // Etap 79f (G6): Dopalacz skoku w parze skraca Skok — liczba z kafla.
  const jumpCostM =
    context.slots.find(
      (slot): slot is CpredHotbarActionSlot =>
        slot.kind === 'action' && slot.actionId === CPRED_ACTION_JUMP,
    )?.moveCostM ?? JUMP_COST_M;
  const fireModes = useHudStore((s) => s.fireModes);
  const setFireMode = useHudStore((s) => s.setFireMode);
  // Which weapon has its fire modes open; one at a time, and never across a
  // change of figure.
  const [openDrawer, setOpenDrawer] = useState<string | null>(null);
  const weapons = context.groups.filter(
    (group): group is CpredHotbarWeaponGroup => group.kind === 'weapon',
  );
  // A reload is not a weapon: it is an Action that happens to name one, and
  // leaving it among the guns is what made a character with a single pistol
  // look like a character with an arsenal.
  // Wzrok ma własny rządek pod tożsamością (MG 29.11.2026), nie stoi w „Akcjach”.
  const actions = context.groups.filter(
    (group): group is CpredHotbarSingleGroup => group.kind !== 'weapon' && group.kind !== 'vision',
  );
  const vision =
    context.slots.find((slot): slot is CpredHotbarVisionSlot => slot.kind === 'vision') ?? null;

  /**
   * A freshly selected figure comes with its first weapon in hand.
   *
   * That is what makes a click on an enemy mean something without a mode: in
   * the games this HUD is modelled on you do not „equip" before shooting, you
   * click. Only the first *usable* weapon is taken — arming an empty magazine
   * would put a crosshair on a gun that cannot fire.
   *
   * Steering is the condition, not merely being on screen: the rail describes a
   * figure by default, and a panel that raised a gun the moment it opened would
   * turn „look at my character" into „aim at whatever I click next".
   */
  useEffect(() => {
    const state = useHudStore.getState();
    if (!token || !context.steering) {
      if (state.activeWeapon) state.setActiveWeapon(null);
      return;
    }
    if (state.activeWeapon?.tokenId === token.id) {
      // A weapon put away or crowded out of the hands leaves the cursor too:
      // the bar kept „W ręku: nóż" under a greyed knife after the rifle came
      // out (25.09). Only that — an empty magazine or a spent Action keeps it,
      // since the player's next move is to reload or wait, not to switch.
      const held = state.activeWeapon.slotId;
      const current = context.slots.find((entry) => entry.id === held);
      if (current && !(current.kind === 'weapon' && current.outOfHand)) return;
    }
    const slot = context.slots.find((entry) => entry.kind === 'weapon' && !entry.disabled);
    if (!slot || slot.kind !== 'weapon') {
      state.setActiveWeapon(null);
      return;
    }
    state.setActiveWeapon({
      tokenId: token.id,
      slotId: slot.id,
      weaponRowId: slot.weaponRowId,
      attachmentId: slot.attachmentId,
      mode: slot.mode,
      name: slot.modeLabel ? `${slot.label} — ${slot.modeLabel}` : slot.label,
      melee: slot.melee,
      pointTarget: slot.pointTarget,
      ...(slot.coneRangeM !== null ? { coneRangeM: slot.coneRangeM } : {}),
    });
  }, [token, context.steering, context.slots]);

  // A form belongs to the figure it was opened for; switching figures closes it,
  // and so does an open drawer of fire modes.
  useEffect(() => {
    useHudStore.getState().setForm(null);
    setOpenDrawer(null);
  }, [focusId]);

  // #60 (T8b): formularz rozwija się pod akcjami, czyli zwykle pod dolną
  // krawędzią panelu — gracz widział ucięte „Zapisz” pod kubkiem i nie wiedział,
  // że wystarczy przewinąć. Otwarty formularz sam wjeżdża w widok
  // (`scroll-margin-bottom` w CSS trzyma go nad kubkiem).
  const railRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!form) return;
    const frame = requestAnimationFrame(() => {
      railRef.current
        ?.querySelector('.hud-form')
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [form]);

  // Collapsed is a strip, not a hole: the portrait and a sliver of the health
  // bar survive, because „I do not know how hurt I am" is not a saving of space
  // anybody asked for.
  if (collapsed) {
    return (
      <aside
        className="hud-rail hud-rail--collapsed"
        aria-label="Panel aktywnej postaci (zwinięty)"
      >
        <button
          type="button"
          className="hud-collapse"
          title="Pokaż panel postaci i pasek akcji"
          aria-label="Pokaż panel postaci"
          onClick={() => setCollapsed(false)}
        >
          ▸
        </button>
        {token && (
          <span className="hud-collapsed-figure" title={token.name}>
            {token.imageUrl ? (
              <img className="hud-portrait" src={token.imageUrl} alt="" />
            ) : (
              <span className="hud-portrait hud-portrait--empty">
                {token.name.trim().charAt(0).toUpperCase() || '?'}
              </span>
            )}
            {token.hp && (
              <span
                className={`hud-collapsed-hp hud-hp--${hpRingTone(tokenHpShareOf(token.hp))}`}
                title={`Punkty Wytrzymałości: ${token.hp.current}/${token.hp.max}`}
              >
                <span
                  className="hud-collapsed-hp-fill"
                  style={{
                    height: `${
                      token.hp.max > 0
                        ? Math.max(0, Math.min(1, token.hp.current / token.hp.max)) * 100
                        : 0
                    }%`,
                  }}
                />
              </span>
            )}
          </span>
        )}
        <HudEndTurnCompact />
      </aside>
    );
  }

  // Etap 69: przeładowanie i usuwanie usterki stoją na kaflu swojej broni,
  // a nie w „Akcjach”. Klucz jest ten sam, którym `shared` skleja ich id
  // (`reload:<klucz>`, `weapon:<klucz>`); narzędzie bez kafla (nie powinno
  // się zdarzyć — filtr rąk zdejmuje je razem z bronią) zostaje małą akcją.
  const weaponKeys = new Set(weapons.map((group) => group.id.slice('weapon:'.length)));
  const toolsByWeapon = new Map<string, CpredHotbarSingleGroup[]>();
  const loose: CpredHotbarSingleGroup[] = [];
  for (const group of actions) {
    const owner = group.kind === 'action' ? null : group.id.slice(group.id.indexOf(':') + 1);
    if (owner !== null && weaponKeys.has(owner)) {
      toolsByWeapon.set(owner, [...(toolsByWeapon.get(owner) ?? []), group]);
    } else loose.push(group);
  }
  // Grupa „Pojazd” zajmuje miejsce Biegu, Skoku i Skradania — w fotelu
  // kierowcy i tak odmawiają (etap 72, punkt 5).
  const medium = cockpit ? [] : loose.filter((group) => isMediumAction(group.slot));
  const small = loose.filter((group) => !isMediumAction(group.slot));
  const isArmedGroup = (group: CpredHotbarWeaponGroup) =>
    armed !== null &&
    armed.weaponRowId === group.weaponRowId &&
    armed.attachmentId === group.attachmentId;
  // Broń w ręku, której kafla nie ma na belce, mówi o sobie zdaniem u dołu.
  const armedOffRail = armed !== null && !weapons.some(isArmedGroup);
  const gmAimHint =
    isGm && !gmSteerLocked(isGm, combat) ? 'Alt+klik celuje we własny token.' : undefined;

  return (
    <HudTipLayer>
      <aside ref={railRef} className="hud-rail" aria-label="Panel aktywnej postaci">
        <div className="hud-head">
          <span className="hud-head-title">{context.device ? 'Urządzenie' : 'Postać'}</span>
          <button
            type="button"
            className="hud-collapse"
            title="Zwiń panel"
            aria-label="Zwiń panel"
            onClick={() => setCollapsed(true)}
          >
            ◂
          </button>
        </div>

        {!token && (
          <p className="hud-empty">
            <HudIcon name="stand-up" className="hud-empty-icon" />
            <span>
              {/* #58: nowy gracz bez postaci dostawał radę o tokenie, którego nie ma. */}
              {noCharacter
                ? 'Nie masz jeszcze postaci — poproś o nią MG w zakładce „Postacie” po prawej.'
                : 'Kliknij token, którym chcesz sterować. Potem klik w podłoże prowadzi go tam (w walce cel poza zielonymi śladami kliknij drugi raz), a klik w przeciwnika celuje.'}
            </span>
          </p>
        )}

        {token && (
          <>
            {/* Whose turn it is, said where the hand already is — for the GM. The
                end-turn block at the bottom of the rail (16.10) says whose turn
                the queue is on, whatever the rail describes. */}
            {context.acting && context.isGm && <p className="hud-turn-banner">Tura tej figury</p>}

            {/* Klucz figury (17.10): bez niego pasek PW pamiętał poprzednią
                figurę i przełączenie panelu pokazywało jej różnicę („+5”)
                jak leczenie. */}
            {/* Za kierownicą w walce portret się chowa (MG 20.11, 72d2): twarz
                zastępuje kafel auta, a grupa „Pojazd” mieści się przy 900 px. */}
            <IdentityCard
              key={token.id}
              name={token.name}
              imageUrl={cockpit ? null : token.imageUrl}
              hp={context.device ? context.device.hp : token.hp}
              vitals={context.vitals}
              container={token.container}
            />
            {/* Wzrok (MG 29.11.2026): zostaje i za kierownicą — nic nie kosztuje. */}
            {vision && !context.device && (
              <VisionBar slot={vision} onPick={(option) => pickVisionMode(token.id, option.mode)} />
            )}
            {/* „Głos” psa ma tylko MG (13.12): gracz odgłosami ani gestami nie steruje. */}
            {dogOf && (
              <>
                {/* Etap 83d: „Sterowanie” i „Rozkaz” stoją nad „Głosem”. */}
                <AnimalControlBar key={`control:${dogOf}`} characterId={dogOf} tokenId={token.id} />
                {isGm && <AnimalVoiceBar key={dogOf} characterId={dogOf} />}
              </>
            )}

            <StatusChips statuses={token.statuses} />
            <StatEffectChips effects={context.statEffects} />

            {/* Etap 70b: przejęte urządzenie mówi, przez co je trzymasz i co
                zostało z aktywacji — budżetu tury nie ma, płaci netrunner. */}
            {context.device && (
              <p className="hud-device-via" data-testid="hud-device">
                <span>
                  przez: <strong>{context.device.nodeLabel}</strong>
                </span>
                <span data-device-state={context.device.state}>
                  {DEVICE_STATE_TEXT[context.device.state]}
                </span>
              </p>
            )}

            {/* Showing is not steering: the rail fills itself in with this
                figure, but the map still belongs to nobody until the user says
                so. Without this line an unmoving token after a click on the floor
                reads as a broken map rather than as „you have not picked me up". */}
            {/* Etap 50b: MG w trwającej walce nie bierze figury klikiem na mapie. */}
            {!context.steering && (
              <p
                className="hud-preview"
                title={
                  gmSteerLocked(isGm, combat)
                    ? 'Panel pokazuje figurę, ale nią nie sterujesz — w walce weź ją z portretu na pasie inicjatywy, z menu figury albo naciśnij slot.'
                    : 'Panel pokazuje figurę, ale nią nie sterujesz — kliknij ją na mapie albo naciśnij slot.'
                }
              >
                {/* Plakietka zamiast zdania (17.10, MG): „jak przejąć” mówi
                    podpowiedź wyżej, na pasku wystarczy, że to nie twoja ręka. */}
                <IconEye size={15} />
                <strong className="hud-preview-tag">Podgląd</strong>
                <span>nie sterujesz</span>
              </p>
            )}

            {context.turn && <TurnBudget budget={context.turn} variant="rail" />}
            {context.refusal && <p className="hud-refusal">{context.refusal}</p>}

            {/* Karta jest, ale nie twoja (28.08) — i to **nie** jest przypadek
                pustego paska niżej. Akcje z katalogu (Ustabilizowanie, Bieg…)
                nie potrzebują karty, więc `slots` nigdy nie jest puste i wygląda
                to jak figura, która po prostu nie ma broni. Przy oględzinach
                wyszło, że pierwsza wersja tej poprawki wisiała pod
                `slots.length === 0` i z tego powodu nie pokazywała się nigdy. */}
            {context.sheetNotMine && (
              <p className="hud-refusal">
                Ta figura ma kartę postaci, ale nie jest przypisana do ciebie — dlatego pasek nie
                zna jej broni. Poproś MG, żeby ustawił cię właścicielem karty.
              </p>
            )}

            {/* Etap 31.08: rany i Testy figury bez karty. Stoją **nad** bronią,
                bo obie odpowiadają na pytanie „w jakim ona jest stanie", a nie
                „co może zrobić" — i bo rana zabierająca Akcję tłumaczy wyszarzone
                przyciski niżej. Przy figurze z kartą, którą ten klient ma, nie
                ma ich wcale: tam jedno i drugie mieszka na karcie. Gracz widzi
                tu rany postaci kolegi z drużyny (71h2, #88) — i leczy je swoją. */}
            {context.injuries.length > 0 || (context.isGm && !token.characterId) ? (
              <FigureInjuries tokenId={token.id} injuries={context.injuries} />
            ) : null}
            {context.figureSkills.length > 0 && (
              <FigureSkills
                tokenId={token.id}
                name={token.name}
                skills={context.figureSkills}
                disabled={context.refusal}
              />
            )}

            {context.slots.length === 0 && !context.device && (
              <p className="hud-empty">
                <HudIcon name="pistol" className="hud-empty-icon" />
                <span>
                  Ten token nie ma broni ani profilu bojowego — podłącz kartę postaci albo uzupełnij
                  profil w „Edytuj…”.
                </span>
              </p>
            )}

            {weapons.length > 0 && (
              <section className="hud-group">
                <h3 className="hud-group-title">Broń</h3>
                <div className="hud-slots">
                  {weapons.map((group) => {
                    const slot = cpredWeaponModeSlot(
                      group,
                      fireModes[fireModeKey(token.id, group.id)],
                    );
                    // Armed is about the *weapon*: the tile is one box, so
                    // highlighting it per mode would leave the gun in hand
                    // looking unarmed after a switch to burst.
                    const inHand = isArmedGroup(group);
                    return (
                      <div key={group.id} className="hud-slot-stack">
                        <WeaponTile
                          slot={slot}
                          armed={inHand}
                          modeCount={group.modes.length}
                          drawerOpen={openDrawer === group.id}
                          tools={toolsByWeapon.get(group.id.slice('weapon:'.length)) ?? []}
                          onActivate={() => {
                            setOpenDrawer(null);
                            activateGroup(group, token.id);
                          }}
                          onToggleDrawer={() =>
                            setOpenDrawer((current) => (current === group.id ? null : group.id))
                          }
                          onTool={(tool) => activateGroup(tool, token.id)}
                        />
                        {openDrawer === group.id && (
                          <ModeDrawer
                            group={group}
                            current={slot.mode}
                            onPick={(picked: CpredHotbarWeaponSlot) => {
                              // Pod tym samym kluczem, pod którym kafel i klawisze
                              // czytają tryb (`group.id`) — zapis pod `weaponRowId`
                              // zostawiał na kaflu „pojedynczy” przy serii w kubku
                              // (66e, pkt 5).
                              setFireMode(token.id, group.id, picked.mode);
                              setOpenDrawer(null);
                              // Picking a mode also takes the weapon in hand: at
                              // the table „przełączam na serię" and „strzelam
                              // serią" are one sentence.
                              activateSlot(picked, token.id);
                            }}
                          />
                        )}
                        {/* „W ręku” stoi pod bronią, której dotyczy (etap 69) —
                            z celem, dystansem i PT, gdy figura ma trwały cel.
                            Przy odmowie tury bez zachęty do celowania (#63). */}
                        {inHand && armed && !jumping && (
                          <p className="hud-armed" title={gmAimHint}>
                            <span className="hud-armed-tag">
                              W ręku<span className="visually-hidden">: {armed.name}</span>
                            </span>
                            {!context.refusal && (
                              <span className="hud-armed-aim">{aimText(slot, context.target)}</span>
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {cockpit && (
              <HudVehicle
                token={token}
                vehicle={cockpit}
                turnRefusal={context.refusal}
                turn={context.turn}
              />
            )}

            {context.device && (context.device.verbs.length > 0 || context.device.move) && (
              <section className="hud-group">
                <h3 className="hud-group-title">Urządzenie</h3>
                <div className="hud-slots hud-slots--medium">
                  {context.device.move && (
                    <DeviceMoveTile
                      slot={context.device.move}
                      onActivate={() => {
                        const move = context.device!.move!;
                        takeFigure(token.id, false);
                        if (move.disabled) notifyRefusal('action', move.disabled);
                        else
                          notifyInfo('Kliknij podłoże, dokąd urządzenie ma pojechać.', {
                            title: move.label,
                            topic: 'net',
                          });
                      }}
                    />
                  )}
                  {context.device.verbs.map((slot) => (
                    <DeviceVerbTile
                      key={slot.id}
                      slot={slot}
                      onActivate={() => {
                        takeFigure(token.id, false);
                        activateDeviceVerb(token.id, slot);
                      }}
                      onHold={(holding) => {
                        if (!holding) {
                          stopDeviceTurn();
                          return;
                        }
                        takeFigure(token.id, false);
                        startDeviceTurn(token.id, slot);
                      }}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 03.11.2026 (MG): schowanej broni pasek nie wymienia wcale — co jest
                w rękach, a co w plecaku, mówi „Ekwipunek” karty (sekcje „Używane”
                i „Plecak”). */}

            {medium.length + small.length > 0 && (
              <section className="hud-group">
                <h3 className="hud-group-title">Akcje</h3>
                <ActionSlots
                  medium={medium}
                  small={small}
                  isArmed={(slot) =>
                    slot.kind === 'action' &&
                    ((jumping && slot.actionId === CPRED_ACTION_JUMP) ||
                      // Etap 61: slot trybu świeci, póki figura się skrada.
                      (token.sneaking === true && slot.actionId === CPRED_ACTION_SNEAK))
                  }
                  onActivate={(group) => activateGroup(group, token.id)}
                />
              </section>
            )}

            {token.sneaking && (
              <p className="hud-armed hud-armed--note" data-testid="hud-sneaking">
                <span className="hud-armed-mark" aria-hidden />
                <span>
                  <strong>Skradasz się</strong>
                  {typeof token.sneakDv === 'number' ? ` — wynik ${token.sneakDv}.` : '.'}
                  <span className="hud-armed-hint"> Atak i Bieg kończą tryb.</span>
                </span>
              </p>
            )}
            {jumping && (
              <p className="hud-armed hud-armed--note">
                <span className="hud-armed-mark" aria-hidden />
                <span>
                  <strong>Skok</strong> — kliknij podświetlone pole ({jumpCostM} m ruchu).
                  <span className="hud-armed-hint"> Esc albo klik obok odkłada skok.</span>
                </span>
              </p>
            )}
            {!jumping && armedOffRail && armed && (
              <p className="hud-armed hud-armed--note" title={gmAimHint}>
                <span className="hud-armed-mark" aria-hidden />
                <span>
                  W ręku: <strong>{armed.name}</strong>
                  {context.refusal ? '.' : ' — kliknij cel na mapie.'}
                </span>
              </p>
            )}

            {/* Etap 30a: jedyny formularz paska, który działa też poza walką —
                „poza walką, gdy rozpoczyna się walka albo w trakcie walki"
                (s. 146). Dlatego stoi przed blokiem, który wymaga kolejki. */}
            {form === 'awareness' && token.characterId && (
              <div className="hud-form">
                <CombatAwarenessPanel
                  characterId={token.characterId}
                  tokenId={token.id}
                  onDone={() => setForm(null)}
                />
              </div>
            )}
            {/* Etap 30c: to samo dotyczy radia — „będąc w niebezpieczeństwie"
                obejmuje też chwilę przed pierwszą inicjatywą. */}
            {form === 'backup' && token.characterId && (
              <div className="hud-form">
                <BackupPanel
                  characterId={token.characterId}
                  tokenId={token.id}
                  onDone={() => setForm(null)}
                />
              </div>
            )}

            {/* #42 (01.10): Ustabilizowanie nie czeka na walkę — ranny po starciu
                bez niego nie zaczyna naturalnego leczenia. Poza walką pacjentem
                jest każda figura na wyciągnięcie ręki, a Akcji nikt nie liczy. */}
            {form === 'stabilize' && !combat && (
              <div className="hud-form">
                <StabilizeNearbyPicker tokenId={token.id} onDone={() => setForm(null)} />
              </div>
            )}
            {form && form !== 'awareness' && form !== 'backup' && combat && context.combatant && (
              <div className="hud-form">
                {form === 'hold' && (
                  <HoldActionForm combatant={context.combatant} onDone={() => setForm(null)} />
                )}
                {form === 'stabilize' && (
                  <StabilizePicker
                    combat={combat}
                    combatant={context.combatant}
                    onDone={() => setForm(null)}
                  />
                )}
                {form === 'grapple' && (
                  <GrapplePanel
                    combat={combat}
                    combatant={context.combatant}
                    cupBusy={cupBusy}
                    startOpen
                    onDone={() => setForm(null)}
                  />
                )}
              </div>
            )}
            {form &&
              form !== 'awareness' &&
              form !== 'backup' &&
              !(form === 'stabilize' && !combat) &&
              !context.combatant && (
                <p className="hud-refusal">
                  Ta akcja wymaga trwającej walki — dodaj token do kolejki inicjatywy.
                </p>
              )}

            {/* Ściągawka ze skrótami zniknęła w 27f: pełną listę — z tymi
                czterema i całą resztą — otwiera `?` w górnym pasku. Pasek boczny
                wraca do tego, czym jest, czyli do stanu figury. */}
          </>
        )}

        {/* Stopka belki (etap 69): lewą część trzyma kubek stojący w rogu okna,
            prawą — koniec tury (16.10: jedno miejsce dla MG i graczy, działa
            bez zaznaczenia). Przyklejona do dołu, więc długa belka przewija
            się pod nią. */}
        <div className="hud-foot">
          <HudEndTurn />
        </div>
      </aside>
    </HudTipLayer>
  );
}
