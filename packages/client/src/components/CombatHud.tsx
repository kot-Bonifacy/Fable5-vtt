import { useEffect, useRef, useState } from 'react';
import type { CpredHotbarActionSlot, CpredHotbarVisionSlot } from '@vtt/shared';
import { CPRED_ACTION_JUMP, CPRED_ACTION_SNEAK, JUMP_COST_M, ROLE_GM } from '@vtt/shared';
import { gmSteerLocked } from '../combat-steer.js';
import { activateGroup, pickVisionMode } from '../hud.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useCombatStore } from '../stores/combatStore.js';
import { activeWeaponOf, useHudStore } from '../stores/hudStore.js';
import { ActionSlots } from './hud/ActionSlots.js';
import { CollapsedRail } from './hud/CollapsedRail.js';
import { DeviceSection } from './hud/DeviceSection.js';
import { FigureState, NoFigure } from './hud/FigureState.js';
import { useHudContext } from './hud/hud-context.js';
import { IdentityCard } from './hud/IdentityCard.js';
import { railGroups, type RailGroups } from './hud/rail-groups.js';
import { RailForm } from './hud/RailForm.js';
import { RailNotes } from './hud/RailNotes.js';
import { useWeaponInHand } from './hud/use-weapon-in-hand.js';
import { VisionBar } from './hud/VisionBar.js';
import { WeaponSection } from './hud/WeaponSection.js';
import { AnimalVoiceBar } from './HudAnimal.js';
import { AnimalControlBar } from './HudAnimalOrders.js';
import { HudEndTurn } from './HudEndTurn.js';
import { HudTipLayer } from './HudTip.js';
import { HudVehicle, useCockpitVehicle } from './HudVehicle.js';

/**
 * The combat HUD (stage 16f) — a rail down the left edge of the table.
 *
 * It answers the two questions a turn is made of without opening anything:
 * **who am I** (portrait, HP, armour, statuses, what is left of the turn) and
 * **what can I do** (weapons with their fire modes, a reload, the handful of
 * catalogue actions worth a key). Everything it offers already existed behind a
 * panel; that stage only stopped the fight from being played through panels.
 *
 * Stage 27h gave it a face. Until then it was nine identical boxes with words
 * in them — a weapon, a reload and an Action were the same rectangle, the
 * magazine was a fraction to be read, and nothing on screen moved when the
 * figure lost hit points. Now the shape of a slot says what kind of thing it is
 * (`CpredSlotIcon` from `shared`), the magazine is a gauge, and damage arrives
 * as a number that flies off the bar.
 *
 * Not a second rulebook. The slots come from `hotbarSlotsFor` in `shared` with
 * their refusals attached, the budget arrives from the server already computed,
 * and pressing a slot ends in an event that stage 14b, 14d or 16b already
 * defined. The three forms that need words or a target are the *same*
 * components the „Walka" tab renders.
 */
export function CombatHud() {
  const context = useHudContext();
  const { token, device } = context;
  const focusId = token?.id ?? null;
  const activeWeapon = useHudStore((s) => s.activeWeapon);
  const jump = useHudStore((s) => s.jump);
  const form = useHudStore((s) => s.form);
  const collapsed = useHudStore((s) => s.collapsed);
  const setCollapsed = useHudStore((s) => s.setCollapsed);
  const combat = useCombatStore((s) => s.combat);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const myId = useAuthStore((s) => s.user?.id ?? null);
  // Gracz bez żadnej własnej karty (#58) — szkic z kreatora też się liczy.
  const noCharacter = useCharacterStore(
    (s) => !isGm && !Object.values(s.characters).some((character) => character.ownerId === myId),
  );
  // Etap 83c2: figura psa, którą ten widz prowadzi (właściciel albo MG).
  const dogOf = useCharacterStore((s) => {
    const card = token?.characterId ? s.characters[token.characterId] : undefined;
    if (!card?.data.creature) return null;
    return isGm || card.ownerId === myId ? card.id : null;
  });
  // Etap 72b2: kierowca w walce na scenie pościgu dostaje grupę „Pojazd”.
  const cockpit = useCockpitVehicle(token);
  // Which weapon has its fire modes open; one at a time, and never across a
  // change of figure.
  const [openDrawer, setOpenDrawer] = useState<string | null>(null);
  useWeaponInHand(context);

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

  if (collapsed) return <CollapsedRail token={token} onOpen={() => setCollapsed(false)} />;

  const groups = railGroups(context.groups, cockpit !== null);
  const { medium, small } = groups;
  const vision =
    context.slots.find((slot): slot is CpredHotbarVisionSlot => slot.kind === 'vision') ?? null;
  const armed = activeWeaponOf(activeWeapon, focusId);
  const isArmed = (group: RailGroups['weapons'][number]) =>
    armed !== null &&
    armed.weaponRowId === group.weaponRowId &&
    armed.attachmentId === group.attachmentId;
  // Skok wzięty z paska (19.10.2026) — jego slot świeci jak broń w ręku.
  const jumping = jump !== null && jump.tokenId === token?.id;
  // Etap 79f (G6): Dopalacz skoku w parze skraca Skok — liczba z kafla.
  const jumpCostM =
    context.slots.find(
      (slot): slot is CpredHotbarActionSlot =>
        slot.kind === 'action' && slot.actionId === CPRED_ACTION_JUMP,
    )?.moveCostM ?? JUMP_COST_M;
  const aimHint =
    isGm && !gmSteerLocked(isGm, combat) ? 'Alt+klik celuje we własny token.' : undefined;

  return (
    <HudTipLayer>
      <aside ref={railRef} className="hud-rail" aria-label="Panel aktywnej postaci">
        <div className="hud-head">
          <span className="hud-head-title">{device ? 'Urządzenie' : 'Postać'}</span>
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

        {!token && <NoFigure noCharacter={noCharacter} />}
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
              hp={device ? device.hp : token.hp}
              vitals={context.vitals}
              container={token.container}
            />
            {/* Wzrok (MG 29.11.2026): zostaje i za kierownicą — nic nie kosztuje. */}
            {vision && !device && (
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

            <FigureState context={context} token={token} isGm={isGm} combat={combat} />

            {/* 03.11.2026 (MG): schowanej broni pasek nie wymienia wcale — co jest
                w rękach, a co w plecaku, mówi „Ekwipunek” karty (sekcje „Używane”
                i „Plecak”). */}
            <WeaponSection
              tokenId={token.id}
              context={context}
              groups={groups}
              isArmed={isArmed}
              armed={jumping ? null : armed}
              aimHint={aimHint}
              openDrawer={openDrawer}
              setOpenDrawer={setOpenDrawer}
            />
            {cockpit && (
              <HudVehicle
                token={token}
                vehicle={cockpit}
                turnRefusal={context.refusal}
                turn={context.turn}
              />
            )}
            {device && <DeviceSection device={device} tokenId={token.id} />}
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

            <RailNotes
              token={token}
              jumpCostM={jumping ? jumpCostM : null}
              armedOffRail={groups.weapons.some(isArmed) ? null : armed}
              refused={context.refusal !== null}
              aimHint={aimHint}
            />
            <RailForm token={token} combat={combat} combatant={context.combatant} />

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
