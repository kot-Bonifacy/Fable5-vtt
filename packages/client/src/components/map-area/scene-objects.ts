import {
  drawingBounds,
  sceneObjectAccusative,
  type SceneObjectRef,
  type SceneObjectShape,
  translateDrawingShape,
} from '@vtt/shared';
import {
  deleteCover,
  deleteDrawing,
  deleteLight,
  deleteNote,
  deleteWall,
  deleteZone,
  removeNetAccessPoint,
  updateCover,
  updateDrawing,
  updateLight,
  updateNetAccessPoint,
  updateNote,
  updateWall,
  updateZone,
} from '../../socket.js';
import { useDrawingStore } from '../../stores/drawingStore.js';
import { sameSceneObject, useSceneSelectionStore } from '../../stores/sceneSelectionStore.js';
import { useSceneCardStore } from '../../stores/sceneCardStore.js';
import {
  coverErrorText,
  drawingErrorText,
  lightErrorText,
  wallErrorText,
} from '../../mapErrors.js';
import { netErrorText } from '../../netErrors.js';
import { clearNotices, notifyInfo, notifyRefusal } from '../../notices.js';

/** Odmowa `scene:undo` — bufor jest w pamięci serwera, więc bywa po prostu pusty. */
export function undoErrorText(code: string | undefined): string {
  switch (code) {
    case 'NOTHING_TO_UNDO':
      return 'Nie ma czego cofnąć na tej scenie.';
    case 'UNDO_FAILED':
      return 'Nie udało się przywrócić — obiekt nie mieści się już na tej scenie.';
    case 'SCENE_NOT_VIEWED':
      return 'Cofać można tylko na oglądanej scenie.';
    default:
      return `Nie udało się cofnąć: ${code ?? 'nieznany błąd'}.`;
  }
}

/**
 * Kasowanie zaznaczonego obiektu scenerii (etap 27k) — jedna droga na siedem
 * rodzajów naraz.
 *
 * Do 27k każdy rodzaj miał własną gramatykę i własne miejsce w kodzie; ta
 * funkcja jest tym, co je zastąpiło. **Każda ścieżka sprawdza `ack`** i mówi
 * zdaniem, gdy się nie udało — trzy gumki (`deleteWall`, `deleteLight`,
 * `removeNetAccessPoint`) tego nie robiły i chybiony klik nie tłumaczył
 * niczego, co było jednym z trzech błędów zamykanych w tym etapie.
 */
async function deleteSceneObject(ref: SceneObjectRef): Promise<boolean> {
  const numeric = Number(ref.id);
  // `switch` zamiast drabinki warunków, bo TypeScript wymusza na nim komplet:
  // ósmy rodzaj dopisany do `SCENE_OBJECT_KINDS` nie skompiluje się, dopóki nie
  // dostanie tutaj swojej drogi. To jest cały mechanizm „jedna gramatyka".
  const request = ((): Promise<{ ok: boolean; error?: string }> => {
    switch (ref.kind) {
      case 'wall':
        return deleteWall(numeric);
      case 'cover':
        return deleteCover(numeric);
      case 'zone':
        return deleteZone(numeric);
      case 'light':
        return deleteLight(numeric);
      case 'netpoint':
        return removeNetAccessPoint(numeric);
      case 'note':
        return deleteNote(String(ref.id));
      case 'drawing':
        return deleteDrawing(numeric);
    }
  })();
  const ack = await request;
  if (ack.ok) {
    notifyInfo(`Usunięto ${sceneObjectAccusative(ref.kind)} — Ctrl+Z cofa.`, { topic: 'scene' });
    return true;
  }
  notifyRefusal('scene', sceneDeleteErrorText(ref.kind, ack.error));
  return false;
}

