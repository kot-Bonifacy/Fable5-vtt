import { ROLE_GM } from '@vtt/shared';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { createContainer, createToken, inventoryErrorText } from '../../socket.js';
import { loadAttackAtToken } from '../../attack-targeting.js';
import { attackWithActiveWeapon } from '../../hud.js';
import { useAttackStore } from '../../stores/attackStore.js';
import { useAimMenuStore } from '../../stores/aimMenuStore.js';
import { useAnimalTurnStore } from '../../stores/animalTurnStore.js';
import { giveAnimalCommand } from '../HudAnimalOrders.js';
import { tokenErrorText } from '../../mapErrors.js';
import { noteAck, notifyInfo } from '../../notices.js';
import { type TokenPlacement, useMapToolStore } from '../../stores/mapToolStore.js';
import { openExchangeAtToken } from '../exchange/open.js';

/**
 * Double-click on a token opens the linked sheet — but only if this viewer
 * may see it: the GM sees every character, a player only their own (the
 * server never sends anyone else's, so `characters` already reflects that).
 */
export function openSheetOfToken(tokenId: string): void {
  const token = useTokenStore.getState().tokens[tokenId];
  if (!token) return;
  const characterStore = useCharacterStore.getState();
  if (token.characterId && token.characterId in characterStore.characters) {
    characterStore.openSheet(token.characterId);
    return;
  }
  // Etap 46a: gracz nie ma cudzej karty, więc podwójny klik w handlarza albo
  // ciało otwiera „Wymianę” (decyzja MG z 08.10 — tylko te dwa, żeby klik
  // w kolegę nie wysłał zaproszenia). U MG karta jest zawsze, więc tu nie dochodzi.
  if (useAuthStore.getState().user?.role === ROLE_GM) {
    notifyInfo(`Token „${token.name}” nie ma przypisanej karty postaci.`, { topic: 'token' });
    return;
  }
  void openExchangeAtToken(token, 'activate').then((opened) => {
    if (opened) return;
    notifyInfo(
      `„${token.name}” — podwójny klik otwiera sklep handlarza, Cyborgizacje u ripperdoca i przeszukanie ciała obok ciebie. Wymianę z kimś innym zaczniesz z menu figury (prawy przycisk).`,
      { topic: 'token', title: 'Podpowiedź' },
    );
  });
}

/**
 * Stawia żeton z ręki MG na punkcie świata — wspólne dla kliknięcia w mapę
 * i dla przeciągnięcia z panelu (26.09).
 */
export function createPlacedToken(
  pending: TokenPlacement,
  worldX: number,
  worldY: number,
): boolean {
  const current = useSceneStore.getState().effectiveScene;
  if (!current) return false;
  const extent = current.grid.sizePx;
  // Etap 46b2: skrzynia z paska mapy to karta z figurą — stawia ją serwer
  // jednym zdarzeniem, a MG od razu dostaje kartę, żeby ustawić zamek.
  if (pending.container) {
    void createContainer({
      sceneId: current.id,
      preset: pending.container,
      name: pending.name,
      x: worldX - extent / 2,
      y: worldY - extent / 2,
    }).then((ack) => {
      if (noteAck('exchange', ack, inventoryErrorText) && ack.data) {
        useCharacterStore.getState().openSheet(ack.data.characterId);
      }
    });
    useMapToolStore.getState().setTokenPlacement(null);
    return true;
  }
  void createToken({
    sceneId: current.id,
    name: pending.name,
    imageUrl: pending.imageUrl,
    ...(pending.glyph ? { glyph: pending.glyph } : {}),
    // Center the new token on the clicked point; the server snaps it.
    x: worldX - extent / 2,
    y: worldY - extent / 2,
    // Żeton postaci (28.08): wiązanie z kartą i właściciel przepisany z niej,
    // dokładnie tak, jak stawia figurę kreator (`createCharacterToken`).
    // Bez `characterId` powstaje pusty żeton z biblioteki — i to jest różnica
    // między „dorobiłem żeton Kolca" a „postawiłem krążek o tej samej nazwie".
    ...(pending.characterId
      ? { characterId: pending.characterId, ownerId: pending.ownerId ?? null }
      : {}),
  }).then((ack) => {
    noteAck('token', ack, tokenErrorText);
  });
  useMapToolStore.getState().setTokenPlacement(null);
  return true;
}

/**
 * Klik celownika w figurę — albo wybór z menu „W kogo strzelasz?” (03.11).
 *
 * Two doors into one attack (stage 16f). A crosshair armed from a sheet or
 * from the „Walka" tab already named its weapon, so it wins; otherwise the
 * shot is fired with whatever the action bar has in hand.
 */
export function fireAtToken(tokenId: string, clientX: number, clientY: number): void {
  // Adres dla okna Celowania (31.08): ładowanie kubka nie wie nic o ekranie,
  // więc pozycję kliknięcia zostawia ten, kto ją zna.
  // Etap 83d: „Bierz go” z belki psa czeka na tę figurę — to rozkaz, nie strzał.
  const order = useAnimalTurnStore.getState().picking;
  if (order) {
    useAnimalTurnStore.getState().stopPicking();
    void giveAnimalCommand(order.characterId, 'attack', tokenId);
    return;
  }
  useAimMenuStore.getState().placeAt(clientX, clientY);
  if (useAttackStore.getState().targeting) {
    loadAttackAtToken(tokenId);
    return;
  }
  attackWithActiveWeapon(tokenId);
}
