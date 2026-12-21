# Atrybucja ikon interfejsu

Ikony w tym katalogu pochodzą z [game-icons.net](https://game-icons.net) i są udostępnione
na licencji [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Z oryginalnych plików
usunięto czarny prostokąt tła (game-icons rysuje ikony jako białą sylwetkę na czarnym
kwadracie) — została sama sylwetka w bieli, którą klient barwi `tint`-em albo
`currentColor`-em.

| Plik             | Oryginalna ikona | Autor      | Gdzie używana                                  |
| ---------------- | ---------------- | ---------- | ---------------------------------------------- |
| `newspaper.svg`  | Newspaper        | Delapouite | screamsheet: lista handoutów, czat (24c)       |
| `jack-plug.svg`  | Jack plug        | Delapouite | punkt dostępu do Sieci na mapie (26b)          |
| `boot-print.svg` | Boot prints      | Lorc       | ślady butów na trasie ruchu (27j; lewy z pary) |

Źródło: <https://github.com/game-icons/icons> (gałąź `master`).

## Ikony urządzeń (`devices/`, 28.10.2026)

Sylwetka na krążku figury zamiast portretu — urządzenia stawiane na mapie jako figury
(kamera, wieżyczka, dron, Architektura Sieci z etapu 26). Nazwę pliku wyznacza
`TOKEN_GLYPHS` w `shared/src/tokens.ts`. Czarne tło usunięte jak wyżej; barwi je `tint`.

| Plik               | Oryginalna ikona | Autor      | Rodzaj                |
| ------------------ | ---------------- | ---------- | --------------------- |
| `camera.svg`       | CCTV camera      | Delapouite | Kamera                |
| `turret.svg`       | Turret           | sbed       | Wieżyczka             |
| `drone.svg`        | Delivery drone   | Delapouite | Dron                  |
| `ground-drone.svg` | Tracked robot    | Delapouite | Dron naziemny (29.10) |
| `mine.svg`         | Land mine        | Lorc       | Mina                  |
| `sensor.svg`       | Radar sweep      | Lorc       | Czujnik               |
| `robot.svg`        | Robot golem      | Lorc       | Robot                 |
| `terminal.svg`     | PC               | Skoll      | Terminal              |

## Ikony panelu postaci (`hud/`, etap 27h)

Broń, akcje i statystyki na kaflach lewego panelu. Rysowane **maską CSS**
(`HudIcon`), więc kolor bierze się z motywu, a nie z pliku — dlatego z tych
plików również usunięto czarne tło. Nazwę ikony wybiera `shared`
(`cpredWeaponIcon`, `CpredSlotIcon`), a nie komponent.

**Pięć slotów broni nie pochodzi z game-icons (11.09.2026).** `pistol-very-heavy` (do 24.09 plik
nazywał się `revolver.svg`, choć rysuje masywny pistolet samopowtarzalny), `rifle`, `sniper`,
`launcher` i `rocket` przerysowano od podstaw na zlecenie MG, bo sylwetki z katalogu nie
przedstawiały tego, co slot oznacza — działko na podstawie zamiast karabinu szturmowego,
dźwigniowiec bez lunety zamiast snajperki, rakieta na wyrzutni naziemnej zamiast granatnika.
Obowiązuje na nie ta sama licencja co na kod repozytorium, a nie CC BY 3.0; w tabeli mają
„rysunek własny” zamiast tytułu ikony z game-icons.

| Plik                        | Oryginalna ikona              | Autor          | Gdzie używana                               |
| --------------------------- | ----------------------------- | -------------- | ------------------------------------------- |
| `hud/aim-body.svg`          | Human target                  | Delapouite     | Celowanie: strzał bez celowania (korpus)    |
| `hud/aim-hand.svg`          | Hand                          | Lorc           | Celowanie: trzymany przedmiot               |
| `hud/aim-head.svg`          | Headshot                      | Skoll          | Celowanie: głowa                            |
| `hud/aim-leg.svg`           | Leg                           | Delapouite     | Celowanie: noga                             |
| `hud/aim-weak-spot.svg`     | Jerrycan                      | Delapouite     | Celowanie: słaby punkt pojazdu (24.11)      |
| `hud/aim-wheel.svg`         | Car wheel                     | Delapouite     | Celowanie: koło auta (24.11)                |
| `hud/ammo.svg`              | Machine gun magazine          | Delapouite     | zapas amunicji (rezerwa etapu 27i)          |
| `hud/armor.svg`             | Kevlar vest                   | Skoll          | chip SP w panelu postaci                    |
| `hud/armor-head.svg`        | Samus helmet                  | Delapouite     | pancerz na samą głowę (21.12)               |
| `hud/armor-light.svg`       | Hoodie                        | Delapouite     | pancerz na głowę i korpus, OB do 10 (21.12) |
| `hud/armor-medium.svg`      | Samus helmet + kurtka MG      | Delapouite, MG | pancerz na głowę i korpus, OB 11–14 (21.12) |
| `hud/armor-heavy.svg`       | Robot helmet + Shoulder armor | Delapouite     | pancerz na głowę i korpus, OB od 15 (21.12) |
| `hud/bow.svg`               | Bow arrow                     | Delapouite     | slot broni: łuk                             |
| `hud/backup.svg`            | Police officer head           | Delapouite     | akcja „Wezwanie Wsparcia” (30c)             |
| `hud/broadsword.svg`        | Broadsword                    | Lorc           | slot broni: duża broń biała                 |
| `hud/crossbow.svg`          | Crossbow                      | Carl Olsen     | slot broni: kusza                           |
| `hud/combat-awareness.svg`  | Awareness                     | Lorc           | akcja „Zmysł Walki” (30a)                   |
| `hud/emp.svg`               | Brain                         | Lorc           | chip EMP w panelu postaci                   |
| `hud/field-repair.svg`      | Tinker                        | Lorc           | akcja „Prowizorka” Technika (12.12)         |
| `hud/first-aid.svg`         | First aid kit                 | Delapouite     | akcja „Ustabilizowanie”                     |
| `hud/fist.svg`              | Fist                          | Skoll          | slot broni: bijatyka                        |
| `hud/flamethrower.svg`      | Flamethrower                  | Delapouite     | slot broni: miotacz ognia                   |
| `hud/grab.svg`              | Grab                          | Lorc           | akcja „Zwarcie” / „Pochwycenie”             |
| `hud/grenade.svg`           | Grenade                       | Lorc           | slot broni: granat                          |
| `hud/hourglass.svg`         | Hourglass                     | Lorc           | akcja „Wstrzymanie Akcji”                   |
| `hud/hp.svg`                | Heart beats                   | Delapouite     | rezerwa: znacznik PW                        |
| `hud/knife.svg`             | Bowie knife                   | Lorc           | slot broni: lekka broń biała                |
| `hud/launcher.svg`          | rysunek własny                | projekt (VTT)  | slot broni: granatnik, też podwieszany      |
| `hud/jump.svg`              | Jump across                   | Delapouite     | akcja „Skok” (19.10.2026)                   |
| `hud/martial-arts.svg`      | High kick                     | Delapouite     | slot broni: sztuki walki                    |
| `hud/move.svg`              | Running shoe                  | Delapouite     | chip RUCH w panelu postaci                  |
| `hud/pistol.svg`            | Pistol gun                    | John Colburn   | slot broni: średni pistolet                 |
| `hud/pistol-very-heavy.svg` | rysunek własny                | projekt (VTT)  | slot broni: bardzo ciężki pistolet          |
| `hud/reload.svg`            | rysunek własny                | projekt (VTT)  | slot „Przeładuj”                            |
| `hud/rifle.svg`             | rysunek własny                | projekt (VTT)  | slot broni: karabin szturmowy               |
| `hud/rocket.svg`            | rysunek własny                | projekt (VTT)  | slot broni: wyrzutnia rakiet                |
| `hud/scanner.svg`           | Radar sweep                   | Lorc           | akcja „Skaner” (26b) w panelu postaci       |
| `hud/run.svg`               | Run                           | Lorc           | akcja „Bieg”                                |
| `hud/shotgun.svg`           | Sawed off shotgun             | Delapouite     | slot broni: strzelba, też podwieszana       |
| `hud/sneak.svg`             | Hooded figure                 | DarkZaitzev    | akcja „Skradanie” (etap 61)                 |
| `hud/smg.svg`               | Uzi                           | Delapouite     | slot broni: pistolet maszynowy              |
| `hud/smg-heavy.svg`         | Spectre m4                    | Skoll          | slot broni: ciężki pistolet maszynowy       |
| `hud/sniper.svg`            | rysunek własny                | projekt (VTT)  | slot broni: karabin snajperski              |
| `hud/stand-up.svg`          | Person                        | Delapouite     | akcja „Wstanie”; stan pusty panelu          |
| `hud/sword.svg`             | Katana                        | Delapouite     | slot broni: średnia broń biała              |
| `hud/trash-can.svg`         | Trash can                     | Delapouite     | karta postaci: usuń przedmiot (24.10)       |
| `hud/two-handed-sword.svg`  | Two handed sword              | Delapouite     | slot broni: bardzo duża broń biała          |

## Miniatury rodzaju na listach (24.09.2026)

Kompendium, półka kreatora, karta postaci, wymiana, łup i oględziny rysują przy nazwie
sylwetkę **rodzaju** przedmiotu. Broń dzieli pliki ze slotami panelu postaci (wyżej); poniżej
pliki dołożone dla list. Nazwę sylwetki wybiera `shared` (`cpredEntryIcon`, `cpredItemRowIcon`),
czarne tło usunięte jak w reszcie katalogu. Licencja: CC BY 3.0.

| Plik                     | Oryginalna ikona | Autor      | Gdzie używana                                     |
| ------------------------ | ---------------- | ---------- | ------------------------------------------------- |
| `hud/pistol-heavy.svg`   | Colt M1911       | Skoll      | ciężki pistolet (też slot broni)                  |
| `hud/revolver.svg`       | Revolver         | Delapouite | rewolwer — model z `weapon-icons.json` lub od MG  |
| `hud/bullets.svg`        | Heavy bullets    | Delapouite | amunicja: same kule                               |
| `hud/shells.svg`         | Shotgun rounds   | Delapouite | amunicja: naboje śrutowe                          |
| `hud/arrows.svg`         | Arrow flights    | Lorc       | amunicja: strzały                                 |
| `hud/rockets.svg`        | Rocket           | Lorc       | amunicja: rakiety                                 |
| `hud/ammo-box.svg`       | Ammo box         | Sbed       | amunicja robiona w kilku kształtach               |
| `hud/bayonet.svg`        | Bayonet          | Skoll      | dodatek: doczepione ostrze                        |
| `hud/night-vision.svg`   | Night vision     | Delapouite | celownik noktowizyjny; znaczek noktowizji (75)    |
| `hud/plain-sight.svg`    | Semi-closed eye  | Lorc       | kafel „Wzrok”: zwykłe widzenie (29.11)            |
| `hud/thermal-vision.svg` | Heat haze        | Lorc       | celownik termowizyjny; znaczek termowizji (75)    |
| `hud/smartlink.svg`      | Processor        | Lorc       | dodatek: złącze smartguna                         |
| `hud/scope.svg`          | Crosshair        | Delapouite | dodatek: luneta                                   |
| `hud/attachment.svg`     | Gear hammer      | Lorc       | dodatek bez rozpoznanego efektu                   |
| `hud/shield.svg`         | Riot shield      | Lorc       | pancerz: tarcza                                   |
| `hud/casing.svg`         | Robot golem      | Lorc       | pancerna obudowa wieżyczki i drona (26.11)        |
| `hud/swap-bag.svg`       | Swap bag         | Lorc       | kafel okna „Wymiana” bez sylwetki rodzaju (64b)   |
| `hud/dog.svg`            | Sitting dog      | Delapouite | pies: oferta w Kompendium i u hodowcy (83c2)      |
| `hud/fangs.svg`          | Fangs            | Skoll      | Kły psa — kafel broni w belce (83c2)              |
| `hud/voice-bark.svg`     | Sonic shout      | Lorc       | belka psa „Głos”: Szczeknij (83c2)                |
| `hud/voice-growl.svg`    | Wolf head        | Lorc       | belka psa „Głos”: Warknij (83c2)                  |
| `hud/voice-whine.svg`    | Tear tracks      | Lorc       | belka psa „Głos”: Zaskomlij (83c2)                |
| `hud/voice-more.svg`     | Paw              | Lorc       | belka psa „Głos”: reszta dźwięków i gestów (83c2) |
| `hud/mode-manual.svg`    | Open palm        | Skoll      | belka psa „Sterowanie”: Ręcznie (83d)             |
| `hud/mode-auto.svg`      | Paw print        | Lorc       | belka psa „Sterowanie”: Samodzielnie (83d)        |
| `hud/order-attack.svg`   | Hound            | Lorc       | belka psa „Rozkaz”: Bierz go (83d)                |
| `hud/order-heel.svg`     | Whistle          | Delapouite | belka psa „Rozkaz”: Do nogi (83d)                 |
| `hud/order-search.svg`   | Sniffing dog     | Delapouite | belka psa „Rozkaz”: Szukaj (83d)                  |
| `hud/order-release.svg`  | Halt             | Skoll      | belka psa „Rozkaz”: Puść (83d)                    |
| `hud/order-quiet.svg`    | Speaker off      | Delapouite | belka psa „Rozkaz”: Cicho (83d)                   |
| `hud/order-guard.svg`    | Dog house        | Delapouite | belka psa „Rozkaz”: Pilnuj (83d)                  |
| `hud/order-free.svg`     | Jumping dog      | Delapouite | belka psa „Rozkaz”: Wolny (83d)                   |

Magazynki (wydłużony, bębnowy) używają `hud/ammo.svg`, pancerz poza tarczą — `hud/armor.svg`,
a pancerz na głowę i korpus naraz (zasada domowa MG z 24.11.2026) — jedną z trzech sylwetek po OB:
`hud/armor-light.svg`, `hud/armor-medium.svg`, `hud/armor-heavy.svg`. Dwie ostatnie są **złożone**:
przeskalowane ikony z tabeli wyżej, w środkowej z kurtką narysowaną przez MG (24.11).

## Filtry czatu (25.09.2026)

Cztery przełączniki w czarnym pasie nad czatem (Rozmowy, Rzuty, Walka, Stół), od 24.10 (etap 60a) piąty — „Ja”. Zastąpiły emoji,
które na czerni nie przyjmowały koloru motywu. Rysowane maską (`HudIcon`), czarne tło usunięte.
Licencja: CC BY 3.0.

| Plik                     | Oryginalna ikona | Autor      | Gdzie używana         |
| ------------------------ | ---------------- | ---------- | --------------------- |
| `hud/chat-bubble.svg`    | Chat bubble      | Delapouite | filtr czatu „Rozmowy” |
| `hud/d10.svg`            | D10              | Skoll      | filtr czatu „Rzuty”   |
| `hud/crossed-swords.svg` | Crossed swords   | Lorc       | filtr czatu „Walka”   |
| `hud/notebook.svg`       | Notebook         | Delapouite | filtr czatu „Stół”    |
| `hud/person.svg`         | Person           | Delapouite | filtr czatu „Ja”      |

## Akcje auta w grupie „Pojazd” lewej belki (`hud/`, etap 72d, 20.11.2026)

| Plik                     | Oryginalna ikona | Autor      | Gdzie używana              |
| ------------------------ | ---------------- | ---------- | -------------------------- |
| `hud/nitro.svg`          | Afterburn        | Lorc       | Nitro                      |
| `hud/steering-wheel.svg` | Steering wheel   | Delapouite | Manewr (szuflada Manewrów) |
| `hud/spikes.svg`         | Caltrops         | Delapouite | Zrzuć kolczatkę            |
| `hud/engine.svg`         | Car key          | Delapouite | Uruchom / Zgaś silnik      |
| `hud/road.svg`           | Road             | Delapouite | Mistrz prostej             |

## Cyborgizacje (`hud/cw-*`, etap 76b, 03.12.2026)

Ikona wszczepu na karcie postaci (sylwetka z oknami części ciała, etap 76) i przy wpisie
na liście Kompendium. Jedna sylwetka na **grupę po funkcji**, a nie na wpis: nazwy grup
zna `shared` (`CPRED_CYBERWARE_ICONS` w `cyberwareicons.ts`), a przydział wpisów do grup leży
poza repozytorium (`data/private/cpred/cyberware-icons.json`). Czarne tło usunięte jak w reszcie
katalogu. `cw-night`, `cw-thermal`, `cw-detector` i `cw-interface` to te same sylwetki co `hud/night-vision`,
`hud/thermal-vision`, `hud/scanner` i `jack-plug` — osobne pliki, żeby grupę dało się podmienić bez ruszania tamtych.
Licencja: CC BY 3.0.

| Plik                   | Oryginalna ikona | Autor      | Grupa                     |
| ---------------------- | ---------------- | ---------- | ------------------------- |
| `hud/cw-neural.svg`    | Brain stem       | Lorc       | Sprzęg neuralny           |
| `hud/cw-chip.svg`      | Microchip        | Lorc       | Czip, Gniazdo czipów      |
| `hud/cw-reflex.svg`    | Extra time       | Delapouite | Przyspieszenie odruchów   |
| `hud/cw-interface.svg` | Jack plug        | Delapouite | Złącza, uchwyt            |
| `hud/cw-recorder.svg`  | Video camera     | Delapouite | Rejestrator, kamera       |
| `hud/cw-eye.svg`       | Cyber eye        | Delapouite | Cyberoko                  |
| `hud/cw-scope.svg`     | Eye target       | Delapouite | Celownik, teleskop        |
| `hud/cw-night.svg`     | Night vision     | Delapouite | Widzenie w ciemności      |
| `hud/cw-thermal.svg`   | Heat haze        | Lorc       | Termowizja (etap 85)      |
| `hud/cw-display.svg`   | Crystal eye      | Lorc       | Wyświetlacz, obraz        |
| `hud/cw-flare.svg`     | Eye shield       | Lorc       | Ochrona przed oślepieniem |
| `hud/cw-ear.svg`       | Human ear        | Delapouite | Cyberaudio, słuch         |
| `hud/cw-radio.svg`     | Aerial signal    | Lorc       | Łączność                  |
| `hud/cw-detector.svg`  | Radar sweep      | Lorc       | Wykrywacz, analizator     |
| `hud/cw-arm.svg`       | Gauntlet         | Delapouite | Cyberręka                 |
| `hud/cw-hand.svg`      | Metal hand       | Lorc       | Dłoń, mocowanie           |
| `hud/cw-blade.svg`     | Wolverine claws  | Delapouite | Ostrze                    |
| `hud/cw-gun.svg`       | Gunshot          | Lorc       | Broń dystansowa           |
| `hud/cw-fist.svg`      | Brass knuckles   | Delapouite | Pięść                     |
| `hud/cw-shield.svg`    | Layered armor    | Lorc       | Tarcza, osłona            |
| `hud/cw-leg.svg`       | Robot leg        | Delapouite | Cybernoga, stopa          |
| `hud/cw-skin.svg`      | Fish scales      | Delapouite | Skóra, pokrycie           |
| `hud/cw-pocket.svg`    | Zipper           | Delapouite | Schowek pod skórą         |
| `hud/cw-organ.svg`     | Lungs            | Delapouite | Narząd, filtr             |
| `hud/cw-muscle.svg`    | Muscle up        | Lorc       | Mięśnie, ramownica        |
| `hud/cw-fashion.svg`   | Sparkles         | Delapouite | Cybermoda                 |
| `hud/cw-medscan.svg`   | Magnifying glass | Lorc       | Skaner                    |
| `hud/cw-deck.svg`      | Keyboard         | Delapouite | Cyberdek                  |
| `hud/cw-frame.svg`     | Skeleton inside  | Lorc       | Borgizacja, stelaż        |
