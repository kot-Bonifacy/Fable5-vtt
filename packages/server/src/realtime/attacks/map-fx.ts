import type {
  CpredAttackMeta,
  MapFxEffect,
  ResolvedWeapon,
  RollAttackMeta,
  ScenePoint,
} from '@vtt/shared';
import { MAP_FX_MAX_TRACERS, ammoDealsDamage, cpredWeaponFx } from '@vtt/shared';

/**
 * Rounds a burst draws on the map.
 *
 * „Seria" spends ten rounds (`CPRED_BURST_AMMO_COST`) and ten separate tracers
 * over a metre of screen are a smear, not a burst. Five reads as automatic fire
 * and still lets the eye follow the line — the same „draw what is legible, not
 * what is counted" call `MAP_FX_MAX_TRACERS` makes for suppressive fire.
 */
const CPRED_BURST_TRACERS = 5;

/**
 * What one attack looks like on the map (stage 27i).
 *
 * A translation, not a decision: everything here is read off the card the rules
 * already wrote — the verdict, where the charge went off, how wide the wedge
 * was — so the picture and the chat entry can never disagree. Which is also why
 * it takes `RollAttackMeta` rather than the raw roll: the scatter of a missed
 * grenade has already been rolled by the time the card exists, and the flash has
 * to happen where the charge landed, not where it was aimed.
 *
 * The one thing the map knows that the card does not is *the weapon's voice*,
 * and that comes from `cpredWeaponFx` — one table on top of the slot picture of
 * stage 27h, so a gun can never draw a shotgun and bang like a pistol.
 */
export function attackMapFx(
  meta: CpredAttackMeta,
  attack: RollAttackMeta,
  weapon: ResolvedWeapon | null,
  origin: ScenePoint,
  aimPoint: ScenePoint,
): MapFxEffect[] {
  const voice = cpredWeaponFx(weapon);
  const area = attack.area;

  // A spread of shot is a wedge in front of the muzzle, and the figure it was
  // aimed at only set the direction (stage 16g) — so there is no line to draw
  // and no single impact to flash.
  if (area?.shape === 'cone' && area.cone) {
    return [
      {
        kind: 'cone',
        from: area.cone.origin,
        angleDeg: area.cone.angleDeg,
        halfAngleDeg: area.cone.halfAngleDeg,
        rangeM: area.cone.rangeM,
        sound: voice.sound,
      },
    ];
  }

  // Suppressive fire beats no DV — it *sets* one (stage 16). Nobody is hit and
  // nothing lands, so it is a long spray down range and no verdict.
  const suppressive = meta.dv === null;
  const landing = area ? area.centre : aimPoint;
  const hit = attack.hit === true;
  const effects: MapFxEffect[] = [
    {
      kind: 'shot',
      style: voice.style,
      from: origin,
      to: landing,
      hit: hit && !suppressive,
      shots: suppressive ? MAP_FX_MAX_TRACERS : meta.mode === 'single' ? 1 : CPRED_BURST_TRACERS,
      sound: voice.sound,
    },
  ];

  if (area) {
    // „Ta amunicja nie zadaje obrażeń" (stage 16h): a gas or smoke round makes
    // a cloud, not a fireball. Read off the same flag the card reads when it
    // decides whether to offer a damage roll at all.
    const harmless = !ammoDealsDamage(meta.ammo);
    effects.push(
      harmless
        ? {
            kind: 'cloud',
            at: area.centre,
            sideM: meta.ammo?.smoke?.sideM ?? area.sideM,
            variant: meta.ammo?.smoke ? 'smoke' : 'gas',
            sound: 'gas',
          }
        : { kind: 'blast', at: area.centre, sideM: area.sideM, sound: 'explosion' },
    );
  }

  // A hit says so with its own impact and, a moment later, with the number the
  // damage card puts there. A miss has nothing else coming, so it says it here.
  if (!suppressive && !hit) {
    effects.push({ kind: 'float', at: landing, text: 'PUDŁO', tone: 'miss' });
  }
  return effects;
}
