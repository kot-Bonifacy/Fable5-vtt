import type { CSSProperties } from 'react';
import {
  dvForRange,
  formatMetres,
  type CpredHotbarSingleGroup,
  type CpredHotbarWeaponSlot,
} from '@vtt/shared';
import type { HudContext } from '../../hud.js';
import { HudIcon } from '../HudIcon.js';
import { useHudTip } from '../HudTip.js';
import { IconSlot, slotTip } from './hud-slots.js';

/** Rounds left, as something to glance at rather than to read. */
const MAGAZINE_PIP_LIMIT = 12;

function Magazine({ ammo }: { ammo: { current: number; max: number } }) {
  const ratio = ammo.max > 0 ? Math.max(0, Math.min(1, ammo.current / ammo.max)) : 0;
  // „Empty" and „nearly empty" are the two states worth a colour: the first is
  // a refusal waiting to happen, the second is the reason to reload *now*.
  const level = ammo.current === 0 ? 'empty' : ratio <= 0.25 ? 'low' : 'ok';
  return (
    <span className={`hud-mag hud-mag--${level}`} title={`Magazynek: ${ammo.current}/${ammo.max}`}>
      {/* A pistol's twelve rounds are countable; a rifle's thirty are not, and
          thirty dots two pixels apart would be a texture rather than a number. */}
      {ammo.max <= MAGAZINE_PIP_LIMIT ? (
        <span className="hud-mag-pips" aria-hidden>
          {Array.from({ length: ammo.max }, (_, index) => (
            <span
              key={index}
              className={`hud-mag-pip${index < ammo.current ? ' hud-mag-pip--live' : ''}`}
            />
          ))}
        </span>
      ) : (
        <span className="hud-mag-bar" aria-hidden>
          <span className="hud-mag-bar-fill" style={{ width: `${ratio * 100}%` }} />
        </span>
      )}
      <span className="hud-mag-count">
        {ammo.current}
        <span className="hud-mag-max">/{ammo.max}</span>
      </span>
    </span>
  );
}

/**
 * Ile ataków tej broni zostało w Akcji tury (etap 63a): ●● przy SS 2,
 * ● przy SS 1 i serii — zgaszona kropka to atak już wydany.
 */
function AttackPips({ attacks }: { attacks: { left: number; max: number } }) {
  const label =
    attacks.left === 0
      ? 'Ta broń nie ma już ataku w tej turze'
      : `Ataki w tej turze: ${attacks.left} z ${attacks.max}`;
  return (
    <span className="hud-attacks" title={label} aria-label={label}>
      {Array.from({ length: attacks.max }, (_, index) => (
        <span
          key={index}
          className={`hud-attacks-pip${index >= attacks.left ? ' hud-attacks-pip--spent' : ''}`}
        />
      ))}
    </span>
  );
}

/**
 * Strzałka szuflady trybów ognia — osobny przycisk, bo przycisk w przycisku
 * to nie HTML. Zwykły `title`: co robi, mówi w trzech słowach.
 */
function DrawerToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`hud-slot-drawer${open ? ' hud-slot-drawer--open' : ''}`}
      title="Tryb ognia"
      aria-label="Tryb ognia"
      aria-expanded={open}
      onClick={onToggle}
    >
      ▾
    </button>
  );
}

/**
 * Duży kafel broni w trybie, w którym stoi (etap 69).
 *
 * Bez ramki: broń rozpoznaje się po sylwetce, a tę w ręku — po czerwonej
 * plamie pod nią. Na kaflu stoją liczby, po które dotąd otwierało się kartę
 * (obrażenia, SS), a w prawym dolnym rogu to, co robi się **z tą bronią**:
 * przeładowanie, usunięcie usterki i szuflada trybów. Odmowa gasi sam kafel,
 * nie narzędzia — pusty magazynek ma zostawić „Przeładuj” zapalone.
 */