/**
 * Zapis przesunięcia albo przeskalowania obiektu (etap 27l).
 *
 * `switch` po rodzaju, jak przy kasowaniu, i z tego samego powodu: kompilator
 * pilnuje kompletu, więc ósmy rodzaj obiektu nie skompiluje się, dopóki nie
 * dostanie tu swojej drogi. Niedopasowany kształt (prostokąt tam, gdzie
 * powinien być odcinek) jest błędem programu, nie danych — dlatego kończy się
 * cichym `return`, a nie zdaniem do gracza.
 */
export async function moveSceneObject(ref: SceneObjectRef, shape: SceneObjectShape): Promise<void> {
  const numeric = Number(ref.id);
  const request = ((): Promise<{ ok: boolean; error?: string }> | null => {
    switch (ref.kind) {
      case 'wall':
        return shape.form === 'segment'
          ? updateWall(numeric, { x1: shape.x1, y1: shape.y1, x2: shape.x2, y2: shape.y2 })
          : null;
      case 'cover':
        return shape.form === 'rect'
          ? updateCover(numeric, {
              x: shape.x,
              y: shape.y,
              width: shape.width,
              height: shape.height,
            })
          : null;
      case 'zone':
        return shape.form === 'rect'
          ? updateZone(numeric, {
              x: shape.x,
              y: shape.y,
              width: shape.width,
              height: shape.height,
            })
          : null;
      case 'light':
        return shape.form === 'point' ? updateLight(numeric, { x: shape.x, y: shape.y }) : null;
      case 'netpoint':
        return shape.form === 'point'
          ? updateNetAccessPoint({ id: numeric, x: shape.x, y: shape.y })
          : null;
      case 'note':
        return shape.form === 'point'
          ? updateNote(String(ref.id), { x: shape.x, y: shape.y })
          : null;
      case 'drawing': {
        // Rysunek przesuwa się **cały**, punkt po punkcie: renderer zna tylko
        // prostokąt, w który kreska jest wpisana, więc przesunięcie liczy się
        // z różnicy jego narożnika (patrz `translateDrawingShape`).
        const drawing = useDrawingStore.getState().drawings[numeric];
        if (!drawing || shape.form !== 'rect') return null;
        const box = drawingBounds(drawing.shape);
        return updateDrawing(numeric, {
          shape: translateDrawingShape(drawing.shape, shape.x - box.x, shape.y - box.y),
        });
      }
    }
  })();
  if (!request) return;
  const ack = await request;
  if (ack.ok) clearNotices('scene');
  else notifyRefusal('scene', sceneDeleteErrorText(ref.kind, ack.error));
}

/**
 * Kasowanie obiektu i sprzątanie po nim (etap 27l): `Delete` i kosz na karcie
 * wchodzą tędy, więc jedno i drugie zostawia dokładnie ten sam stan — bez
 * obrysu nad pustym miejscem i bez karty bez obiektu.
 */
export async function removeSceneObject(ref: SceneObjectRef): Promise<void> {
  const removed = await deleteSceneObject(ref);
  if (!removed) return;
  const selection = useSceneSelectionStore.getState();
  if (sameSceneObject(selection.selected, ref)) selection.select(null);
  // Karta otwarta klikiem bez narzędzia nie ma zaznaczenia, którego zdjęcie
  // zamknęłoby ją przez subskrypcję — trzeba ją zamknąć wprost.
  if (sameSceneObject(useSceneCardStore.getState().open, ref)) useSceneCardStore.getState().close();
}

/** Odmowa serwera przy kasowaniu — po rodzaju, bo każdy ma własny słownik. */
function sceneDeleteErrorText(kind: SceneObjectRef['kind'], code: string | undefined): string {
  switch (kind) {
    case 'wall':
      return wallErrorText(code);
    case 'cover':
      return coverErrorText(code);
    case 'light':
      return lightErrorText(code);
    case 'drawing':
      return drawingErrorText(code);
    case 'zone':
    case 'netpoint':
      return netErrorText(code);
    case 'note':
      return code === 'NOTE_NOT_FOUND'
        ? 'Ta notatka już nie istnieje — odśwież stronę.'
        : `Nie udało się usunąć notatki: ${code ?? 'nieznany błąd'}.`;
  }
}
