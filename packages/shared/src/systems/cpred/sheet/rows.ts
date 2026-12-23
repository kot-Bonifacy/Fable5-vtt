import type { CpredAmmoPattern } from '../ammo.js';
import type { CyberwareBodySlot, CyberwareInstall, CyberwareInstallation } from '../cyberware.js';
import type { ArmorLocation, CpredConditionalPenalty } from '../locations.js';
import type { CpredNetProgramProfile } from '../netrunning.js';
import type { CpredScopeSight } from '../scopesight.js';

/** A plain equipment-ish row (cyberware, and the base of the other rows). */
export interface CpredItemRow {
  id: string;
  name: string;
  notes: string;
  /**
   * Compendium entry this row came from (stage 13), e.g. "weapon.zgrzyt-9".
   * The row keeps its own copy of the numbers so a sheet stays readable when
   * the catalogue changes; the reference is what links it back to the card.
   */
  compendiumId?: string;
  /**
   * „Za pomocą tej specjalizacji dany przedmiot można ulepszyć tylko raz"
   * (s. 148, stage 30b) — id of the one Ulepszanie effect this thing carries.
   *
   * On the base row rather than on each kind, because the rulebook's list
   * reaches weapons, armour, gear and chrome alike, and „only once" is a
   * property of the *object*, not of the column it happens to sit in.
   */
  upgrade?: string;
  /**
   * Przy `exoticAmmo` — rodzaj amunicji niestandardowej, na który Technik
   * przebudował broń egzotyczną (wpis Kompendium). Jedzie z `upgrade`, także
   * przez wyjęcie wszczepu z bronią (`upgradestamp.ts`).
   */
  upgradeAmmoId?: string;
}

export interface CpredGearRow extends CpredItemRow {
  qty: number;
  /**
   * Co robi zużycie jednej sztuki — id środka z `CPRED_PHARMACEUTICALS`
   * (`pharma.antybiotyk` …). Nieobecne na zwykłym wierszu: łom nie zużywa się
   * przez to, że jest łomem.
   *
   * Na wierszu ekwipunku, a nie w osobnej tabeli karty, świadomie: dawka *jest*
   * przedmiotem — waży, kupuje się ją, ginie razem z plecakiem — i `qty` liczy
   * ją tak samo jak naboje. Osobna lista rozjechałaby się z ekwipunkiem przy
   * pierwszym „oddaję Rico dwie fiolki".
   */
  consumable?: string;
  /**
   * Pudełko amunicji (etap 46c) — wiersz wyposażenia, a nie osobna lista, żeby
   * przekazanie, łup, handel i półka handlarza działały bez nowej gałęzi.
   * `qty` liczy **naboje** (granaty, rakiety), nie paczki. Skleja się po
   * rodzaju i kalibrze, nie po nazwie ani wpisie (`cpredAmmoStockKeyOf`).
   */
  ammo?: CpredGearAmmo;
  /**
   * Klucz do pojemnika (etap 46b) — uchwyt `CpredContainer.keyId`, losowy, nie
   * id karty pojemnika (#40). Wydaje go MG („Wydaj klucz”); klucz na karcie
   * otwierającego otwiera zamek bez Testu.
   */
  key?: string;
  /**
   * Egzoszkielet podłączony do użytkownika (etap 59a) — „Podłączony do
   * ramownicy użytkownik ma BC 12” — albo gogle na głowie (etap 85). Liczy się wyłącznie na wierszu, który
   * `CPRED_CHROME_MODS` zna jako `needsConnected`; na każdym innym odpada przy
   * zapisie. Przełącza go właściciel jak założenie pancerza.
   */
  connected?: boolean;
  /**
   * Źródło światła wyjęte i zapalone (31.10.2026) — latarka, flara, światło
   * chemiczne. Liczy się wyłącznie na wierszu, który `cpredGearLightProfile`
   * zna; na każdym innym odpada przy zapisie. Przełącza go właściciel jak
   * podłączenie egzoszkieletu, a serwer niesie go na światło figur karty.
   */
  lit?: boolean;
  /**
   * Zużyte ładunki kriopompy (etap 71d2, G19) — liczy się wyłącznie na
   * wierszu, który `cpredIsCryopump` zna jako pompę; na każdym innym odpada
   * przy zapisie. Ładunków zostaje `cpredCryopumpCharges` (pojemność zależy
   * od Obsługi kriosystemów Medyka). Pisze go silnik (`character:cryo`).
   */
  cryoUsed?: number;
  /**
   * Etap 79d1 (B4): Umiejętność Czipu Umiejętności wyjętego do Wyposażenia —
   * czip pamięta, na co go nagrano, a ponowne włożenie znanego czipu nie
   * kosztuje UC. Pisze ją serwer przy wyjęciu; łata gracza jej nie zmieni
   * (`GEAR_FREE`). Bez Umiejętności (świeży czip z Kompendium) — brak pola.
   */
  skillId?: string;
  /**
   * Etap 79h2 (G13): id wiersza wszczepu ze schowkiem (Kieszeń podskórna,
   * schowek Wampirków), w którym ta sztuka siedzi — przeszukanie jej nie widzi.
   * Pisze wyłącznie `character:stash`; normalizacja zdejmuje schowek bez
   * wszczepu (`chromestash.ts`).
   */
  stash?: string;
  /**
   * Etap 80 (MG 09.12): chrom wycięty z ciała w terenie, jeszcze nieoczyszczony
   * przez Medyka — nie da się go wszczepić, handlarz daje za niego połowę.
   * Pisze go wyłącznie `chrome:cut`, zdejmuje usługa Medyka „Oczyszczenie”;
   * łata gracza go nie zmieni (`itemlocks.ts`). Tylko przy wierszu z wpisem.
   */
  dirty?: true;
  /**
   * Poprawka etapu 84 (MG 13.12): montaż tego wszczepu jest już opłacony —
   * nowy z Kompendium (operacja w cenie, s. 111) albo po „Oczyszczeniu”. Medyk
   * wszczepia go za 0 ed. Stawia `economy:buy` i `performClean`; znika razem
   * z wierszem przy montażu, więc wyjęty chrom wraca bez niego.
   */
  fittingPaid?: true;
}

