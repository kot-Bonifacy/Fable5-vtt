import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { TokenContainerView } from '@vtt/shared';
import {
  CONTAINER_LOCK_LABELS,
  CPRED_WOUND_LABELS,
  tokenHpShareOf,
  woundStateFromHp,
} from '@vtt/shared';
import type { HudVitals } from '../../hud.js';
import { hpRingTone } from '../../map/token-ring.js';
import { usePortraitFrameStyle } from '../../portrait-banner.js';

/**
 * „28 / 35" plus the bar, coloured by the wound state the rules name.
 *
 * Two things were added in 27h, and both exist to make a hit *visible*. The
 * notch is the Seriously Wounded threshold — half the maximum, rounded up
 * (`seriousWoundThreshold`), computed here from the maximum alone because that
 * is all a token carries; crossing it is the moment every check turns −2.
 * The number that flies off is the change itself: at the table the bar moving
 * by four pixels is not something anybody notices in the middle of a turn.
 *
 * Od etapu 69 belka jest pociągnięciem pędzla pod imieniem, a liczba stoi za
 * nią — na papierze, bez czarnego obrysu, którego wymagało wypełnienie.
 */
function HealthBar({ hp }: { hp: { current: number; max: number } }) {
  const state = woundStateFromHp(hp.current, hp.max);
  // Colour from the map ring's thresholds (17.10), the label from the rung.
  const tone = hpRingTone(tokenHpShareOf(hp));
  const ratio = hp.max > 0 ? Math.max(0, Math.min(1, hp.current / hp.max)) : 0;
  const threshold = hp.max > 0 ? Math.ceil(hp.max / 2) / hp.max : 0;
  const [delta, setDelta] = useState<{ value: number; id: number } | null>(null);
  const previous = useRef(hp.current);

  useEffect(() => {
    const change = hp.current - previous.current;
    previous.current = hp.current;
    if (change === 0) return;
    // Keyed by a counter rather than by the value: two hits for the same six
    // points in a row have to restart the animation, and an identical key
    // would leave the first number hanging where it was.
    const id = Date.now();
    setDelta({ value: change, id });
    const timer = window.setTimeout(() => {
      setDelta((current) => (current?.id === id ? null : current));
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [hp.current]);

  return (
    <div
      className={`hud-hp hud-hp--${tone}`}
      title={`Punkty Wytrzymałości: ${hp.current}/${hp.max} · ${CPRED_WOUND_LABELS[state]}`}
    >
      <span className="hud-hp-label">PW</span>
      <span className="hud-hp-track">
        <span className="hud-hp-fill" style={{ width: `${ratio * 100}%` }} />
        {/* The rung stage 15 judges on, drawn where it actually falls. */}
        <span className="hud-hp-notch" style={{ left: `${threshold * 100}%` }} />
      </span>
      <span className="hud-hp-value">
        {hp.current}
        <span className="hud-hp-max">/{hp.max}</span>
      </span>
      {delta && (
        <span
          key={delta.id}
          className={`hud-hp-delta${delta.value > 0 ? ' hud-hp-delta--heal' : ''}`}
          aria-live="polite"
        >
          {delta.value > 0 ? `+${delta.value}` : delta.value}
        </span>
      )}
    </div>
  );
}

/**
 * Kadr portretu w banerze (zlecenie MG, 25.09): własny kadr banera, jeśli
 * właściciel go ustawił, inaczej kadr żetonu przeniesiony na baner, a portret
 * bez żadnego kadru — od góry grafiki (`portraitBannerFor`). Portret spoza puli
 * zostaje przy `object-position` z CSS.
 */
function useBannerCrop(imageUrl: string | null): CSSProperties | null {
  return usePortraitFrameStyle(imageUrl);
}

/** Portrait, name, role and the three numbers a fight is fought with. */
export function IdentityCard({
  name,
  imageUrl,
  hp,
  vitals,
  container,
}: {
  name: string;
  imageUrl: string | null;
  hp: { current: number; max: number } | null | undefined;
  vitals: HudVitals | null;
  /** Pojemnik (46b2) nie ma PW — pod nazwą stoi stan zamka. */
  container?: TokenContainerView | undefined;
}) {
  // Etap 69: portret bez ramki — dół obrazu rozpływa się w papier, a imię
  // stoi na tym przejściu. Podpis jest **obok** ramki, nie w niej: maska,
  // która gasi obraz, zgasiłaby też litery.
  const banner = useBannerCrop(imageUrl);
  // Imię jest największym napisem belki; długie schodzi o stopień, zamiast
  // kończyć się wielokropkiem po ośmiu literach.
  const length = name.trim().length;
  const nameSize =
    length > 16 ? ' hud-card-name--longer' : length > 8 ? ' hud-card-name--long' : '';
  return (
    <div className={`hud-card${imageUrl ? '' : ' hud-card--no-portrait'}`}>
      <span className="hud-portrait-frame">
        {imageUrl ? (
          <img
            className={`hud-portrait${banner ? ' hud-portrait--cropped' : ''}`}
            src={imageUrl}
            alt=""
            {...(banner ? { style: banner } : {})}
          />
        ) : (
          <span className="hud-portrait hud-portrait--empty">
            {name.trim().charAt(0).toUpperCase() || '?'}
          </span>
        )}
      </span>
      <span className="hud-portrait-caption">
        <span className="hud-card-title">
          <span className={`hud-card-name${nameSize}`} title={name}>
            {name}
          </span>
          {vitals?.roleName && <span className="hud-card-role">{vitals.roleName}</span>}
        </span>
        {/* HP is redacted by the server (stage 05): a token whose points this
            viewer may not see arrives without them, so „no bar" is the honest
            rendering rather than a hidden one. */}
        {hp ? (
          <HealthBar hp={hp} />
        ) : (
          <span className="hud-hp-none">
            {container ? CONTAINER_LOCK_LABELS[container.lock] : 'PW ukryte'}
          </span>
        )}
      </span>
      {vitals && <Vitals vitals={vitals} />}
    </div>
  );
}

/**
 * SP · RUCH · EMP — the numbers that decide a fight and never used to show.
 * Od etapu 69 liczba ze słowem zamiast ikony w ramce: trzy sylwetki obok
 * siebie trzeba było znać, a „4 RUCH” się czyta.
 */
function Vitals({ vitals }: { vitals: HudVitals }) {
  const armor = vitals.armor;
  return (
    <div className="hud-vitals">
      {armor && (
        <span
          className="hud-vital"
          title={`Pancerz: korpus ${armor.body} SP, głowa ${armor.head} SP`}
        >
          <span className="hud-vital-value">
            {armor.body === armor.head ? armor.body : `${armor.body}/${armor.head}`}
          </span>
          <span className="hud-vital-label">Pancerz</span>
        </span>
      )}
      {vitals.move && (
        <span
          className="hud-vital"
          title={
            vitals.move.note
              ? `RUCH ${vitals.move.points} — ${vitals.move.metres} m na Akcję Ruchu (${vitals.move.note})`
              : `RUCH ${vitals.move.points} — ${vitals.move.metres} m na Akcję Ruchu`
          }
        >
          <span className="hud-vital-value">{vitals.move.points}</span>
          {vitals.move.note && <span className="hud-vital-flag">!</span>}
          <span className="hud-vital-label">Ruch</span>
        </span>
      )}
      {vitals.emp && (
        <span
          className="hud-vital"
          title={`EMP z bieżącego Człowieczeństwa: ${vitals.emp.current} (maksimum ${vitals.emp.max})`}
        >
          <span className="hud-vital-value">{vitals.emp.current}</span>
          <span className="hud-vital-label">Emp</span>
        </span>
      )}
    </div>
  );
}
