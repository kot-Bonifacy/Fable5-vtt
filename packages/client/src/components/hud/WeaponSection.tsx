import { cpredWeaponModeSlot } from '@vtt/shared';
import { activateGroup, activateSlot, type HudContext } from '../../hud.js';
import { fireModeKey, useHudStore, type HudActiveWeapon } from '../../stores/hudStore.js';
import { ModeDrawer } from './ModeDrawer.js';
import type { RailGroups } from './rail-groups.js';
import { WeaponTile, aimText } from './WeaponTile.js';

/** „Broń”: kafel na broń, pod nim szuflada trybów i to, w co się celuje. */
export function WeaponSection({
  tokenId,
  context,
  groups: { weapons, tools },
  isArmed,
  armed,
  aimHint,
  openDrawer,
  setOpenDrawer,
}: {
  tokenId: string;
  context: HudContext;
  groups: RailGroups;
  isArmed: (group: RailGroups['weapons'][number]) => boolean;
  /** Broń w ręku; null także w trakcie skoku — wtedy klik wskazuje pole. */
  armed: HudActiveWeapon | null;
  aimHint: string | undefined;
  /** Która broń ma otwarte tryby ognia; jedna naraz. */
  openDrawer: string | null;
  setOpenDrawer: (groupId: string | null) => void;
}) {
  const fireModes = useHudStore((s) => s.fireModes);
  const setFireMode = useHudStore((s) => s.setFireMode);
  if (weapons.length === 0) return null;
  return (
    <section className="hud-group">
      <h3 className="hud-group-title">Broń</h3>
      <div className="hud-slots">
        {weapons.map((group) => {
          const slot = cpredWeaponModeSlot(group, fireModes[fireModeKey(tokenId, group.id)]);
          const open = openDrawer === group.id;
          // Armed is about the *weapon*: the tile is one box, so highlighting
          // it per mode would leave the gun in hand looking unarmed after a
          // switch to burst.
          const inHand = isArmed(group);
          return (
            <div key={group.id} className="hud-slot-stack">
              <WeaponTile
                slot={slot}
                armed={inHand}
                modeCount={group.modes.length}
                drawerOpen={open}
                tools={tools.get(group.id) ?? []}
                onActivate={() => {
                  setOpenDrawer(null);
                  activateGroup(group, tokenId);
                }}
                onToggleDrawer={() => setOpenDrawer(open ? null : group.id)}
                onTool={(tool) => activateGroup(tool, tokenId)}
              />
              {open && (
                <ModeDrawer
                  group={group}
                  current={slot.mode}
                  onPick={(picked) => {
                    // Pod tym samym kluczem, pod którym kafel i klawisze czytają
                    // tryb (`group.id`) — zapis pod `weaponRowId` zostawiał na
                    // kaflu „pojedynczy” przy serii w kubku (66e, pkt 5).
                    setFireMode(tokenId, group.id, picked.mode);
                    setOpenDrawer(null);
                    // Picking a mode also takes the weapon in hand: at the table
                    // „przełączam na serię" and „strzelam serią" are one sentence.
                    activateSlot(picked, tokenId);
                  }}
                />
              )}
              {/* „W ręku” stoi pod bronią, której dotyczy (etap 69) — z celem,
                  dystansem i PT, gdy figura ma trwały cel. Przy odmowie tury bez
                  zachęty do celowania (#63). */}
              {inHand && armed && (
                <p className="hud-armed" title={aimHint}>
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
  );
}
