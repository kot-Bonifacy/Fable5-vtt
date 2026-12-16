import { parseCharacterData } from '@vtt/shared';
import { RealtimeError, type RealtimeDeps } from './registry.js';

/**
 * Szczęście w rzutach z własnym zdarzeniem — Sieć (zlecenie MG z 14.11.2026),
 * targ i partia farmaceutyków (decyzja MG z 16.12.2026).
 *
 * Do 14.11 rzut Interfejsu leciał od razu po kliknięciu zdolności, więc
 * Szczęścia nie dało się do niego dorzucić. Teraz klik ładuje kubek, a gracz
 * dorzuca punkty w menu kubka — jak przy Teście z karty i ataku. Każdy rzut
 * Interfejsu (zdolność, Maskowanie, Paf i Agresor, Ślizg, Skaner) przyjmuje je
 * tą samą drogą: sprawdzenie puli przed Akcją Sieciową, zdjęcie z puli tuż
 * przed kośćmi (`spendCharacterLuck`) i wiersz „Szczęście” w rozbiciu karty.
 * Targ i partia leków idą tą samą drogą, tylko koszt jest inny (rzut przy
 * ladzie, surowce).
 */

/** Ile Szczęścia prosi o ten rzut — liczba całkowita od zera, inaczej zero. */
export function luckOf(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw > 0 ? raw : 0;
}

/**
 * Odmowa przed czymkolwiek, co kosztuje: brak punktów w puli nie może zjeść
 * Akcji Sieciowej ani surowców. Zdejmuje je dopiero `spendCharacterLuck` przy kościach.
 */
export async function requireLuck(
  deps: RealtimeDeps,
  characterId: string,
  luck: number,
): Promise<void> {
  if (luck <= 0) return;
  const row = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!row) throw new RealtimeError('CHARACTER_NOT_FOUND');
  if (luck > parseCharacterData(row.data, deps.ctx.cpred).luckCurrent) {
    throw new RealtimeError('NOT_ENOUGH_LUCK');
  }
}

/** Wiersz rozbicia karty — ten sam napis, co przy Teście z karty (`rolls.ts`). */
export function luckRows(luck: number): { label: string; value: number; kind: 'luck' }[] {
  return luck > 0 ? [{ label: `Szczęście (${luck} pkt)`, value: luck, kind: 'luck' }] : [];
}
