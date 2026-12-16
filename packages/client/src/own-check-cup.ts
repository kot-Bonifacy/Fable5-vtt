import {
  CPRED_PHARMA_BATCH_COST,
  cpredHaggleCheck,
  cpredHaggleDeal,
  cpredPharmaCraftCheck,
  type CpredPharmaceutical,
} from '@vtt/shared';
import { notifyRefusal } from './notices.js';
import { craftPharmaceutical, recoveryErrorText, strikeHaggle } from './socket.js';
import { useCharacterStore } from './stores/characterStore.js';
import { useRollStore } from './stores/rollStore.js';

/**
 * Targ i partia leków na kubek (decyzja MG z 16.12.2026).
 *
 * Do tego dnia „Targuj się” i „Wytwórz” rzucały od razu po kliknięciu, więc nie
 * dało się dorzucić Szczęścia. Teraz ładują kubek jak prace Technika i rzuty
 * Sieci (`PendingDirect`): zdarzenie wychodzi z gestem i Szczęściem dopiero po
 * rzucie, a odmowy liczy serwer — zanim zejdzie Szczęście.
 */

/** Wynik targu; `onThrown` woła się, gdy kości wyleciały, `onSettled` po odpowiedzi. */
export function loadHaggleCup(input: {
  characterId: string;
  /** `null` — sam rzut sporny przy ladzie handlarza-Fixera (FAQ). */
  dealId: string | null;
  opponentBonus?: number;
  merchantId?: string;
  onThrown: () => void;
  onSettled: (result: { ok: boolean; won?: boolean }) => void;
}): void {
  const { characters, registry } = useCharacterStore.getState();
  const character = characters[input.characterId];
  if (!character) return;
  const deal = input.dealId === null ? null : cpredHaggleDeal(input.dealId);
  useRollStore.getState().loadDirectCup({
    characterId: character.id,
    characterName: character.name,
    title: deal ? `Targ: ${deal.name}` : 'Targ o cenę skupu',
    modifierTotal: cpredHaggleCheck(character.data, registry).bonus,
    key: `haggle:${Date.now()}`,
    fire: (gesture, luck) => {
      input.onThrown();
      void strikeHaggle(character.id, input.dealId, {
        ...(input.opponentBonus !== undefined ? { opponentBonus: input.opponentBonus } : {}),
        ...(input.merchantId ? { merchantId: input.merchantId } : {}),
        gesture,
        luck,
      }).then(input.onSettled);
    },
  });
}

/** Partia farmaceutyku; pusty portfel odmawia od razu, a nie po potrząśnięciu. */
export function loadPharmaCup(characterId: string, drug: CpredPharmaceutical): void {
  const { characters, registry } = useCharacterStore.getState();
  const character = characters[characterId];
  if (!character) return;
  if (character.data.eddies < CPRED_PHARMA_BATCH_COST) {
    notifyRefusal('character', recoveryErrorText('NOT_ENOUGH_EDDIES'));
    return;
  }
  useRollStore.getState().loadDirectCup({
    characterId: character.id,
    characterName: character.name,
    title: `Wytwarzanie: ${drug.name}`,
    modifierTotal: cpredPharmaCraftCheck(character.data, registry).bonus,
    key: `pharma:${Date.now()}`,
    fire: (gesture, luck) => void craftPharmaceutical(character.id, drug.id, gesture, luck),
  });
}
