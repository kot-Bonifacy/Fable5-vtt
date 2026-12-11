import { animalRefusalText } from './animal-errors.js';
import {
  CPRED_ATTACK_PROBLEM_MESSAGES,
  NET_COMBAT_MESSAGES,
  NET_DEMON_MESSAGES,
  NET_DEVICE_MESSAGES,
  NET_RUN_PROBLEM_MESSAGES,
  ZONE_MESSAGES,
} from '@vtt/shared';

/**
 * Polskie zdania za odmowami netrunningu (etapy 26b–26e).
 *
 * Większość tekstów mieszka w `shared` (`NET_RUN_PROBLEM_MESSAGES` dla runa,
 * `NET_COMBAT_MESSAGES` dla walki w Sieci, `NET_DEVICE_MESSAGES` dla węzłów
 * kontrolnych, `NET_DEMON_MESSAGES` dla Demonów, `ZONE_MESSAGES` dla stref obronnych z 26f),
 * bo tymi samymi zdaniami
 * odmawia serwer — tutaj dochodzą
 * wyłącznie kody rdzenia VTT (uprawnienia, brak połączenia) i te, które serwer
 * odsyła jako gotowe zdanie.
 */
export function netErrorText(code: string | undefined): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (!code) return 'Nie udało się — nieznany błąd.';
  const known =
    NET_RUN_PROBLEM_MESSAGES[code as keyof typeof NET_RUN_PROBLEM_MESSAGES] ??
    NET_COMBAT_MESSAGES[code as keyof typeof NET_COMBAT_MESSAGES] ??
    NET_DEVICE_MESSAGES[code as keyof typeof NET_DEVICE_MESSAGES] ??
    NET_DEMON_MESSAGES[code as keyof typeof NET_DEMON_MESSAGES] ??
    ZONE_MESSAGES[code as keyof typeof ZONE_MESSAGES] ??
    // Strzał z urządzenia idzie ścieżką ataku z mapy (26d), więc odmawia jej
    // kodami („Cel za przeszkodą…”) — do 07.11 okno Sieci pokazywało je gołe.
    CPRED_ATTACK_PROBLEM_MESSAGES[code as keyof typeof CPRED_ATTACK_PROBLEM_MESSAGES];
  if (known) return known;
  switch (code) {
    case 'FORBIDDEN':
      return 'To nie twoja postać.';
    case 'ACCESS_POINT_NOT_FOUND':
      return 'Tego punktu dostępu już nie ma — odśwież stronę.';
    case 'ARCHITECTURE_NOT_FOUND':
      return 'Architektura, do której prowadzi to gniazdo, zniknęła z biblioteki.';
    case 'TOO_MANY_ACCESS_POINTS':
      return 'Na tej scenie jest już maksymalna liczba punktów dostępu.';
    case 'NOT_YOUR_TURN':
      return 'To nie jest twoja tura.';
    case 'COMBAT_PENDING':
      return 'Zaraz walka — czekaj, aż MG ją rozpocznie.';
    case 'NO_ACTION_LEFT':
      return 'Akcja tej tury już poszła na coś innego — Akcje Sieciowe biorą całą Akcję.';
    case 'NO_NET_ACTIONS_LEFT':
      return 'Nie masz już Akcji Sieciowych w tej turze.';
    case 'ACTION_BLOCKED':
      return 'Rana krytyczna zabiera ci Akcję w tej turze.';
    case 'STATUS_BLOCKED':
      return 'Stan postaci nie pozwala teraz na tę Akcję.';
    case 'NOT_ENOUGH_LUCK':
      return 'Za mało punktów Szczęścia w puli.';
    case 'NOT_CONNECTED':
      return 'Brak połączenia z serwerem.';
    case 'BAD_REQUEST':
      return 'Serwer nie zrozumiał żądania.';
    default:
      // Serwer odsyła część odmów ruchu po szybie jako gotowe polskie zdanie
      // („Hasło serwisowe (PT 8) blokuje drogę…") — wtedy kod *jest* tekstem.
      return code.includes(' ') ? code : `Nie udało się: ${code}.`;
  }
}
