# Etap 74 — Tablica „Jak działa VTT” dla nowego MG i zgłoszenia z bety

Zlecenie MG z 26.11.2026: krótka tablica informacyjna dla MG, który loguje się pierwszy
raz i nigdy nie używał żadnego VTT, plus — bo to wersja beta — miejsce w systemie na
zgłaszanie błędów i pomysłów ze zrzutem ekranu. Jedna sesja, dwa podetapy.

**Zależności:** 44a (konta MG), 53 (panel administratora).

## Decyzje MG (pytania z 26.11)

- Tablica to **pływające okno nad stołem**, otwiera się samo przy pierwszym wejściu MG.
- „Widział” pamięta **konto w bazie** (`User.introSeenAt`), nie przeglądarka.
- Ponowne otwarcie — z **okna skrótów** („?” → „Jak działa VTT”).
- Treść: idea VTT, pierwsze kroki, informacja o becie i o zgłoszeniach.
- Zgłaszają **MG i gracze**; czyta **administrator w swoim panelu**.
- Wejście do zgłoszenia — **przycisk z ikoną na górnym pasku** („Zgłoś”).

## 74a — Tablica „Jak działa VTT”

- [x] `User.introSeenAt` (migracja `20261126120000_user_intro_seen`): istniejący MG
      z kampanią i konto właściciela z `.env` dostają znacznik od razu; nowe konto MG — nie.
- [x] `SessionUser.introPending` (tylko MG bez znacznika), trasa `POST /api/auth/intro-seen`.
- [x] `IntroWindow.tsx`: czym jest VTT, pięć kroków (kampania → scena → gracze → postacie →
      sesja), podpowiedzi i „?”, ramka „wersja beta” z „Zgłoś”. „Zaczynamy” / ✕ / Esc zamyka
      i stawia znacznik.
- [x] „Jak działa VTT” w oknie skrótów (tylko MG).

## 74b — Zgłoszenia błędów i pomysłów

- [x] Model `Report` (migracja `20261126130000_reports`): rodzaj, status (nowe / przyjęte /
      zamknięte), opis, zrzut, autor i kampania kopiowane (wiersz przeżywa usunięte konto),
      kontekst z klienta (ścieżka, przeglądarka, okno, scena).
- [x] `POST /api/reports` (każdy zalogowany, multipart): opis do 4000 znaków, zrzut JPG/PNG/
      WebP do 12 MB, zapis jako WebP do 2560 px w `uploads/reports/`; 30 zgłoszeń konta na dobę.
- [x] Zrzut **nie** jest plikiem stołu: pod `/uploads/reports/…` każdy dostaje 404, czyta go
      tylko administrator trasą `/api/admin/reports/:id/screenshot`.
- [x] Panel administratora: sekcja „Zgłoszenia” (nowe na górze, licznik nowych, „Przyjmij”,
      „Zamknij”, „Otwórz ponownie”, „Usuń” z potwierdzeniem, zamknięte schowane pod
      przełącznikiem), odświeżana `admin:changed`.
- [x] Górny pasek: „Zgłoś” (ikona + słowo) dla MG i gracza; okno z wyborem Błąd / Pomysł,
      opisem i zrzutem — wklejonym (Ctrl+V z całego okna), upuszczonym albo z dysku.

## Kryteria ukończenia

- [x] Nowy MG po pierwszym wejściu widzi tablicę, po zamknięciu nie widzi jej ani po
      odświeżeniu, ani w drugiej przeglądarce; wraca z okna skrótów.
- [x] Gracz i MG wysyłają zgłoszenie ze zrzutem; administrator widzi je w panelu ze zrzutem
      i zmienia status; nikt poza administratorem nie czyta zrzutu.
- [x] Testy dymne serwera (`gm-accounts.test.ts`, `reports.test.ts`), E2E
      `01-dym/t74-tablica-zgloszenia`, oględziny w Firefoksie i Chromium.
