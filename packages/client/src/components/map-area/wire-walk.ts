import { cpredActionBlock, ROLE_GM } from '@vtt/shared';
import type { MapRenderer } from '../../map/MapRenderer.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { requestTokenWalk } from '../../socket.js';
import { operatedFigureOf } from '../../net-operated.js';
import { zonesOnWalk } from '../../zone-ask.js';
import { useZoneAskStore } from '../../stores/zoneAskStore.js';
import { useZoneStore } from '../../stores/zoneStore.js';
import { clearNotices } from '../../notices.js';
import { isCreatureCard } from '../../creature-cards.js';
import type { MapAreaSetters } from './map-ref.js';
import { moveErrorText, noteMove } from './move-notes.js';
import { rememberWalkLearned } from './walk-learned.js';

/** Marsz po kliknięciu: zdania, zgoda serwera, pytanie o strefę, podgląd trasy. */
export function wireWalk(
  renderer: MapRenderer,
  {
    setMarchingTokenId,
    setWalkLearned,
    setWalkPreviewFor,
  }: Pick<MapAreaSetters, 'setMarchingTokenId' | 'setWalkLearned' | 'setWalkPreviewFor'>,
): void {
  // Etap 55: zdania marszu to temat `move` w kanale — nowe podmienia stare,
  // `null` (figura ruszyła, cel odwołany) zamyka.
  renderer.onWalkNote = (text, tone, fades) => {
    if (text === null) clearNotices('move');
    else noteMove(text, tone, fades);
  };
  // Klik w klamkę z daleka (20.12.2026): zaznaczony pies do niej nie idzie.
  renderer.isAnimalToken = (token) => isCreatureCard(token.characterId);
  // Etap 52: przez wroga nie przejdziesz, przez kompana i leżącego bez
  // przytomności tak — ta sama reguła co `refuseWalkThroughFigures`.
  renderer.figureBlocksPassage = (token) =>
    token.ownerId === null &&
    token.partyVision !== true &&
    cpredActionBlock(token.statuses) === null;
  // Etap 52: trasa gracza idzie do serwera przed pierwszym krokiem.
  renderer.onWalkApprove = async (tokenId, route, extra) => {
    const result = await requestTokenWalk(tokenId, route, extra);
    return result.ok ? null : moveErrorText(result.error);
  };
  // Okienko strefy (etap 70d, 66e pkt 3): klik albo marsz gracza w zauważoną
  // strefę pyta przy kursorze. Tylko własna figura gracza — MG przestawia
  // planszę, a przejęty dron stref nie odpala (70c).
  renderer.onWalkZoneAsk = ({ tokenId, goal, route, screen }) => {
    if (useAuthStore.getState().user?.role === ROLE_GM) return false;
    const token = useTokenStore.getState().tokens[tokenId];
    const current = useSceneStore.getState().effectiveScene;
    const me = useAuthStore.getState().user?.id ?? null;
    if (!token || !current || !me || token.ownerId !== me) return false;
    if (operatedFigureOf(tokenId)) return false;
    const hit = zonesOnWalk({
      zones: useZoneStore.getState().zones,
      scene: current,
      token,
      goal,
      route,
    });
    if (hit.length === 0) return false;
    const at = screen ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    useZoneAskStore.getState().open({
      zoneIds: hit.map((zone) => zone.id),
      tokenId,
      goal,
      x: at.x,
      y: at.y,
    });
    return true;
  };
  renderer.onWalkStateChange = (tokenId, previewed) => {
    setMarchingTokenId(tokenId);
    // Pierwszy marsz z narysowanej trasy to dowód, że ślady stóp są już
    // zrozumiane (#69). Od etapu 54 trasa jest tylko w turze figury, więc
    // marsz poza walką legendy nie uczy.
    if (tokenId && previewed) {
      rememberWalkLearned();
      setWalkLearned(true);
    }
  };
  renderer.onWalkPreview = setWalkPreviewFor;
}
