import { cyberwareSpotLabel, ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import type { CyberwareInstallTarget } from '../../stores/compendiumStore.js';

/**
 * „Montaż: Prawa cyberręka — Kruk ✕" (etap 76c). Stoi nad listą i nad kartą
 * wpisu, póki trwa montaż z „+" na karcie postaci; „✕" wraca do zwykłego
 * Kompendium (montaż bez miejsca, jak przed 76c).
 */
export function InstallTargetBar({
  target,
  onClose,
}: {
  target: CyberwareInstallTarget;
  onClose: () => void;
}) {
  const name = useCharacterStore((s) => s.characters[target.characterId]?.name ?? 'postać');
  // Etap 77c: gracz tu nie montuje — kupuje do Wyposażenia, wszczepia Medyk.
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  return (
    <div className="compendium-install-target" role="status">
      <span>
        {isGm ? 'Montaż' : 'Pasuje do'}: <strong>{cyberwareSpotLabel(target.spot)}</strong> — {name}
      </span>
      <button
        type="button"
        className="small-button"
        onClick={onClose}
        title={
          isGm
            ? 'Zwykłe Kompendium — wszczep wejdzie bez wskazanego miejsca'
            : 'Zwykłe Kompendium — zdejmij filtr miejsca'
        }
        aria-label="Zakończ montaż w to miejsce"
      >
        ✕
      </button>
    </div>
  );
}
