import { GM_OVER_BUDGET } from '@vtt/shared';
import type { MapRenderer } from '../../map/MapRenderer.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import {
  duplicateToken,
  reportTokenAim,
  sendPing,
  sendTokenMove,
  setTokenFacing,
} from '../../socket.js';
import { setSteerHandler, setTokenLocator } from '../../hud.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useTargetPickStore } from '../../stores/targetPickStore.js';
import { tokenErrorText } from '../../mapErrors.js';
import { noteAck, notifyRefusal } from '../../notices.js';
import { vehicleMenuAt } from './chase-clicks.js';
import type { MapAreaSetters } from './map-ref.js';
import { moveErrorText, noteMove } from './move-notes.js';
import { fireAtToken, openSheetOfToken } from './token-clicks.js';

/** Figury: ruch, zaznaczenie, obrót, menu, celowanie i grupa. */
export function wireFigures(
  renderer: MapRenderer,
  { setMenu }: Pick<MapAreaSetters, 'setMenu'>,
): void {
  renderer.onTokenMove = (tokenId, x, y, final, path, extra, dragged) => {
    const ack = sendTokenMove(tokenId, x, y, final, path, extra, dragged);
    void ack?.then((result) => {
      // „Podejdź sam” (20.12.2026): drzwi, handlarz, lekarz… dopiero po
      // lądowaniu, które serwer już ma — on mierzy zasięg od swojej pozycji.
      const landingAction = renderer.takeLandingAction(tokenId);
      if (result.ok) {
        const landed = result.data;
        if (landed) useTokenStore.getState().applyMove(tokenId, landed.x, landed.y);
        landingAction?.();
        return;
      }
      // Refused (stage 14c): the token goes back where the server still has
      // it, and the reason is said out loud — a figure sliding home on its
      // own would read as a bug rather than as a rule.
      // A refusal is also one of the four things that stop a march (16e):
      // walking on after the rules said no would be walking on a lie.
      renderer.interruptWalk(null);
      // „Where the server still has it" has to be read *after* the refusal,
      // not before the emit: intermediate drag frames are broadcast back to
      // the mover as well, so a position captured on the drop is the last
      // frame of the hand in motion, not the square the figure stands on.
      // Snapping to it left the sprite metres away from the store on every
      // refused drag longer than one throttle tick (found in the 14c
      // walkthrough); the refusal broadcast that precedes the ack has
      // already put the true position in the store.
      const settled = useTokenStore.getState().tokens[tokenId];
      if (settled) renderer.snapTokenBack(tokenId, settled.x, settled.y);
      // MG poza budżetem: pytanie stoi już nad mapą (`overspend`), a „Wykonaj”
      // powtórzy ten ruch na serwerze.
      if (result.error === GM_OVER_BUDGET) return;
      noteMove(moveErrorText(result.error));
    });
  };
  // Steering and „what the left rail is describing" are two pointers, and the
  // reason is what tells them apart: a right click drops both, a scene swap
  // sends the rail back to what it remembered on the new map, and everything
  // else leaves the rail where it was — that is the whole of „remember the
  // last figure I clicked".
  // Figura, której ten gracz nie prowadzi: pasek ją opisuje, nikt jej nie bierze.
  renderer.onTokenPreview = (tokenId) => useSelectionStore.getState().focus(tokenId);
  renderer.onSelectionChange = (tokenId, reason) => {
    const selection = useSelectionStore.getState();
    if (reason === 'dismiss') selection.dismiss();
    else if (reason === 'scene') selection.resetFocus();
    else selection.select(tokenId);
  };
  // The rail's buttons take control of the figure they belong to; the ring
  // and the walk preview live in the renderer, so the request goes there.
  setSteerHandler((tokenId, frame) => {
    renderer.setSelection(tokenId);
    if (frame) renderer.frameToken(tokenId);
  });
  // Strzał w trwały cel (etap 50c) pyta mapę, gdzie cel stoi.
  setTokenLocator((tokenId) => {
    const world = renderer.tokenCentre(tokenId);
    return world ? { world, client: renderer.worldToClient(world) } : null;
  });
  // Turning a figure by hand (stage 27j). Reported on release, not on every
  // degree: the nose already followed the knob locally, and the server's job
  // is to remember the angle, not to animate it.
  renderer.onTokenFacing = (tokenId, facing) => {
    void setTokenFacing(tokenId, facing).then((result) => {
      // The accepted angle comes back as a `token:upsert` to everyone, this
      // client included — there is nothing to apply here on success.
      if (result.ok) return;
      // Refused: the nose goes back to what the store still holds. The local
      // angle outranks the store's by design (see `TokenNode`), so a
      // rejection has to be said out loud rather than waited out.
      const settled = useTokenStore.getState().tokens[tokenId];
      renderer.showTokenFacing(tokenId, settled?.facing ?? null);
      notifyRefusal('move', 'Nie udało się obrócić figury.');
    });
  };
  // Etap 41: menu figury otwiera się **także graczowi**, w wersji okrojonej do
  // jednej pozycji — oględzin. Do 41 był to wyłącznie panel MG, więc gracz nie
  // miał żadnego wejścia w cudzą figurę poza celownikiem; co w menu widzi kto,
  // rozstrzyga `TokenContextMenu`, nie ten warunek.
  renderer.onMapContextMenu = vehicleMenuAt;
  renderer.onTokenMenu = (tokenId, clientX, clientY) => {
    setMenu({ tokenId, x: clientX, y: clientY });
  };
  renderer.onTokenActivate = (tokenId) => openSheetOfToken(tokenId);
  renderer.onTokenTarget = fireAtToken;
  // Kilka celów na jednym polu (03.11, zlecenie MG): pytanie przy kursorze,
  // wybór wraca przez `fireAtToken` jak klik w pojedynczą figurę.
  renderer.onTokenTargetChoice = (tokenIds, clientX, clientY) => {
    useTargetPickStore.getState().open({ tokenIds, x: clientX, y: clientY });
  };
  // Grot celowania widzi cały stół (03.10) — dławi go `reportTokenAim`.
  renderer.onAimFacing = reportTokenAim;
  // ── Zaznaczanie wielu figur, ping i kopia (etap 35) ─────────────────────
  // Renderer zgłasza gest, store rozstrzyga: ramka i `Ctrl+A` dochodzą do
  // `setGroup` jedną drogą, więc reguła „grupa wyklucza się ze scenerią"
  // stoi w jednym miejscu (`sceneSelectionStore`), a nie w każdym geście.
  renderer.onGroupSelect = (tokenIds) => useSelectionStore.getState().setGroup(tokenIds);
  renderer.onGroupToggle = (tokenId) => useSelectionStore.getState().toggleInGroup(tokenId);
  renderer.onPing = (x, y, pull) => {
    const current = useSceneStore.getState().effectiveScene;
    if (!current) return;
    sendPing(current.id, x, y, pull);
  };
  renderer.onTokenDuplicate = (tokenId, x, y) => {
    void duplicateToken(tokenId, x, y).then((ack) => {
      noteAck('token', ack, tokenErrorText);
    });
  };
}