export function WeaponTile({
  slot,
  armed,
  modeCount,
  drawerOpen,
  tools,
  onActivate,
  onToggleDrawer,
  onTool,
}: {
  slot: CpredHotbarWeaponSlot;
  armed: boolean;
  modeCount: number;
  drawerOpen: boolean;
  tools: readonly CpredHotbarSingleGroup[];
  onActivate: () => void;
  onToggleDrawer: () => void;
  onTool: (group: CpredHotbarSingleGroup) => void;
}) {
  const tip = useHudTip(slotTip(slot));
  const hasDrawer = modeCount > 1;
  // Miejsce, które narzędzia zajmują w prawym dolnym rogu — linie statystyk
  // i magazynka zawijają się przed nim zamiast pod nie wjeżdżać.
  const toolsStyle = {
    '--hud-tools': `${tools.length * 2.6 + (hasDrawer ? 1.6 : 0)}rem`,
  } as CSSProperties;
  return (
    <div
      className={`hud-slot-row hud-slot--weapon${armed ? ' hud-slot--armed' : ''}`}
      style={toolsStyle}
    >
      <button
        type="button"
        className={`hud-slot hud-slot--large${slot.disabled ? ' hud-slot--refused' : ''}`}
        onClick={onActivate}
        {...tip}
      >
        <span className="hud-slot-art">
          <HudIcon name={slot.icon} className="hud-slot-icon" />
        </span>
        <span className="hud-slot-body">
          <span className="hud-slot-line">
            <span className="hud-slot-label">{slot.label}</span>
            {/* What is loaded (stage 16g): „Strzelba · Śrut" is a different
                attack from „Strzelba · Zapalająca", and the slot has to say
                which. */}
            {slot.ammoLabel && <span className="hud-chip hud-chip--ammo">{slot.ammoLabel}</span>}
          </span>
          <span className="hud-slot-line hud-slot-line--stats">
            {slot.damage && (
              <span className="hud-slot-stat" title="Obrażenia jednego trafienia">
                <strong className="hud-slot-damage">{slot.damage}</strong> obr.
              </span>
            )}
            {slot.mode === 'single' && (
              <span className="hud-slot-stat" title="Szybkostrzelność: ataki w jednej Akcji">
                SS {slot.rof}
              </span>
            )}
            {/* Only a weapon with a choice says which choice is live: on a
                pistol „pojedynczy" is not information, it is noise. */}
            {hasDrawer && <span className="hud-slot-mode">{slot.modeLabel ?? 'pojedynczy'}</span>}
            {slot.attacks && <AttackPips attacks={slot.attacks} />}
          </span>
          {(slot.ammo || slot.stock !== null) && (
            <span className="hud-slot-line hud-slot-line--mag">
              {slot.ammo && <Magazine ammo={slot.ammo} />}
              {/* Etap 46c: zapas w ekwipunku — null u karty „bez dna”. */}
              {slot.stock !== null && (
                <span
                  className={`hud-stock${slot.stock === 0 ? ' hud-stock--empty' : ''}`}
                  title={`Zapas w ekwipunku: ${slot.stock}`}
                >
                  zapas {slot.stock}
                </span>
              )}
            </span>
          )}
        </span>
      </button>
      {(tools.length > 0 || hasDrawer) && (
        <span className="hud-slot-tools">
          {tools.map((group) => (
            <IconSlot
              key={group.id}
              slot={group.slot}
              armed={false}
              tool
              onActivate={() => onTool(group)}
            />
          ))}
          {hasDrawer && <DrawerToggle open={drawerOpen} onToggle={onToggleDrawer} />}
        </span>
      )}
    </div>
  );
}

/**
 * Co kafel broni w ręku mówi o strzale, zanim padnie (etap 69): figura ma
 * trwały cel — jego nazwa, dystans i PT z tabeli zasięgu; inaczej, gdzie
 * kliknąć. PT nie liczy osłon ani Celowania — te dokłada okno przy celu.
 */
export function aimText(slot: CpredHotbarWeaponSlot, target: HudContext['target']): string {
  if (!target) return slot.pointTarget ? 'kliknij pole na mapie' : 'kliknij cel na mapie';
  const parts = [target.name, formatMetres(target.metres)];
  if (slot.rangeDv) {
    const dv = dvForRange(slot.rangeDv, target.metres);
    parts.push(dv === null ? 'poza zasięgiem' : `PT ${dv}`);
  }
  return parts.join(' · ');
}
