import { useEffect, useMemo, useState } from 'react';
import { ROLE_GM } from '@vtt/shared';
import { useAttackStore } from '../stores/attackStore.js';
import { useAuthStore } from '../stores/authStore.js';
import { useFogStore } from '../stores/fogStore.js';
import { useMapToolStore } from '../stores/mapToolStore.js';
import { useRulerStore } from '../stores/rulerStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { toggleTokenLight } from '../socket.js';
import {
  IconEye,
  IconEyeOff,
  IconLamp,
  IconPencil,
  IconRangeRings,
  IconRuler,
} from './MapIcons.js';
import { ContainerOptions } from './map-tools/ContainerOptions.js';
import { CoverOptions } from './map-tools/CoverOptions.js';
import { DrawOptions } from './map-tools/DrawOptions.js';
import { FogOptions } from './map-tools/FogOptions.js';
import { GmTools } from './map-tools/GmTools.js';
import { LayerHint } from './map-tools/LayerHint.js';
import { LightOptions } from './map-tools/LightOptions.js';
import { NetPointOptions } from './map-tools/NetPointOptions.js';
import { SpawnOptions } from './map-tools/SpawnOptions.js';
import { WallOptions } from './map-tools/WallOptions.js';
import { GuardAreaHint, ZoneOptions } from './map-tools/ZoneOptions.js';
import { useToolbarBottom } from './map-tools/useToolbarBottom.js';

/**
 * The map's own toolbar (stages 16–17b): tool selection plus the settings of
 * whichever tool is armed. It deliberately holds no game logic — every button
 * flips a store flag the renderer reads, or sends one intent.
 *
 * The buttons carry no chrome: an icon that lights up in the accent colour
 * reads faster than the same icon inside a box that also changes colour, and
 * it keeps the map underneath visible. Contrast over a bright map comes from
 * the icons' own drop shadow (see `.map-tool` in styles/10-map-combat.css), and the hit area
 * stays a comfortable square regardless of how small the glyph draws.
 */
