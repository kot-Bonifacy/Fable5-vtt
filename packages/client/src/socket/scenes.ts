import type {
  SceneKind,
  ScenePatch,
  SceneTemplateCreateResult,
  SceneTemplateSummary,
  SceneUndoResult,
  SceneView,
  SocketAck,
} from '@vtt/shared';
import { useSceneStore } from '../stores/sceneStore.js';
import { emitSceneAck, socket } from './connection.js';

/** Sceny: lista, wzorce, aktywacja, podgląd MG i cofanie usunięć. */

/**
 * `Ctrl+Z` — cofnij ostatnie własne usunięcie na tej scenie (etap 27k).
 *
 * Bez wskazania, co cofnąć: bufor jest stosem na serwerze, a klient zna tylko
 * własne wciśnięcie klawisza. Serwer odsyła gotowe zdanie na czat, bo tylko on
 * wie, ile wierszy naprawdę wróciło.
 */
export const undoSceneDelete = (sceneId: string) =>
  emitSceneAck<SceneUndoResult>('scene:undo', { sceneId });

export const createScene = (name: string, kind: SceneKind = 'map') =>
  emitSceneAck<SceneView>('scene:create', { name, kind });

/** Etap 66: wzorce scen z repo (sekcja „Przykładowe” w panelu scen, tylko MG). */
export const listSceneTemplates = () =>
  emitSceneAck<SceneTemplateSummary[]>('scene:templates', undefined);

/** Etap 66: kopia wzorca jako nowa scena kampanii (z autami, NPC-ami i notatkami MG). */
export const createSceneFromTemplate = (templateId: string) =>
  emitSceneAck<SceneTemplateCreateResult>('scene:from-template', { templateId });

export const updateScene = (sceneId: string, patch: ScenePatch) =>
  emitSceneAck<SceneView>('scene:update', { sceneId, patch });

export const deleteScene = (sceneId: string) => emitSceneAck('scene:delete', { sceneId });

/** 29.11: scena ze wzorca od nowa — ta sama nazwa i miejsce, bez resztek starej kopii. */
export const resetScene = (sceneId: string) =>
  emitSceneAck<SceneTemplateCreateResult>('scene:reset', { sceneId });

export const activateScene = (sceneId: string) => emitSceneAck('scene:activate', { sceneId });

/** GM-only: switches this client's viewed scene (players always follow the active one). */
export async function viewScene(sceneId: string): Promise<SocketAck<SceneView>> {
  const ack = await emitSceneAck<SceneView>('scene:view', { sceneId });
  if (ack.ok && ack.data) {
    useSceneStore.getState().setScene(ack.data);
    // Tokens of the newly viewed scene arrive with the fresh state.
    socket?.emit('state:request');
  }
  return ack;
}
