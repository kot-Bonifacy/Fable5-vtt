import { CPRED_ANIMAL_REFUSALS } from '@vtt/shared';

/**
 * Zdania dla odmów psa (etap 83c2) — wspólne dla każdej ścieżki, której pies
 * nie przechodzi: portfel, przekazanie, łup, handel, chrom, Sieć, kierownica,
 * PD, łata karty i `/jako`. Kody `ANIMAL_*` pisze `shared`
 * (`CPRED_ANIMAL_REFUSALS`), trzy pozostałe — zakup i głos psa z 83c1.
 * `null` — kod nie jest odmową psa; funkcja błędu danej ścieżki mówi dalej sama.
 */
export function animalRefusalText(code: string | undefined): string | null {
  if (code === undefined) return null;
  if (code in CPRED_ANIMAL_REFUSALS) {
    return CPRED_ANIMAL_REFUSALS[code as keyof typeof CPRED_ANIMAL_REFUSALS];
  }
  switch (code) {
    case 'NOT_AN_ANIMAL':
      return 'To nie jest zwierzę — głos z belki ma tylko pies.';
    case 'BAD_NAME':
      return 'Imię psa musi mieć od 1 do 40 znaków.';
    case 'TOO_FAST':
      return 'Pies dopiero co się odezwał — chwilę odczekaj.';
    case 'ANIMAL_MANUAL':
      return 'Pies jest prowadzony ręcznie — rozkazów słucha w trybie „Samodzielnie”.';
    case 'ANIMAL_NO_OWNER':
      return 'Ten pies nie ma właściciela-gracza — prowadzi go MG.';
    case 'ANIMAL_BAD_TARGET':
      return 'Na drużynę psa nie poszczujesz.';
    case 'ANIMAL_DOWN':
      return 'Pies leży bez ruchu — nie wykona rozkazu.';
    case 'ANIMAL_BUSY':
      return 'Pies już działa — poczekaj, aż skończy.';
    case 'ANIMAL_MEMORY_SELF':
      return 'Psa ani jego właściciela nie da się wpisać do pamięci psa.';
    case 'ANIMAL_BOT_LOCKED':
      return 'Imię, charakter, tryb i właściciela psa zmienia się na jego karcie — tu tylko wnioski i „w sesji”.';
    default:
      return null;
  }
}