/**
 * Co siedzi w pudełku (etap 46c).
 *
 * `calibre` to rodzina z pola „Amunicja” typu broni („C. Pistolet”,
 * „Granaty”), ta sama, którą wiersz broni drukuje w `ammoType` — decyzja MG
 * z 09.10: granat pasuje i do ręki, i do granatnika. `ammoId` to wpis
 * amunicji z efektami albo `null` dla zwykłej (wpis bez efektów też jest
 * „zwykłą”). `pattern` mówi, w jakiej paczce się go kupuje (s. 344).
 */
export interface CpredGearAmmo {
  ammoId: string | null;
  calibre: string;
  pattern: CpredAmmoPattern;
}

/**
 * A piece of chrome that is already in the body (stage 23a).
 *
 * Everything the rules need is copied off the catalogue entry at install time —
 * the family, the ceiling penalty, the slots — so the row answers „co to ze mną
 * robi" without a second lookup, and stays truthful after the GM edits the
 * table. What is *not* copied is the price: buying is stage 23b.
 */
export interface CpredCyberwareRow extends CpredItemRow, CyberwareInstallation {
  /** Humanity this piece actually cost when it went in — provenance. */
  humanityLoss?: number;
  /** Where it was fitted, for the sheet's line („Klinika"). */
  install?: CyberwareInstall;
  /**
   * Which box of page three the piece sits in (stage 27c) — the answer to
   * „które oko?", which stage 23a left to the prose because no rule reads it.
   *
   * Optional, and written by the player rather than the install: an eye or a
   * limb with none simply waits beside the silhouette to be placed, and every
   * other family has exactly one place it can go.
   */
  bodySlot?: CyberwareBodySlot;
  /**
   * Czip Umiejętności (etap 59a): którą Umiejętność niesie — id z
   * `skills.json`. Brak znaczy „czip jeszcze bez nazwy” i nie daje nic.
   * Gracz wpisuje ją raz, zmienia już tylko MG (`cpredPlayerItemPatchProblem`):
   * czip kupuje się na konkretną Umiejętność, a nie na każdą po kolei.
   */
  skillId?: string;
}

