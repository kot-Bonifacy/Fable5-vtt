import { useEffect } from 'react';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { myActiveCombatant, useCombatStore } from '../../stores/combatStore.js';
import { nextCombatTurn, undoSceneDelete } from '../../socket.js';
import { hudFocusTokenId, nextSteerableToken, toggleTarget } from '../../hud.js';
import { useAttackStore } from '../../stores/attackStore.js';
import { useHudStore } from '../../stores/hudStore.js';
import { disarmJump } from '../../jump.js';
import { useRulerStore } from '../../stores/rulerStore.js';
import { useDrawingStore } from '../../stores/drawingStore.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useAnimalTurnStore } from '../../stores/animalTurnStore.js';
import { useSceneSelectionStore } from '../../stores/sceneSelectionStore.js';
import { useSceneCardStore } from '../../stores/sceneCardStore.js';
import { notifyInfo, notifyRefusal } from '../../notices.js';
import { MAP_TOOL_KEYS } from '../../shortcuts.js';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import type { MapRendererRef } from './map-ref.js';
import { removeSceneObject, undoErrorText } from './scene-objects.js';

/** Klawiatura mapy: walka, narzędzia, kasowanie i drabina `Esc`. */
export function useMapKeys(rendererRef: MapRendererRef, isGm: boolean): void {
  // Keyboard: M ruler, R draw, G eraser, F fog, N note; Space drops a waypoint
  // mid-measurement, Esc puts the armed tool and the attack crosshair away.
  // Stage 16f added the combat keys — Tab for the next figure, E for the end
  // of a turn — to *this* listener rather than to one of
  // its own, so the order in which two keys claim the same press stays written
  // down in a single place.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      // A window marked `data-owns-keys` (creator and sheet, naprawa 2b) keeps
      // what is pressed on its buttons: Tab walks the window instead of cycling
      // figures, Delete does not remove the selected lamp. The mark is about
      // where the focus is, not whether a window is open — a click on the map
      // gives every key back.
      if (target?.closest('[data-owns-keys]')) return;
      const tools = useMapToolStore.getState();
      // A one-letter shortcut must not fire while a map dialog is waiting for
      // words. Focus alone is not a reliable guard: a click anywhere outside
      // the field puts it back on the body, and the next keystroke would then
      // change tools under an open editor instead of typing into it.
      // Wyłącznie karta **notatki**, nie każda karta obiektu. Otwarta karta
      // ściany czy lampy nie może zabierać klawiszy narzędzi — MG stawia lampy
      // seriami i przełącza się między warstwami z kartą na wierzchu (błąd
      // znaleziony przy oględzinach 24.08: po otwarciu karty `O` przestawało
      // przełączać na osłony i dorysowywało ścianę).
      const card = useSceneCardStore.getState();
      const typing =
        useDrawingStore.getState().textDraft !== null ||
        card.noteDraft !== null ||
        card.open?.kind === 'note';
      if (typing && event.key !== 'Escape') return;
      // Combat keys first: Tab and E are pressed every round, and neither
      // collides with a map tool. Cyfry `1`–`9` paska akcji zniknęły 11.11.2026
      // (decyzja MG: nikt ich nie używał) — broń i akcje bierze się klikiem.
      if (event.key === 'Tab') {
        // The browser's own focus ring would otherwise walk the side panel.
        event.preventDefault();
        // Cycling starts from the figure on screen, not from the steered one:
        // with the rail defaulting to the player's own token, the first Tab has
        // to move on from what they are already looking at rather than restart
        // the list from its beginning.
        const next = nextSteerableToken(hudFocusTokenId());
        rendererRef.current?.setSelection(next);
        return;
      }
      // `T` nad figurą — trwały cel prowadzonej figury (etap 50c, wzorem
      // Foundry). Litera była wolna: żadne narzędzie mapy jej nie bierze.
      if ((event.key === 't' || event.key === 'T') && !event.ctrlKey && !event.metaKey) {
        const hovered = rendererRef.current?.tokenUnderPointer() ?? null;
        if (hovered) toggleTarget(hovered);
        return;
      }
      if (event.key === 'e' || event.key === 'E') {
        // The server re-checks whose turn it is; this only refuses the press
        // that obviously belongs to somebody else, so the key is not a way to
        // step a stranger's turn.
        const combat = useCombatStore.getState().combat;
        const user = useAuthStore.getState().user;
        if (!combat) return;
        if (isGm || myActiveCombatant(combat, user?.id ?? null)) void nextCombatTurn();
        return;
      }
      // Cofanie usunięcia (27k). Przed tabelą narzędzi, bo `Ctrl+Z` nie może
      // przejść przez wyszukiwanie po samej literze — a i tak żaden klawisz
      // narzędzia nie chce modyfikatora.
      if ((event.ctrlKey || event.metaKey) && (event.key === 'z' || event.key === 'Z')) {
        const current = useSceneStore.getState().effectiveScene;
        if (!current) return;
        event.preventDefault();
        void undoSceneDelete(current.id).then((ack) => {
          if (ack.ok && ack.data) notifyInfo(ack.data.note, { topic: 'scene' });
          else notifyRefusal('scene', undoErrorText(ack.ok ? undefined : ack.error));
        });
        return;
      }
      // `Ctrl+A` — wszystkie figury, którymi ten widz może sterować (etap 35).
      // U MG jest to cała scena, u gracza wyłącznie jego własne: filtr siedzi
      // w rendererze, bo to on ma `movableTokens`, i jest dokładnie ten sam,
      // którym sieje ramka.
      if ((event.ctrlKey || event.metaKey) && (event.key === 'a' || event.key === 'A')) {
        event.preventDefault();
        rendererRef.current?.selectAllSteerable();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Kasowanie zaznaczonego obiektu scenerii (27k). `Backspace` obok
      // `Delete`, bo na laptopie bez bloku numerycznego to ten sam gest.
      // Figur to **nie** dotyczy — świadome odstępstwo od Foundry: id żetonu
      // noszą inicjatywa i runy Sieci, a klik obok niego jest rozkazem marszu.
      if (event.key === 'Delete' || event.key === 'Backspace') {
        const selected = useSceneSelectionStore.getState().selected;
        if (!selected) return;
        event.preventDefault();
        void removeSceneObject(selected);
        return;
      }
      // Narzędzia mapy idą z `MAP_TOOL_KEYS` (27f), a nie z drabinki `if`-ów:
      // tę samą tabelę czyta okno pomocy `?`, więc lista skrótów nie ma jak
      // rozjechać się z tym, co klawisze naprawdę robią.
      const binding = MAP_TOOL_KEYS.find((entry) => entry.key === event.key.toLowerCase());
      if (binding) {
        if (!binding.gmOnly || isGm) tools.toggleTool(binding.tool);
        return;
      }
      // Enter closes the wall chain being traced, the way it ends a polygon in
      // any drawing program; the last corner clicked twice does the same.
      if (event.key === 'Enter' && tools.tool === 'wall') {
        rendererRef.current?.finishWallChain();
        return;
      }
      if (event.key === ' ' && useRulerStore.getState().local) {
        event.preventDefault();
        rendererRef.current?.addRulerWaypoint();
        return;
      }
      // Escape is a ladder, not a switch (stage 16f): one rung per press, most
      // recent commitment first. „Never mind" should undo the last thing you
      // did, and a key that dropped everything at once would cost the selection
      // every time somebody meant to lower a weapon.
      if (event.key === 'Escape') {
        const renderer = rendererRef.current;
        const hud = useHudStore.getState();
        if (renderer?.isMarching()) {
          renderer.interruptWalk('Marsz przerwany.');
          return;
        }
        // Etap 52: wskazany, niepotwierdzony cel marszu schodzi pierwszy.
        if (renderer?.cancelWalkTarget()) return;
        if (useAnimalTurnStore.getState().picking) {
          useAnimalTurnStore.getState().stopPicking();
          return;
        }
        if (useAttackStore.getState().targeting) {
          useAttackStore.getState().disarm();
          return;
        }
        if (hud.form) {
          hud.setForm(null);
          return;
        }
        // Skok w ręku schodzi przed bronią: wzięło się go później.
        if (hud.jump) {
          disarmJump();
          return;
        }
        if (hud.activeWeapon) {
          hud.setActiveWeapon(null);
          return;
        }
        if (useDrawingStore.getState().textDraft) {
          useDrawingStore.getState().setTextDraft(null);
          return;
        }
        // The first Esc drops the chain being traced, the second puts the tool
        // away — otherwise one mis-click would cost the whole floor plan, and
        // an Esc that only ever cancelled would leave no way out of the tool.
        if (tools.tool === 'wall' && renderer?.cancelWallChain()) return;
        // The cover tool gets the same two-step treatment (stage 16c): the
        // first Esc drops the rectangle being dragged out, the second the tool.
        if (tools.tool === 'cover' && renderer?.cancelCoverRect()) return;
        // Szczebel z 27l: otwarta karta schodzi **przed** zaznaczeniem. Karta
        // jest ostatnią rzeczą, którą się otworzyło, a `Esc` znaczy „cofnij to,
        // co przed chwilą" — zdjęcie razem z nią obrysu kosztowałoby drugie
        // kliknięcie w ten sam kamień.
        if (useSceneCardStore.getState().open || useSceneCardStore.getState().noteDraft) {
          useSceneCardStore.getState().close();
          return;
        }
        // Szczebel z 27k: zaznaczony obiekt schodzi **przed** narzędziem.
        // Odwrotna kolejność zabierałaby warstwę razem z zaznaczeniem, więc
        // „nie ten kamień" kosztowałoby ponowne wciśnięcie klawisza narzędzia.
        if (useSceneSelectionStore.getState().selected) {
          useSceneSelectionStore.getState().select(null);
          return;
        }
        // Szczebel z 35: zaznaczenie grupowe schodzi **przed** narzędziem i
        // przed pojedynczą figurą. Sześć obwódek jest najświeższą rzeczą, którą
        // się zrobiło, a `Esc` cofa najświeższą — i zdejmowanie ich razem
        // z narzędziem kosztowałoby ponowne wejście w warstwę.
        if (useSelectionStore.getState().groupIds.length > 0) {
          useSelectionStore.getState().clearGroup();
          return;
        }
        if (tools.tool !== 'pointer') {
          tools.setTool('pointer');
          return;
        }
        // The last rung empties the rail too — same „never mind" as a right
        // click on bare map, and the only way to a blank panel on purpose.
        renderer?.setSelection(null, 'dismiss');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isGm]);
}
