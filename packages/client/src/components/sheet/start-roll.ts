import { type CpredCharacterData, ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { askForCheck } from '../../stores/checkStore.js';
import { useCharacterStore, type CharacterSheetView } from '../../stores/characterStore.js';
import { quickLoadCup, useRollStore, type RollTarget } from '../../stores/rollStore.js';

/**
 * Jak wiersz karty zaczyna rzut: Umiejętność albo Cecha, `Shift` (kubek od
 * ręki) i `Alt` (prośba o Test, etap 40). Alias, bo ten sam podpis wędruje
 * przez trzy komponenty strony pierwszej.
 */
export type StartRoll = (
  target: Omit<RollTarget, 'characterId' | 'characterName'>,
  shift: boolean,
  alt?: boolean,
) => void;

/**
 * Rzut zaczęty z karty — wspólny dla strony pierwszej i pasa broni
 * w „Ekwipunku".
 */
export function useStartRoll(
  character: CharacterSheetView,
  data: CpredCharacterData,
): { startRoll: StartRoll; mayAsk: boolean } {
  const registry = useCharacterStore((s) => s.registry);
  const userId = useAuthStore((s) => s.user?.id ?? '');
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  // Prośba o Test (etap 40) ma sens wyłącznie na własnej karcie i wyłącznie
  // u gracza: MG nie prosi sam siebie, ma wezwanie z etapu 32.
  const mayAsk = !isGm && character.ownerId === userId;

  /**
   * Klik otwiera okno rzutu, Shift+klik ładuje kubek od razu z ostatnimi
   * ustawieniami. Sam rzut dzieje się przy kubku.
   *
   * **Gracz na własnej karcie zawsze prosi MG o Test** (19.10.2026, decyzja
   * MG): Poziom Trudności ustala MG, więc Test Cechy i Umiejętności pada
   * dopiero na jego wezwanie — serwer bez wezwania go nie przyjmie
   * (`CHECK_NEEDS_GM_DV`). Wiersz obrażeń dalej otwiera okno rzutu.
   */
  function startRoll(target: Omit<RollTarget, 'characterId' | 'characterName'>, shift: boolean) {
    const full: RollTarget = {
      characterId: character.id,
      characterName: character.name,
      ...target,
    };
    if (mayAsk && (full.kind === 'skill' || full.kind === 'stat')) {
      askForCheck(full, data, registry);
      return;
    }
    if (shift) quickLoadCup(full, data, registry);
    else useRollStore.getState().openDialog(full);
  }

  return { startRoll, mayAsk };
}

/**
 * Ogon podpowiedzi przy wierszu, z którego da się rzucić.
 *
 * Jedna funkcja zamiast dwóch napisów, bo dwa wiersze karty (Cecha i BAZA
 * Umiejętności) muszą mówić o Alt+kliku dokładnie to samo — i tylko wtedy, gdy
 * ten widz naprawdę może poprosić.
 */
export function rollHintFor(mayAsk: boolean): string {
  return mayAsk ? ' — klik prosi MG o Test, Poziom Trudności ustala MG' : ' — Shift pomija okno';
}