export interface CpredWeaponRow extends CpredItemRow {
  /** Damage notation, e.g. "3k6" — free text until the compendium (stage 12). */
  damage: string;
  /**
   * Rounds left in the magazine (stage 16). A single shot spends one, a burst
   * ten; at zero the weapon has to be reloaded before it fires again.
   */
  ammoCurrent: number;
  /**
   * Magazine size. Zero means „this weapon does not count rounds" — melee
   * weapons, and bows, whose arrows the rules explicitly do not track.
   */
  ammoMax: number;
  /** Ammunition loaded, as printed on the sheet ("Karabinowa", "Śrutowa"). */
  ammoType: string;
  /**
   * Kind of round in the magazine (stage 16g): a compendium id of an ammunition
   * entry, e.g. „ammo.armour-piercing". Absent means ordinary ammunition, which
   * has no entry because it has no effects („Nie ma cech specjalnych", s. 345).
   *
   * A second field beside `ammoType` rather than a replacement, because the two
   * answer different questions: `ammoType` is the calibre the sheet prints
   * („Karabinowa"), this is what the round *does*.
   */
  ammoId?: string;
  /** Rate of fire ("LA" on the Polish sheet). */
  rof: string;
  /**
   * Attachments bolted to this weapon, by compendium id (stage 31, s. 342).
   *
   * A list on the row rather than an inventory of its own, and the reason is
   * the one `ammoId` gives: an attachment is not carried, it is *fitted*. What
   * it does to the gun is read out of the catalogue at the moment the shot is
   * planned, so a GM editing the table changes every rifle in the campaign at
   * once — and an id the catalogue forgot simply frees its slot again.
   */
  attachmentIds?: string[];
  /**
   * Etap 79h2 (G13): id wiersza Ukrytej kabury, w której ta broń siedzi, gdy
   * nie jest w rękach — przeszukanie jej wtedy nie widzi (`chromestash.ts`).
   */
  stash?: string;
  /**
   * Rounds left in each bolted-on weapon, by attachment id (stage 31).
   *
   * The underbarrels carry their own magazine — „jako Granatnik z tylko jednym
   * granatem w magazynku" — and it is not the host's: firing the launcher must
   * not empty the rifle. A map rather than one number because the row does not
   * get to assume there is only ever one such attachment, even though the slot
   * arithmetic currently makes it so.
   */
  attachmentAmmo?: Record<string, number>;
  /**
   * Kind of round loaded in each bolted-on weapon, by attachment id (02.09).
   *
   * The host's `ammoId` cannot answer this: the rifle is holding rifle rounds
   * and the launcher under it is holding a grenade, and until this field
   * existed the underbarrel was hard-wired to ordinary ammunition — which meant
   * **no smoke and no gas could ever be fired from it**, the one delivery the
   * rules give those rounds („Amunicja dymna", s. 345). A map for the reason
   * `attachmentAmmo` is one: the row does not get to assume there is only ever
   * one such attachment.
   */
  attachmentAmmoId?: Record<string, string>;
  /**
   * „Broń niskiej jakości zaczyna źle działać zawsze, gdy dojdzie do Krytycznej
   * Porażki … Dopóki w ramach Akcji nie usuniesz usterki, broń nie nadaje się
   * do użytku" (s. 244).
   *
   * On the row rather than derived, because a jam is a fact about *this* gun at
   * *this* moment — the catalogue says the Dai Lung is poor quality, the row
   * says today's one is currently a paperweight. Absent means working, which is
   * what every weapon that is not of poor quality always is.
   */
  jammed?: boolean;
  /**
   * Celownik tej broni patrzy w tym trybie (zlecenie MG z 29.11.2026, od
   * etapu 85 z nazwą trybu zamiast `nightSightOn: true`) — noktowizyjny albo
   * termowizyjny, wbudowany (Gunmart Midnight Defender) albo dołożony.
   *
   * Działa tylko w rękach i tylko w tym trybie: wtedy figura widzi na ciemnej
   * scenie jak z cyberokiem (`cpredSheetSenses`), a planer ataku zeruje kary
   * za ciemność i dym. Brak pola to wyłączony. Gracz nie zmienia go łatą karty (`WEAPON_FREE` go nie
   * ma) — ustawia go wyłącznie serwer razem z trybem wzroku (`vision:mode`,
   * `weapon:draw`), sprawdziwszy, że celownik tego trybu na broni jest.
   */
  sightOn?: CpredScopeSight;
  /**
   * Etap 79e1 (M9): wiersz cyberbroni — klucz z `CPRED_CHROME_WEAPONS`
   * (`cyberweapons.ts`). Pisze go wyłącznie normalizacja karty razem z id
   * `chrome:<id wszczepu>`; czytają go `cpredChromeWeaponResolved` (ręce,
   * jakość, ukrycie) i reguła wolnej dłoni (`cpredChromeWeaponReady`).
   */
  chromeWeapon?: string;
}

