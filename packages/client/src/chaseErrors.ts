import { animalRefusalText } from './animal-errors.js';

/** Zdania odmów `vehicle:seat` i reszty zdarzeń auta. */
export function chaseErrorText(code: string | undefined): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  switch (code) {
    case 'SEAT_TAKEN':
      return 'Ten fotel jest już zajęty.';
    case 'DRIVER_SEAT_FORBIDDEN':
      return 'Za kierownicą siada właściciel auta albo ten, komu na to pozwoli.';
    case 'VEHICLE_SWITCH_GM_ONLY':
      return 'Do innego auta przesadza tylko MG.';
    case 'IN_VEHICLE':
      return 'Postać siedzi w aucie i jedzie razem z nim — przesiąść się albo wysiąść (gdy auto stoi) możesz przez menu auta.';
    case 'VEHICLE_MOVING':
      return 'Auto jedzie — wysiąść można dopiero, gdy stanie.';
    case 'EXIT_BLOCKED':
      return 'Wokół auta nie ma wolnego miejsca — wysiadkę rozstrzyga MG.';
    case 'NOT_IN_VEHICLE':
      return 'Ta postać nie siedzi w aucie.';
    case 'NOT_A_CHASE':
      return 'Auta stawia się tylko na scenie pościgu.';
    case 'FORBIDDEN':
      return 'Nie możesz tego zrobić z tym autem.';
    case 'NOT_DRIVER':
      return 'Auto prowadzi ten, kto siedzi za kierownicą.';
    case 'DRIVER_INCAPABLE':
      return 'Kierowca nie jest w stanie prowadzić — ktoś musi się przesiąść.';
    case 'VEHICLE_NOT_RACING':
      return 'To auto odpadło z pościgu — wróci, gdy MG je przywróci.';
    case 'VEHICLE_NOT_STARTED':
      return 'Silnik jest zgaszony — najpierw uruchom auto.';
    case 'VEHICLE_OUT_OF_CONTROL':
      return 'Kierowca stracił panowanie nad autem — do końca rundy jedzie samo.';
    // Etap 72: jazda w turze kierowcy.
    case 'USE_COCKPIT':
      return 'W walce auto prowadzi się z grupy „Pojazd” w lewej belce: gaz, hamulec, pas i „Jedź”.';
    case 'DRIVE_COMBAT_ONLY':
      return 'Gaz, hamulec i pasy działają w walce — poza nią szyk ustawia MG.';
    case 'DRIVER_NOT_IN_COMBAT':
      return 'Kierowcy nie ma w kolejce — auto jedzie samo na początku rundy.';
    case 'STRAIGHT_TURN_SPENT':
      return '„Mistrz prostej” tylko na początku tury — zanim wydasz Akcję albo Akcję Ruchu.';
    case 'MANEUVER_CALL_PENDING':
      return 'MG wzywa do Manewru — najpierw go wykonaj.';
    case 'ALREADY_DROVE':
      return 'Auto przejechało już w tej rundzie.';
    case 'AT_MAX_SPEED':
      return 'Auto jedzie już najszybciej, jak umie.';
    case 'STANDING':
      return 'Auto stoi — nie ma czego hamować.';
    case 'LANE_EDGE':
      return 'Tam kończy się jezdnia.';
    case 'CANT_SLOW_BEHIND':
      return 'Zwykły hamulec nie wystarczy — zostaje taran, zmiana pasa albo Manewr.';
    case 'NITRO_AFTER_DRIVE':
      return 'Nitro odpala się przed „Jedź” — auto przejechało już w tej rundzie.';
    case 'NO_MOVE_LEFT':
      return 'Kierowca wydał już Akcję Ruchu w tej turze — zostaje jazda prosto.';
    case 'RAM_USED':
      return 'Kierowca taranował już w tej turze — jeden taran na turę.';
    case 'NO_NITRO':
      return 'W tym aucie nie zostało Nitro.';
    case 'NITRO_COMBAT_ONLY':
      return 'Nitro odpala się w walce — poza nią auto jedzie bez budżetu.';
    case 'BOT_CANNOT_DRIVE':
      return 'Bot jedzie tylko jako pasażer — nie prowadzi.';
    case 'NOT_YOUR_TURN':
      return 'To nie jest twoja tura.';
    // Etap 72c: Wyścig na początku rundy.
    case 'RACE_NOT_WAITING':
    case 'RACE_NOT_FOUND':
      return 'Ten Wyścig jest już rozstrzygnięty.';
    // Etap 72f3: plan rund.
    case 'PLAN_NOT_WAITING':
    case 'PLAN_NOT_FOUND':
      return 'To zdarzenie planu jest już rozstrzygnięte.';
    case 'PLAN_ALREADY_IN_CHASE':
      return 'To auto jest już w pościgu — pomiń zdarzenie albo odłóż je o rundę.';
    case 'PLAN_NO_DRIVERS':
      return 'W kadrze nie ma auta z kierowcą, które zna ten Manewr.';
    case 'NO_ACTION_LEFT':
      return 'Nie masz już Akcji w tej turze.';
    // Etap 65d1: PUK 0.
    case 'VEHICLE_WRECKED':
      return 'Auto jest wrakiem — nie pojedzie, dopóki ktoś go nie naprawi.';
    // Etap 65d2: Manewr, taranowanie i bronie pokładowe.
    case 'UNKNOWN_MANEUVER':
      return 'Ten Manewr nie pasuje do tego pojazdu.';
    case 'MOUNT_DRIVER_ONLY':
      return 'Z broni pokładowej strzela kierowca tego auta.';
    case 'MOUNT_AUTOFIRE_ONLY':
      return 'Pokładowy karabin maszynowy strzela tylko Ogniem ciągłym.';
    case 'MOUNT_FRONT_ONLY':
      return 'Ta broń pokładowa razi tylko cele przed pojazdem.';
    case 'MOUNT_RELOAD_MOVING':
      return 'Broni pokładowej nie da się przeładować w czasie jazdy — zgaś silnik albo zatrzymaj drogę.';
    // Etap 65e: przeszkody i kolczatka.
    case 'OBSTACLE_COMBAT_ONLY':
      return 'Przeszkody wypuszcza się w walce — poza nią nie ma rund, więc droga ich nie przesuwa.';
    case 'OBSTACLE_PENDING':
      return 'Przed autem stoi przeszkoda — najpierw Gwałtowny skręt, Nagłe zatrzymanie albo taranowanie.';
    case 'OBSTACLE_NOT_BLOCKING':
      return 'Ta przeszkoda już na nikogo nie czeka.';
    case 'OBSTACLE_NOT_FOUND':
      return 'Tej przeszkody już nie ma na drodze.';
    case 'OBSTACLE_NO_ROOM':
      return 'Przed tym autem nie ma już kadru — przeszkoda stanęłaby za przednią krawędzią.';
    case 'NO_SPIKES':
      return 'W wyrzutni nie zostało kolczatek na ten pościg.';
    case 'SPIKES_COMBAT_ONLY':
      return 'Kolczatkę zrzuca się w walce, z tury kierowcy.';
    // Etap 72e: zamiar i autopilot.
    case 'PLAYER_DRIVES':
      return 'Za kierownicą siedzi postać gracza — to auto prowadzi gracz, nie autopilot.';
    case 'INTENT_TARGET_NEEDED':
      return 'Ten zamiar potrzebuje innego auta w pościgu jako celu.';
    default:
      return `Nie udało się: ${code ?? 'nieznany błąd'}.`;
  }
}
