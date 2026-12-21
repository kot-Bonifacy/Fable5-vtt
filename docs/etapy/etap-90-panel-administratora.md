# Etap 90 — Czytelny panel administratora, AI jednej sesji

Zlecenie MG z 21.12.2026: „poprawić panel administratora, aby był bardziej przejrzysty i intuicyjny
(np. łatwiej było włączyć lokalny model dla działającej sesji)”. **Zrobiony 21.12.2026, migracja
`20261221200000_campaign_ai_session`.**

**Zależności:** 44d (AI właściciela), 53 (konto administratora), 74 (zgłoszenia). Ukończone.

## Co było nie tak

- AI dla sesji obcego MG wymagało trzech rzeczy w różnych miejscach (stała zgoda przy koncie, „Udostępniam
  AI” w czwartej karcie, wolne AI), a wiersz sesji nie mówił, której brakuje.
- „Przejmij AI” działało tylko dla sesji konta MG właściciela — żeby oddać AI drugiemu MG, trzeba było cofnąć
  zgodę pierwszemu.
- Siedem kart w jednej kolumnie, dziennik do 200 wierszy nad kontami, zgoda na AI w dwóch miejscach naraz.

## Decyzje MG (21.12)

1. „Włączyć lokalny model” = dać sesji dostęp do AI. Gateway i silnik MG uruchamia na PC jak dotąd.
2. „Włącz AI” przy sesji działa **tylko na tę sesję**: bez stałej zgody i bez „Udostępniam AI”.
3. Gdy AI ma inna sesja, panel pyta i przenosi AI po potwierdzeniu — między dowolnymi sesjami.
4. Zakładki, start na „Teraz”.

## Rozstrzygnięcia bez pytań (do słowa MG)

- „Wyłącz AI” wygrywa ze stałą zgodą i z kontem właściciela, do końca sesji. Jeśli druga sesja czeka na AI,
  dostaje je od razu.
- Sesja, której AI zabrano, zachowuje swoje prawo i dostaje AI z powrotem, gdy tamta się skończy (jak dotąd
  przy „Przejmij AI”).
- Wybór na sesję leży w bazie, więc przeżywa restart i wdrożenie w połowie gry; „Udostępniam AI” dalej nie.
- „Cofnij zgodę na AI” gasi też sesję tego MG włączoną wprost. Zablokowany MG nie dostanie AI żadną drogą.
- Hasło tymczasowe, link resetu, blokada i usunięcie konta schowane pod „Zarządzaj”.
- „Przejmij AI” zniknęło — zastępuje je „Włącz AI” przy sesji właściciela.

## Zakres

- [x] `Campaign.aiSession` (`on` / `off`), powód `session-off`, `POST /api/admin/sessions/:id/ai`.
- [x] Zakładki: Teraz (model, trwające sesje, prośby), Konta MG, Zgłoszenia, Dziennik sesji, Serwer.
- [x] Liczniki na „Teraz” (prośby o AI) i „Zgłoszenia” (nowe); zakładka w adresie (`?zakladka=`).
- [x] Testy: `ai-access.test.ts`, `admin-format.test.ts`, E2E `01-dym/t90-ai-sesji`, przepięte t53, t44d, t74,
      t2d, t9a-konta, t9b, t6b.

## Kryteria ukończenia

- [x] AI trwającej sesji włącza się jednym kliknięciem przy tej sesji (dwoma, gdy trzeba je komuś zabrać).
- [x] Wiersz sesji mówi, czy ma AI, a jeśli nie — dlaczego.
- [x] Testy, oględziny w Firefoksie, umowy zapisane.