export interface CpredArmorRow extends CpredItemRow {
  /** Stopping Power the piece has when undamaged ("OB" on the Polish sheet). */
  sp: number;
  /** SP left after ablation; repairs put it back up to `sp`. */
  spCurrent: number;
  /**
   * „Prowizorka" holding this piece together (s. 147, stage 30b): what its
   * ablated SP was before the Technik patched it, so the button that ends the
   * bodge knows where to put it back. Absent on every piece nobody bodged.
   *
   * Od etapu 71d1 (G12) łata niesie terminy jak efekt czasowy — rundę
   * trwającej walki i minutę zegara świata — i puszcza sama
   * (`cpredFieldRepairExpired`). Łata sprzed 71d1 ich nie ma.
   */
  fieldRepair?: {
    restoredFrom: number;
    minutes: number;
    expiresAtRound?: number;
    expiresAtMinute?: number;
  };
  /**
   * Prowizorka już raz puściła (etap 71c0, TEC-06): „nie można go ponownie
   * tymczasowo naprawić, dopóki nie zostanie zupełnie naprawiony w zwykły
   * sposób” (s. 147). Znacznik znika sam, gdy bieżące OB wróci do pełnego —
   * to jest „zupełna naprawa” (↻ MG, a od 71c2 Test naprawy) — w czytniku
   * karty, więc żadna ścieżka zapisu nie musi o nim pamiętać.
   */
  fieldRepairSpent?: true;
  /** Where it is worn — decides which hit it stops (stage 15). */
  location: ArmorLocation;
  /**
   * Sztuka z kapturem (zasada domowa MG z 24.11.2026, `armorFitsHeadAndBody`):
   * stoi na korpusie i chroni też głowę jednym OB. Tylko przy `location: 'body'`.
   */
  coversHead?: true;
  /** Carried but not worn armor protects nothing; absent means worn. */
  equipped?: boolean;
  /**
   * Penalty this piece puts on REF/ZW/RUCH, as a negative number (stage 14c).
   * Copied from the catalogue when the armor is bought, like `sp` — so a
   * hand-edited one-off („ta kurtka ma podszewkę") stays hand-edited.
   */
  penalty?: number;
}

/**
 * A Critical Injury the character currently suffers (stage 15). The row keeps
 * its own copy of the name and effect so the sheet stays readable even if the
 * GM later edits the injury table.
 */
