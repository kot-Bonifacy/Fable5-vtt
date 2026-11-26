/**
 * Zgłoszenia błędów i pomysłów (etap 74b, zlecenie MG z 26.11): wersja beta,
 * więc każdy przy stole — MG i gracz — może z górnego paska opisać, co nie
 * działa albo czego brakuje, i dołączyć zrzut ekranu. Czyta je administrator
 * w swoim panelu. Tu są kształty tras `/api/reports` i `/api/admin/reports…`.
 */

export const REPORT_KINDS = ['bug', 'idea'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const REPORT_STATUSES = ['new', 'accepted', 'closed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Najdłuższy opis — dwie strony maszynopisu wystarczą na każdy błąd. */
export const REPORT_TEXT_MAX = 4000;
/** Zrzut ekranu: JPG / PNG / WebP do tylu bajtów (zrzut 4K w PNG ma ~8 MB). */
export const REPORT_SCREENSHOT_MAX_BYTES = 12 * 1024 * 1024;
/** Serwer zapisuje zrzut jako WebP najwyżej o takim dłuższym boku. */
export const REPORT_SCREENSHOT_MAX_SIDE = 2560;
/** Bezpiecznik na zapętlony klient: tyle zgłoszeń jednego konta na dobę. */
export const REPORTS_PER_DAY = 30;

export function isReportKind(value: unknown): value is ReportKind {
  return typeof value === 'string' && (REPORT_KINDS as readonly string[]).includes(value);
}

export function isReportStatus(value: unknown): value is ReportStatus {
  return typeof value === 'string' && (REPORT_STATUSES as readonly string[]).includes(value);
}

/** Co klient dokłada sam, żeby administrator wiedział, gdzie to się stało. */
export interface ReportContext {
  /** Ścieżka strony (`/`, `/gm`). */
  path?: string;
  userAgent?: string;
  /** Szerokość × wysokość okna przeglądarki. */
  viewport?: string;
  /** Oglądana scena (nazwa), jeśli jakaś była. */
  scene?: string;
}

/** `POST /api/reports` → 201. */
export interface ReportCreated {
  id: string;
}

/** Wiersz listy w panelu administratora — `GET /api/admin/reports`. */
export interface AdminReportView {
  id: string;
  kind: ReportKind;
  status: ReportStatus;
  text: string;
  /** Imię konta i rola w chwili zgłoszenia — wiersz przeżywa usunięte konto. */
  authorName: string;
  authorRole: string;
  campaignName: string | null;
  context: ReportContext;
  /** Adres zrzutu (tylko dla administratora) albo null. */
  screenshotUrl: string | null;
  createdAt: string;
}

export const REPORT_KIND_LABELS: Record<ReportKind, string> = {
  bug: 'Błąd',
  idea: 'Pomysł',
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  new: 'nowe',
  accepted: 'przyjęte',
  closed: 'zamknięte',
};

/** Polskie zdanie odmowy formularza zgłoszenia. */
export function reportErrorText(code: string): string {
  switch (code) {
    case 'REPORT_TEXT_REQUIRED':
      return 'Opisz, co się stało albo co proponujesz.';
    case 'REPORT_TEXT_TOO_LONG':
      return `Opis jest za długi — najwyżej ${REPORT_TEXT_MAX} znaków.`;
    case 'FILE_TOO_LARGE':
      return 'Zrzut jest za duży — najwyżej 12 MB.';
    case 'UNSUPPORTED_IMAGE':
      return 'Zrzut musi być obrazem JPG, PNG albo WebP.';
    case 'REPORT_LIMIT':
      return `Dziś wysłano już ${REPORTS_PER_DAY} zgłoszeń z tego konta — spróbuj jutro.`;
    default:
      return 'Nie udało się wysłać zgłoszenia — spróbuj jeszcze raz.';
  }
}