export function MapTools() {
  const tool = useMapToolStore((s) => s.tool);
  const toggleTool = useMapToolStore((s) => s.toggleTool);
  const zoneGuard = useMapToolStore((s) => s.zoneGuard);
  const privateMode = useRulerStore((s) => s.privateMode);
  const setPrivateMode = useRulerStore((s) => s.setPrivateMode);
  const overlay = useAttackStore((s) => s.overlay);
  const setOverlay = useAttackStore((s) => s.setOverlay);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const sceneId = useSceneStore((s) => s.effectiveScene?.id ?? null);
  // Etap 46b2: pojemnik stawia się „żetonem w ręku” z rodzajem — kolejny klik
  // w mapę woła `container:create`. Rząd z rodzajami otwiera przycisk „📦”.
  const placement = useMapToolStore((s) => s.tokenPlacement);
  const [containerMenu, setContainerMenu] = useState(false);
  const armedContainer = placement?.container ?? null;
  const fogEnabled = useFogStore((s) => s.fog?.enabled ?? false);
  const visibility = useSceneStore((s) => s.effectiveScene?.visibility ?? 'open');
  const tokens = useTokenStore((s) => s.tokens);
  const setTool = useMapToolStore((s) => s.setTool);

  // Switching fog off mid-session must put the brush away too — otherwise the
  // settings row lingers next to a disabled tool button, and a stray drag
  // would store shapes nobody can see.
  // The same brush serves two masters (stage 18c): the fog of a `fog` scene and
  // the GM's override of a `dynamic` one. Only an `open` scene has nothing for
  // it to paint on, and there it goes away.
  const brushPaintsOverride = visibility === 'dynamic' && isGm;
  const brushAvailable = fogEnabled || brushPaintsOverride;
  useEffect(() => {
    if (!brushAvailable && tool === 'fog') setTool('pointer');
  }, [brushAvailable, tool, setTool]);

  const toolbarRef = useToolbarBottom();

  /**
   * Tokens on this scene that carry a lamp and whose light state this viewer is
   * allowed to see — which, for a player, is exactly the ones they control.
   */
  const myTorches = useMemo(
    () => Object.values(tokens).filter((token) => token.sceneId === sceneId && token.light != null),
    [tokens, sceneId],
  );

  return (
    <div ref={toolbarRef} className="map-tools" role="toolbar" aria-label="Narzędzia mapy">
      <button
        type="button"
        className={`map-tool${tool === 'ruler' ? ' map-tool--active' : ''}`}
        title="Linijka (M) — przeciągnij po mapie, Spacja dokłada załamanie, Esc kończy"
        aria-pressed={tool === 'ruler'}
        onClick={() => toggleTool('ruler')}
      >
        <IconRuler />
      </button>
      {isGm && (
        <button
          type="button"
          className={`map-tool${privateMode ? ' map-tool--active map-tool--warn' : ''}`}
          title={
            privateMode
              ? 'Pomiar prywatny: gracze nie widzą twojej linijki'
              : 'Pomiar widoczny dla wszystkich przy stole'
          }
          aria-pressed={privateMode}
          onClick={() => setPrivateMode(!privateMode)}
        >
          {privateMode ? <IconEyeOff /> : <IconEye />}
        </button>
      )}

      <span className="map-tools-sep" aria-hidden />
      <button
        type="button"
        className={`map-tool${tool === 'draw' ? ' map-tool--active' : ''}`}
        // Bez sceny nie ma na czym rysować — a od 11.09 gracz bez sceny **widzi
        // mapę** (tło powitalne), więc kreska bez tej blokady wyglądałaby na
        // zjedzoną przez program, nie na niemożliwą.
        title={
          sceneId
            ? 'Rysowanie (R) — przeciągnij po mapie; ustawienia poniżej'
            : 'Rysowanie — dopiero na aktywnej scenie'
        }
        aria-pressed={tool === 'draw'}
        disabled={!sceneId}
        onClick={() => toggleTool('draw')}
      >
        <IconPencil />
      </button>

      {isGm && (
        <GmTools
          brushPaintsOverride={brushPaintsOverride}
          brushAvailable={brushAvailable}
          containerMenu={containerMenu}
          setContainerMenu={setContainerMenu}
        />
      )}

      {/* The player's own torch switch. Sneaking down a corridor in the dark is
          a tactical decision, so it must not require asking the GM — and it
          belongs on the map rather than in a panel, because that is where the
          consequence shows. The GM flips the same switch from a token's menu.
          A player only ever receives `light` for tokens they control, so the
          list needs no ownership check of its own. */}
      {!isGm &&
        myTorches.map((torch) => (
          <button
            key={torch.id}
            type="button"
            className={`map-tool${torch.light?.on ? ' map-tool--active' : ''}`}
            title={torch.light?.on ? `Zgaś latarkę: ${torch.name}` : `Zapal latarkę: ${torch.name}`}
            aria-pressed={torch.light?.on ?? false}
            onClick={() => void toggleTokenLight(torch.id)}
          >
            <IconLamp />
          </button>
        ))}

      {overlay && (
        <button
          type="button"
          className="map-tool map-tool--active"
          title={`Pierścienie zasięgu: ${overlay.weaponName}${
            overlay.autofire ? ' (ogień ciągły)' : ''
          } — kliknij, by schować`}
          onClick={() => setOverlay(null)}
        >
          <IconRangeRings />
        </button>
      )}

      {tool === 'draw' && <DrawOptions />}
      {isGm && tool === 'wall' && <WallOptions />}
      {isGm && tool === 'cover' && <CoverOptions />}
      {isGm && tool === 'zone' && zoneGuard && <GuardAreaHint zoneGuard={zoneGuard} />}
      {isGm && tool === 'zone' && !zoneGuard && <ZoneOptions />}
      {isGm && tool === 'netpoint' && <NetPointOptions />}
      {isGm && (containerMenu || armedContainer) && <ContainerOptions />}
      {isGm && tool === 'spawn' && <SpawnOptions />}
      {isGm && tool === 'light' && <LightOptions />}
      {/*
        Podpowiedź kontekstowa warstwy (etap 27k) — **wewnątrz** paska, jako
        jego ostatni wiersz, a nie jako pływające pudełko nad mapą. Wypróbowane
        było i to drugie: baner nad mapą (od etapu 55 kanał komunikatów) stoi
        wyśrodkowany u góry mapy,
        a pasek jest szeroki na 38 rem, więc zdanie kładło się wprost na
        ikonach narzędzi. Tu układ zajmuje się tym sam.
      */}
      <LayerHint />
      {isGm && tool === 'fog' && <FogOptions brushPaintsOverride={brushPaintsOverride} />}
    </div>
  );
}