export interface CpredCriticalInjuryRow {
  /** Compendium id of the injury (`criticalInjury.zapadniete-pluco`). */
  id: string;
  name: string;
  effect: string;
  /** The 2d6 value that drew it — shown on the sheet as provenance. */
  rolled?: number;
  /**
   * Ranę **nazwał** efekt, nikt jej nie wyrzucił (naprawa 31.08): ręka MG
   * („Nadaj ranę"), gaz łzawiący, granat hukowy, broniona strefa, Celowanie
   * w nogę. Karta pokazuje wtedy chip „nadana" zamiast „2k6 = N".
   *
   * Osobna flaga, a nie `rolled: 0` ani wynik z wpisu kompendium, bo obie te
   * drogi kłamią: pierwsza gubi prowieniencję, druga drukuje rzut, którego nie
   * było — a to jest dokładnie ta zasada, którą gałąź Celowania w nogę
   * egzekwowała od 08.08 kasując `rolled`.
   */
  assigned?: boolean;
  /** Some injuries make every later Death Save harder. */
  deathSavePenalty?: number;
  /**
   * RUCH this injury costs, as a negative number (stage 14c): a collapsed lung
   * is −2, a broken leg −4, a severed one −6. Copied from the compendium when
   * the injury is drawn, so editing the table never rewrites old wounds.
   */
  movePenalty?: number;
  /**
   * Machine effects the turn hooks enforce (stage 14e). All four are copied
   * from the compendium with the rest of the row, so the tracker never needs a
   * table of injury names — a GM's own row works exactly like a printed one.
   */
  /** „W swojej kolejnej Turze nie możesz wykonać Akcji" (Uraz kręgosłupa). */
  noActionNextTurn?: boolean;
  /** Walking more than 4 m costs the next turn's Move Action (the ears). */
  noMoveAfterRun?: boolean;
  /** Walking more than 4 m re-opens the wound at the end of the turn. */
  dotAfterRun?: boolean;
  /** „Nie możesz Unikać ataków" (Odcięta noga). */
  noDodge?: boolean;
  /** Flat penalty to every Check made from the sheet („−2 do wszystkich Akcji"). */
  actionPenalty?: number;
  /**
   * What a head hit multiplies by while this wound lasts — „Pęknięta czaszka"
   * makes it ×3 instead of ×2 (s. 188). Copied from the compendium with the
   * rest of the row, so retyping the table never un-cracks an old skull.
   */
  headDamageMultiplier?: number;
  /**
   * „−4, ale tylko wtedy, gdy…" — a penalty whose condition no VTT can check
   * (the hand that holds the gun, whether this Check involves speaking).
   * Carried as a number plus the rulebook's own wording, and applied by
   * whoever rolls: the dialog offers it as one click, nothing subtracts it.
   */
  conditionalPenalty?: CpredConditionalPenalty;
  /**
   * „Łatanie" and „Leczenie" as the table prints them (stage 30b) — the two
   * sentences that say what it takes to get this wound off, e.g. „Ratownictwo
   * medyczne PT 15 lub Chirurgia PT 13".
   *
   * Copied onto the row with every other effect, and for the same reason: the
   * wound has to stay treatable after the GM retypes the compendium entry it
   * came from. Kept as the printed sentence rather than a parsed pair of
   * numbers, because a GM's own row is written in exactly this shape and
   * `cpredParseCare` reads both the same way.
   */
  quickFix?: string;
  treatment?: string;
  /**
   * This wound heals by itself (stage 16h) — tear gas and a flashbang leave
   * „Uraz oka" and „Uraz ucha" for a minute, not for a surgeon.
   *
   * The row is otherwise an ordinary injury and is enforced by exactly the same
   * flags, which is the point: a temporary „Uraz ucha" stops a run for the same
   * reason a permanent one does. What differs is only who takes it off — the
   * round counter, or the GM's card when no fight is running.
   */
  timed?: CpredTimedInjury;
  /**
   * „Łatanie niweluje efekt rany do końca dnia" (s. 223) — the wound is still
   * there, its effects are not.
   *
   * A flag rather than a second list, because everything the row carries stays
   * true of it: the sentence on the card, the treatment that would take it off
   * for good, the provenance. What changes is only whether the engine reads its
   * effects, and that is one question asked in one place —
   * `cpredActiveInjuries`. Comes off when the day does, and since the VTT has
   * no clock past the round counter (16h), that means the GM's own click.
   */
  patched?: CpredPatchedInjury;
}

/** Who patched the wound up, and when — provenance for the chip on the card. */
export interface CpredPatchedInjury {
  /** Skill it was patched with („Ratownictwo medyczne"), for the chip's title. */
  skill: string;
  /** Name of whoever rolled it — „Kai" or „MG". */
  by: string;
}

/** When a self-healing wound comes off, and what put it there (stage 16h). */
export interface CpredTimedInjury {
  /** Round of the running combat it expires at; absent outside a fight. */
  expiresAtRound?: number;
  /** „Amunicja hukbłyskowa" — provenance, shown on the sheet and the card. */
  source: string;
  /** Seconds of fiction it lasts, for the label. */
  durationS: number;
}

/**
 * One thing the character is known for on the Street (stage 23c).
 *
 * Lives here rather than in `reputation.ts` for the same reason
 * `CpredCriticalInjuryRow` does: it is a row of the sheet, and the sheet's own
 * module must stay importable without dragging the rules in behind it. What the
 * rows *mean* — which one is current, what sign it takes in a Konfrontacja — is
 * `reputation.ts`, which reads this type and never the other way round.
 *
 * The date is stored, not derived: „kiedy" is half the answer to „za co", and a
 * list a GM can read back as a career needs it.
 */
export interface CpredReputationSource {
  id: string;
  /** 1–10 off the rulebook's table. */
  level: number;
  /** „Koncert w Afterlife, o którym mówiło całe Watson." */
  note: string;
  /**
   * This is what they are *infamous* for — cowardice, betrayal, walking out on
   * an ally. RAW: such a deed still gets a level, people still recognise them
   * for it, and the number turns negative in a Konfrontacja.
   */
  notorious?: boolean;
  /** ISO date of the deed (`2026-08-09`), as the GM entered it. */
  at?: string;
}

/**
 * What a deck holds, and how much room is left (stage 26a).
 *
 * The slot count is stored rather than looked up, for the same reason a weapon
 * row stores its damage: „Kombinezon Bodyweight" and a deck built into a
 * cyberarm each add a slot (s. 208), and the GM has to be able to say so
 * without the catalogue growing a rule for every combination.
 */
export interface CpredCyberdeck {
  /** Catalogue row the deck came from, e.g. „gear.cyberdek-zwyklej-jakosci". */
  compendiumId?: string;
  name: string;
  slots: number;
  installed: CpredNetInstallRow[];
  /**
   * Ulepszanie Technika, które dek niesie z wiersza Wyposażenia (etap 71d1) —
   * jedzie z nim przez podpięcie i odpięcie; „Dodatkowe gniazdo” jest już
   * policzone w `slots`.
   */
  upgrade?: string;
  /**
   * Etap 79e2 (REK-03): dek wbudowany w cyberrękę wszczepem Cyberdek — id
   * wiersza tego wszczepu. Wbudowanego deku nie odpina się ani nie podpina
   * innego w jego miejsce; wyjęcie wszczepu dek niszczy, a zawartość gniazd
   * wraca do Wyposażenia (`cpredDestroyBuiltInDeck`). Gniazdo z wszczepu jest
   * już policzone w `slots`.
   */
  builtIn?: string;
}

/** What kind of thing occupies a deck slot. */
export const NET_INSTALL_KINDS = ['program', 'hardware'] as const;
export type NetInstallKind = (typeof NET_INSTALL_KINDS)[number];

/**
 * One thing loaded into a deck slot: a Program, or a Hardware Upgrade.
 *
 * The Program's numbers are copied in at load time — same rule as every other
 * row on this sheet — so a deck stays readable after the GM edits the
 * catalogue, and stage 26b never has to reach back into the compendium mid-run.
 */
export interface CpredNetInstallRow extends CpredItemRow {
  kind: NetInstallKind;
  /** Slots taken: one normally, two for Black ICE and some upgrades. */
  slotCost: number;
  /** Copied off the catalogue row; absent for hardware upgrades. */
  program?: CpredNetProgramProfile;
}
