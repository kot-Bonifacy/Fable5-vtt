import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  CPRED_CHROME_SERVICES,
  CPRED_CHROME_SERVICE_LABELS,
  CPRED_MELEE_REACH_M,
  CYBERWARE_TYPE_LABELS,
  HUMANITY_THERAPY_DEFINITIONS,
  ROLE_GM,
  cpredChromeBill,
  cpredChromeSlotLabel,
  cpredCyberwareIcon,
  cyberwareFitsSpot,
  cyberwareHumanityMaxPenalty,
  cyberwarePlacedSlot,
  cyberwareSpotBodySlot,
  isCyberwareBodySlot,
  metresForRules,
  reachMetresBetweenTokens,
  type ChromeOfferResult,
  type CompendiumEntry,
  type CpredChromeItem,
  type CpredChromeService,
  type CyberwareBodySlot,
  type CyberwareEntry,
  type CyberwareType,
} from '@vtt/shared';
import {
  chromeClinicFocusItemId,
  chromeClinicSpotLabel,
  sortChromeShelfItems,
  visibleChromeClinicTabs,
  type ChromeClinicSort,
} from '../chrome-clinic-ui.js';
import { slotsWord } from '../compendium-chrome-ui.js';
import { noteAck } from '../notices.js';
import { chromeErrorText, chromeOffer, chromeOperate } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useChromeClinicStore } from '../stores/chromeClinicStore.js';
import { COMBAT_LOCKED_HINT, useCombatLocked, useCombatStore } from '../stores/combatStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { useHelpStore } from '../stores/helpStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { useWindowPlacement } from '../window-placement.js';
import {
  CHROME_CLINIC_WINDOW_KEY,
  useWindowLayer,
  useWindowStackStore,
} from '../stores/windowStackStore.js';
import { firstSentence } from './CyberwareBody.js';
import { BuiltInPicker, defaultBuiltIn } from './BuiltInPicker.js';
import { ChipSkillPicker, defaultChipSkill } from './ChipSkillPicker.js';
import { CounterHaggle } from './exchange/CounterHaggle.js';
import { formatEd } from './exchange/items.js';
import { openMerchantAtToken } from './exchange/open.js';
import { HudIcon } from './HudIcon.js';
import { WindowResizeGrip } from './WindowResizeGrip.js';

/**
 * „🦾 Cyborgizacje…” — chrom u Medyka z Chirurgią stojącego obok (etap 77c,
 * rozbudowane w etapie 84b; zasady w `shared/systems/cpred/chromeclinic.ts`).
 *
 * Cztery stałe zakładki usług (`Z półki`, `Z plecaka`, `Wyjęcie`, `Terapia`)
 * oraz dwie dynamiczne (`Oczyszczenie`, `Z ciała`), widoczne wyłącznie gdy
 * niosą co najmniej jedną pozycję (decyzja MG #3 z 11.12). Na półce Medyka-NPC-a
 * Fixer może się targować o rabaty procentowe (`CounterHaggle` z `onlyBuyDiscount`,
 * decyzja MG #2), a czipy „Bez operacji” mają dodatkowy przycisk „Kup do plecaka”
 * (decyzja MG #1).
 *
 * Zamówienie to jedna pozycja naraz. Rachunek liczy ta sama `cpredChromeBill`,
 * którą serwer sprawdza zapłatę, a cena jedzie jako `expectPrice`.
 */

const SORT_LABELS: Record<ChromeClinicSort, string> = {
  default: 'Domyślnie (rodzinami)',
  name: 'Nazwa',
  price: 'Cena',
  uc: 'UC',
};

/** Na co klika przycisk zamówienia — słowo zależy od usługi. */
const ORDER_VERBS: Record<CpredChromeService, string> = {
  shelf: 'Kup i wszczep',
  backpack: 'Wszczep',
  clean: 'Oczyść',
  remove: 'Wyjmij',
  therapy: 'Terapia',
  harvest: 'Wyjmij z ciała',
};

const EMPTY_TABS: Record<CpredChromeService, string> = {
  shelf: 'Ten Medyk nie ma chromu na półce.',
  backpack: 'W Wyposażeniu nie ma wszczepów — kupisz je w Kompendium.',
  clean: 'W Wyposażeniu nie ma brudnego chromu — taki daje wycięcie z ciała w terenie.',
  remove: 'Nie ma czego wyjmować.',
  therapy: 'Terapii tu nie ma.',
  harvest:
    'Przy Medyku nie leży ciało z chromem — NPC musi leżeć albo nie żyć na wyciągnięcie ręki Medyka.',
};

function blockText(item: CpredChromeItem, slot?: CyberwareBodySlot): string | null {
  return item.blocked ? chromeErrorText(item.blocked, slot) : null;
}

function cyberwareEntry(
  entries: Record<string, CompendiumEntry>,
  id: string | undefined,
): CyberwareEntry | undefined {
  const entry = id ? entries[id] : undefined;
  return entry?.category === 'cyberware' ? entry : undefined;
}

/** Zapis gniazd wybranej pozycji do paska szczegółów. */
function slotsMetaLabel(item: CpredChromeItem): string | null {
  if (item.slotsProvided !== undefined) {
    return item.slotsProvided > 0
      ? `daje ${item.slotsProvided} ${slotsWord(item.slotsProvided)}`
      : 'bez gniazd opcji';
  }
  if (item.chip) return 'w Gnieździe czipów';
  if (item.slotCost !== undefined) {
    return item.slotCost === 0
      ? 'bez gniazda'
      : `zajmuje ${item.slotCost} ${slotsWord(item.slotCost)}`;
  }
  return null;
}

/** Zapis UC i kary do sufitu maks. Człowieczeństwa dla montażu. */
function ucMetaLabel(entry: CyberwareEntry): string {
  const penalty = cyberwareHumanityMaxPenalty(entry);
  const dice = entry.humanityLoss
    ? `${entry.humanityLoss}${entry.humanityLossHalved ? '/2' : ''}`
    : null;
  const cost =
    dice ?? (entry.humanityLossFixed !== undefined ? String(entry.humanityLossFixed) : '0');
  return penalty > 0 ? `UC ${cost} (maks. −${penalty})` : `UC ${cost}`;
}

export function ChromeClinicWindow() {
  const surgeonTokenId = useChromeClinicStore((s) => s.surgeonTokenId);
  const focus = useChromeClinicStore((s) => s.focus);
  const nonce = useChromeClinicStore((s) => s.nonce);
  const close = useChromeClinicStore((s) => s.close);
  const setSpot = useChromeClinicStore((s) => s.setSpot);
  const clearSpot = useChromeClinicStore((s) => s.clearSpot);
  const tokens = useTokenStore((s) => s.tokens);
  const scene = useSceneStore((s) => s.effectiveScene);
  const entries = useCompendiumStore((s) => s.entries);
  const user = useAuthStore((s) => s.user);
  const fightOn = useCombatStore((s) => (s.combat?.round ?? 0) >= 1);
  const inCombat = useCombatLocked();
  const placement = useWindowPlacement('chromeclinic', () => ({ x: 300, y: 100 }));
  const layer = useWindowLayer(CHROME_CLINIC_WINDOW_KEY);
  const isGm = user?.role === ROLE_GM;
  const surgeon = surgeonTokenId ? tokens[surgeonTokenId] : undefined;

  // Pacjenci na wyciągnięcie ręki od Medyka — serwer i tak mierzy sam. Sam
  // Medyk stoi na końcu (sam sobie wszczepi tylko z galerii, s. 226).
  const candidates = useMemo(() => {
    if (!surgeon || !scene || surgeon.sceneId !== scene.id) return [];
    const near = Object.values(tokens).filter(
      (token) =>
        token.id !== surgeon.id &&
        token.sceneId === surgeon.sceneId &&
        typeof token.characterId === 'string' &&
        token.characterId !== surgeon.characterId &&
        !token.container &&
        (isGm || token.ownerId === user?.id) &&
        metresForRules(reachMetresBetweenTokens(token, surgeon, scene)) <= CPRED_MELEE_REACH_M,
    );
    const self =
      typeof surgeon.characterId === 'string' && (isGm || surgeon.ownerId === user?.id)
        ? [surgeon]
        : [];
    return [...near, ...self];
  }, [tokens, surgeon, scene, isGm, user?.id]);

  const [patientId, setPatientId] = useState<string | null>(null);
  const patientToken =
    candidates.find((token) => token.characterId === patientId) ?? candidates[0] ?? null;
  const characterId = patientToken?.characterId ?? null;
  // Karta pacjenta po zabiegu, zapłacie albo targu — oferta liczy się od nowa.
  const sheetStamp = useCharacterStore((s) =>
    characterId ? (s.characters[characterId]?.data ?? null) : null,
  );

  const [offer, setOffer] = useState<ChromeOfferResult | null>(null);
  const [loadingOffer, setLoadingOffer] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [tab, setTab] = useState<CpredChromeService | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [slotChoice, setSlotChoice] = useState<CyberwareBodySlot | null>(null);
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState<CyberwareType | ''>('');
  const [hideBlocked, setHideBlocked] = useState(false);
  const [sortBy, setSortBy] = useState<ChromeClinicSort>('default');
  const [descExpanded, setDescExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  /** Etap 79d2 (B8): Umiejętność Czipu Umiejętności wybrana dla zaznaczonej pozycji. */
  const [chipSkillPick, setChipSkillPick] = useState<string | null>(null);
  // Etap 79e2: broń albo dek do wbudowania w rękę — wybór przed zapłatą.
  const [builtInPick, setBuiltInPick] = useState<string | null>(null);
  /** Etap 79h2: po zabiegu z ciała oferta liczy się od nowa (ciało straciło wiersz). */
  const [refresh, setRefresh] = useState(0);
  /**
   * Etap 84b: po montażu podstawy przy aktywnym `spot.kind === 'foundation'`
   * czekamy na aktualizację karty — jeśli podstawa weszła w to pudełko, filtr
   * przechodzi automatycznie na opcje (`kind: 'option'`).
   */
  const [awaitingFoundationIn, setAwaitingFoundationIn] = useState<CyberwareBodySlot | null>(null);

  // Każde otwarcie ustawia okno od nowa: pacjent, zakładka i zaznaczenie z wejścia.
  useEffect(() => {
    setPatientId(focus.characterId ?? null);
    setTab(focus.tab ?? null);
    setSelectedId(chromeClinicFocusItemId(focus));
    setSlotChoice(null);
    setChipSkillPick(null);
    setBuiltInPick(null);
    setQuery('');
    setFamily('');
    setHideBlocked(false);
    setSortBy('default');
    setDescExpanded(false);
    setPending(null);
    setAwaitingFoundationIn(null);
  }, [nonce]);

  // Zmiana Medyka albo pacjenta zrzuca starą ofertę, żeby nie wyzerować zakładki
  // `focus.tab` (np. dynamicznego „Oczyszczenia”) zanim przyjdzie świeża odpowiedź.
  useEffect(() => {
    setOffer(null);
    setPending(null);
    setAwaitingFoundationIn(null);
  }, [surgeonTokenId, characterId]);

  useEffect(() => {
    if (!surgeonTokenId || !characterId) {
      setOffer(null);
      setLoadingOffer(false);
      return;
    }
    let alive = true;
    setLoadingOffer(true);
    void chromeOffer({ surgeonTokenId, characterId }).then((ack) => {
      if (!alive) return;
      setLoadingOffer(false);
      if (ack.ok && ack.data) {
        setOffer(ack.data);
        setRefusal(null);
      } else {
        setOffer(null);
        setRefusal(ack.ok ? null : chromeErrorText(ack.error));
      }
    });
    return () => {
      alive = false;
    };
  }, [surgeonTokenId, characterId, sheetStamp, surgeon?.chromeClinic, refresh, nonce]);

  const spot = focus.spot;
  const spotSlot = spot ? cyberwareSpotBodySlot(spot) : undefined;

  // Etap 84b: gdy karta po udanym montażu ma już podstawę w oczekiwanym pudełku,
  // filtr miejsca przechodzi automatycznie z podstawy na opcje tego pudełka.
  useEffect(() => {
    if (!awaitingFoundationIn || !sheetStamp) return;
    if (
      spot?.kind === 'foundation' &&
      spot.window === awaitingFoundationIn &&
      sheetStamp.cyberware.some(
        (row) => row.foundation === true && cyberwarePlacedSlot(row) === awaitingFoundationIn,
      )
    ) {
      setSpot({ window: awaitingFoundationIn, kind: 'option' });
      setTab(null);
      setSelectedId(null);
      setAwaitingFoundationIn(null);
    }
  }, [awaitingFoundationIn, sheetStamp, spot, setSpot]);

  /** Pozycje zakładki po miejscu z „+” — bez szukania i rodziny (te są tylko na półce). */
  const byTab = useMemo(() => {
    const lists = Object.fromEntries(
      CPRED_CHROME_SERVICES.map((service) => [service, [] as CpredChromeItem[]]),
    ) as Record<CpredChromeService, CpredChromeItem[]>;
    for (const item of offer?.items ?? []) {
      if (spot && (item.service === 'shelf' || item.service === 'backpack')) {
        const entry = cyberwareEntry(entries, item.entryId);
        if (entry && !cyberwareFitsSpot(entry, spot)) continue;
      }
      lists[item.service].push(item);
    }
    return lists;
  }, [offer, entries, spot]);

  const visibleTabs = useMemo(() => visibleChromeClinicTabs(byTab), [byTab]);

  // Jeśli aktywna zakładka dynamiczna (`Oczyszczenie` / `Z ciała`) właśnie opustoszała,
  // wracamy na pierwszą dostępną zakładkę (dopiero po wczytaniu oferty, żeby nie
  // kasować `focus.tab` przed odpowiedzią serwera).
  useEffect(() => {
    if (offer !== null && !loadingOffer && tab !== null && !visibleTabs.includes(tab)) {
      setTab(null);
      setSelectedId(null);
    }
  }, [offer, loadingOffer, tab, visibleTabs]);

  // Zakładka bez wyboru z wejścia: przy „+” plecak, gdy coś w nim pasuje,
  // inaczej pierwsza niepusta spośród widocznych.
  const activeTab: CpredChromeService =
    tab !== null && visibleTabs.includes(tab)
      ? tab
      : spot && byTab.backpack.length > 0
        ? 'backpack'
        : (visibleTabs.find((service) => byTab[service].length > 0) ?? 'shelf');

  const families = useMemo(() => {
    const seen = new Set<CyberwareType>();
    for (const item of byTab.shelf) {
      const type = cyberwareEntry(entries, item.entryId)?.type;
      if (type) seen.add(type);
    }
    return [...seen];
  }, [byTab.shelf, entries]);

  const visible = useMemo(() => {
    let list = byTab[activeTab];
    if (activeTab === 'shelf') {
      const needle = query.trim().toLocaleLowerCase('pl');
      list = list.filter(
        (item) =>
          (!needle || item.label.toLocaleLowerCase('pl').includes(needle)) &&
          (!family || cyberwareEntry(entries, item.entryId)?.type === family) &&
          (!hideBlocked || !item.blocked),
      );
      return sortChromeShelfItems(list, sortBy, entries);
    }
    // Do zamówienia na górze, wyszarzone na końcu — kolejność oferty w obu.
    const ordered = [
      ...list.filter((item) => !item.blocked),
      ...list.filter((item) => item.blocked),
    ];
    // Etap 79h2 (G14): z ciała — ciałami w kolejności oferty, każde z nagłówkiem.
    if (activeTab === 'harvest') {
      const bodies = [...new Set(list.map((item) => item.bodyTokenId))];
      return bodies.flatMap((id) => ordered.filter((item) => item.bodyTokenId === id));
    }
    return ordered;
  }, [byTab, activeTab, query, family, hideBlocked, sortBy, entries]);

  // Etap 79d2 (U3): ta sama nazwa dwa razy na liście (Zmiantakty z Cybermody
  // i z Cyberoptyki) — przy nazwie dopisek rodziny.
  const twinLabels = useMemo(() => {
    // Liczą się różne wpisy o tej samej nazwie — ten sam wszczep z opłaconym
    // montażem i bez (MG 13.12) to jedna rodzina, dopisek nic by nie mówił.
    const seen = new Map<string, Set<string>>();
    for (const item of byTab[activeTab]) {
      const ids = seen.get(item.label) ?? new Set<string>();
      seen.set(item.label, ids.add(item.entryId ?? item.id));
    }
    return new Set([...seen].filter(([, ids]) => ids.size > 1).map(([label]) => label));
  }, [byTab, activeTab]);

  const selected = visible.find((item) => item.id === selectedId) ?? null;
  const chipSkill =
    chipSkillPick ?? (selected?.chipSkill ? defaultChipSkill(selected.chipSkill) : '');
  const chipSkillMissing = Boolean(selected?.chipSkill) && chipSkill === '';
  const builtIn = builtInPick ?? defaultBuiltIn(selected?.builtIn);
  const builtInMissing = Boolean(selected?.builtIn) && builtIn === '';

  // Miejsce na ciele: wybrane, z „+”, albo pierwsze wolne pudełko.
  const slots = selected?.slots ?? [];
  const openSlots = slots.filter((choice) => choice.refusal === null);
  const bodySlot: CyberwareBodySlot | undefined =
    slots.length === 0
      ? undefined
      : slotChoice && slots.some((choice) => choice.slot === slotChoice)
        ? slotChoice
        : spotSlot && openSlots.some((choice) => choice.slot === spotSlot)
          ? spotSlot
          : (openSlots[0]?.slot ?? slots[0]!.slot);

  // Skróty do brakującej podstawy (albo Gniazda czipów) przy zablokowanej pozycji.
  const foundationShortcuts = useMemo(() => {
    if (
      !offer ||
      !selected ||
      (selected.blocked !== 'MISSING_FOUNDATION' && selected.blocked !== 'NO_CHIP_SOCKET') ||
      !selected.missingFoundationIds?.length
    ) {
      return [];
    }
    const ids = selected.missingFoundationIds;
    const inBackpack = offer.items.filter(
      (item) => item.service === 'backpack' && item.entryId && ids.includes(item.entryId),
    );
    if (inBackpack.length > 0) {
      return inBackpack.map((item) => ({ kind: 'backpack' as const, item }));
    }
    const onShelf = offer.items.filter(
      (item) => item.service === 'shelf' && item.entryId && ids.includes(item.entryId),
    );
    if (onShelf.length > 0) {
      return onShelf.map((item) => ({ kind: 'shelf' as const, item }));
    }
    return ids.flatMap((id) => {
      const target = cyberwareEntry(entries, id);
      return target ? [{ kind: 'compendium' as const, entry: target }] : [];
    });
  }, [offer, selected, entries]);

  if (!surgeonTokenId || !surgeon) return null;
  const surgeonName = offer?.surgeonName ?? surgeon.name;

  const billed = offer && selected ? cpredChromeBill(offer, selected.id, bodySlot) : null;
  const price = billed?.ok ? billed.bill.price : (selected?.price ?? 0);
  const short = offer !== null && selected !== null && price > offer.eddies;
  const problem = billed && !billed.ok ? chromeErrorText(billed.error, bodySlot) : null;

  // Etap 84b (decyzja MG #1): czip „Bez operacji” na półce można też kupić prosto do plecaka.
  const toGearBill =
    offer && selected?.canBuyToGear && !offer.approval
      ? cpredChromeBill(offer, selected.id, undefined, { toGear: true })
      : null;
  const canBuyToGear = Boolean(toGearBill?.ok);
  const toGearPrice = toGearBill?.ok ? toGearBill.bill.price : (selected?.price ?? 0);
  const toGearShort = offer !== null && selected !== null && toGearPrice > offer.eddies;

  const entry = selected ? cyberwareEntry(entries, selected.entryId) : undefined;
  const fullDesc = entry?.description?.trim() ?? '';
  const briefDesc = firstSentence(fullDesc);
  const hasMoreDesc =
    selected !== null &&
    (selected.service === 'shelf' ||
      selected.service === 'backpack' ||
      selected.service === 'remove') &&
    fullDesc.length > 0 &&
    briefDesc !== null &&
    fullDesc.length > briefDesc.length;

  async function order(toGear = false) {
    if (!surgeonTokenId || !characterId || !selected) return;
    const activeBill = toGear ? toGearBill : billed;
    if (!activeBill?.ok) return;
    const ordered = selected.id;
    const openedAt = nonce;
    const watchesFoundation =
      !toGear &&
      spot?.kind === 'foundation' &&
      isCyberwareBodySlot(spot.window) &&
      entry?.foundation === true
        ? spot.window
        : null;
    setBusy(true);
    const ack = await chromeOperate({
      surgeonTokenId,
      characterId,
      itemId: selected.id,
      ...(toGear
        ? { toGear: true }
        : {
            ...(activeBill.bill.bodySlot ? { bodySlot: activeBill.bill.bodySlot } : {}),
            ...(selected.chipSkill && chipSkill ? { skillId: chipSkill } : {}),
            ...(selected.builtIn && builtIn ? { builtInRowId: builtIn } : {}),
          }),
      expectPrice: activeBill.bill.price,
    });
    setBusy(false);
    setRefresh((value) => value + 1);
    if (!noteAck('character', ack, (code) => chromeErrorText(code, bodySlot))) return;
    // Potwierdzenie zabiegu czeka na kości (`emitSceneAck`) — przez ten czas
    // okno mogło się otworzyć na nowo z innym zaznaczeniem; tego nie ruszamy.
    if (useChromeClinicStore.getState().nonce !== openedAt) return;
    if (ack.data?.pending) {
      setPending(`Zamówienie „${selected.label}” czeka na „Operuję” — karta na czacie.`);
    } else {
      setPending(null);
      setSelectedId((current) => (current === ordered ? null : current));
      setSlotChoice(null);
      setChipSkillPick(null);
      setBuiltInPick(null);
      setDescExpanded(false);
      if (watchesFoundation) {
        const latest = useCharacterStore.getState().characters[characterId]?.data;
        if (
          latest?.cyberware.some(
            (row) => row.foundation === true && cyberwarePlacedSlot(row) === watchesFoundation,
          )
        ) {
          setSpot({ window: watchesFoundation, kind: 'option' });
          setTab(null);
        } else {
          setAwaitingFoundationIn(watchesFoundation);
        }
      }
    }
  }

  function pick(item: CpredChromeItem) {
    setSelectedId(item.id);
    setSlotChoice(null);
    setChipSkillPick(null);
    setBuiltInPick(null);
    setDescExpanded(false);
    setAwaitingFoundationIn(null);
  }

  function jumpToItem(target: CpredChromeItem) {
    const targetEntry = cyberwareEntry(entries, target.entryId);
    if (spot && targetEntry && !cyberwareFitsSpot(targetEntry, spot)) {
      clearSpot();
    }
    setTab(target.service);
    if (target.service === 'shelf') {
      setQuery('');
      setFamily('');
      setHideBlocked(false);
    }
    pick(target);
  }

  const about = selected
    ? selected.service === 'therapy' && selected.therapy
      ? `Oddaje ${HUMANITY_THERAPY_DEFINITIONS[selected.therapy].notation} Człowieczeństwa, najwyżej do maksimum; tydzień terapii.`
      : selected.service === 'harvest'
        ? `Z ciała: ${selected.bodyName ?? '—'}. Porażka Testu niszczy wszczep; 4 godziny pracy (s. 226).`
        : selected.service === 'clean'
          ? 'Wycięty w terenie — Medyk oczyszcza go i aktywuje (TECHNIKA + Cyberinżynieria), a późniejszy montaż jest już w tej cenie. Porażka niszczy wszczep; około godziny pracy.'
          : descExpanded
            ? fullDesc
            : briefDesc
    : null;

  const isInstallService = selected?.service === 'shelf' || selected?.service === 'backpack';
  const slotsLabel = selected ? slotsMetaLabel(selected) : null;
  const ucLabel = isInstallService && entry ? ucMetaLabel(entry) : null;
  const destroysOnFail =
    selected !== null &&
    selected.dv !== null &&
    (selected.service === 'shelf' ||
      selected.service === 'backpack' ||
      selected.service === 'clean' ||
      selected.service === 'harvest');

  const canSellHere =
    offer !== null &&
    typeof offer.merchantId === 'string' &&
    (offer.buyBackPct ?? 0) > 0 &&
    characterId !== null;

  const generalHaggleActive =
    activeTab === 'shelf' &&
    offer !== null &&
    (offer.haggleDiscount ?? 0) > 0 &&
    sheetStamp?.counterHaggle?.merchantId !== offer.merchantId;

  return (
    <section
      ref={placement.ref}
      className="inventory-window chrome-clinic-window"
      style={{ ...placement.style, zIndex: layer }}
      onPointerDown={() => useWindowStackStore.getState().raise(CHROME_CLINIC_WINDOW_KEY)}
      aria-label={`Cyborgizacje: ${surgeonName}`}
      data-owns-keys
    >
      <div className="inventory-window-header" {...placement.dragProps}>
        <span className="inventory-window-title">🦾 Cyborgizacje — {surgeonName}</span>
        {canSellHere && (
          <button
            type="button"
            className="small-button chrome-clinic-sell-link"
            title={`Otwórz okno „Wymiana” z ${surgeonName} — skup za ${offer.buyBackPct}% ceny katalogowej`}
            onClick={() => openMerchantAtToken(characterId, surgeonTokenId, offer.merchantId!)}
          >
            🤝 Sprzedaj chrom…
          </button>
        )}
        <button
          type="button"
          className="sheet-download chrome-clinic-help"
          title="Poradnik: cyborgizacja"
          aria-label="Poradnik: cyborgizacja"
          onClick={() => useHelpStore.getState().openTab('chrome')}
        >
          ?
        </button>
        <button
          type="button"
          className="sheet-close"
          onClick={close}
          title="Zamknij"
          aria-label="Zamknij cyborgizacje"
        >
          ✕
        </button>
      </div>

      <div className="inventory-window-body">
        {surgeon.chromeClinic !== true ? (
          <p className="inventory-empty">Ta osoba teraz nie wszczepia chromu.</p>
        ) : fightOn && !isGm ? (
          <p className="inventory-empty">W trakcie walki nikt tu nie operuje.</p>
        ) : candidates.length === 0 ? (
          <p className="inventory-empty">
            Podejdź do Medyka — pacjent musi stać na wyciągnięcie ręki.
          </p>
        ) : (
          <>
            {candidates.length > 1 && (
              <label className="inventory-end">
                Pacjent
                <select
                  value={characterId ?? ''}
                  onChange={(event) => {
                    setPatientId(event.target.value);
                    setSelectedId(null);
                  }}
                >
                  {candidates.map((token) => (
                    <option key={token.id} value={token.characterId!}>
                      {token.id === surgeon.id ? `${token.name} (sam sobie)` : token.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {refusal && <p className="inventory-empty">{refusal}</p>}
            {offer && (
              <>
                <nav className="chrome-clinic-tabs" role="tablist" aria-label="Usługi">
                  {visibleTabs.map((service) => (
                    <button
                      key={service}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === service}
                      className={`chrome-clinic-tab${activeTab === service ? ' chrome-clinic-tab--on' : ''}`}
                      disabled={byTab[service].length === 0}
                      onClick={() => {
                        setTab(service);
                        setSelectedId(null);
                        setAwaitingFoundationIn(null);
                      }}
                    >
                      {CPRED_CHROME_SERVICE_LABELS[service]}{' '}
                      <span className="chrome-clinic-count">{byTab[service].length}</span>
                    </button>
                  ))}
                </nav>

                {spot && (activeTab === 'shelf' || activeTab === 'backpack') && (
                  <div className="compendium-install-target" role="status">
                    <span>
                      Miejsce: <strong>{chromeClinicSpotLabel(spot)}</strong>
                    </span>
                    <button
                      type="button"
                      className="small-button"
                      onClick={clearSpot}
                      title="Pokaż wszystko, nie tylko to, co pasuje w to miejsce"
                      aria-label="Pokaż wszystkie miejsca"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {activeTab === 'shelf' && offer.merchantId && characterId && (
                  <CounterHaggle
                    anchorId={characterId}
                    merchantId={offer.merchantId}
                    merchantName={surgeonName}
                    saleCut={0}
                    onlyBuyDiscount
                    blockedHint={inCombat ? COMBAT_LOCKED_HINT : null}
                  />
                )}
                {generalHaggleActive && (
                  <p className="chrome-clinic-haggle-note" role="status">
                    Aktywny targ: {offer.haggleDealName ?? 'Znajomości'} (−{offer.haggleDiscount}%)
                    — działa na „Z półki”.
                  </p>
                )}

                {activeTab === 'shelf' && byTab.shelf.length > 0 && (
                  <div className="chrome-clinic-filters">
                    <div className="chrome-clinic-filters-row">
                      <input
                        type="search"
                        value={query}
                        placeholder="Szukaj na półce…"
                        aria-label="Szukaj na półce"
                        onChange={(event) => setQuery(event.target.value)}
                      />
                      {families.length > 1 && (
                        <select
                          value={family}
                          aria-label="Rodzina"
                          onChange={(event) => setFamily(event.target.value as CyberwareType | '')}
                        >
                          <option value="">Wszystkie rodziny</option>
                          {families.map((type) => (
                            <option key={type} value={type}>
                              {CYBERWARE_TYPE_LABELS[type]}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="chrome-clinic-filters-row chrome-clinic-filters-sub">
                      <label className="chrome-clinic-toggle">
                        <input
                          type="checkbox"
                          checked={hideBlocked}
                          onChange={(event) => setHideBlocked(event.target.checked)}
                        />
                        Ukryj zablokowane
                      </label>
                      <label className="chrome-clinic-sort">
                        Sortuj:
                        <select
                          value={sortBy}
                          aria-label="Sortuj pozycje"
                          onChange={(event) => setSortBy(event.target.value as ChromeClinicSort)}
                        >
                          {(Object.keys(SORT_LABELS) as ChromeClinicSort[]).map((key) => (
                            <option key={key} value={key}>
                              {SORT_LABELS[key]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                )}

                {visible.length === 0 ? (
                  <p className="inventory-empty">
                    {byTab[activeTab].length === 0
                      ? spot && (activeTab === 'shelf' || activeTab === 'backpack')
                        ? `Nic tu nie pasuje do miejsca „${chromeClinicSpotLabel(spot)}”.`
                        : EMPTY_TABS[activeTab]
                      : hideBlocked && !query.trim() && !family
                        ? 'Wszystkie pozycje na półce są zablokowane dla tej postaci — odznacz „Ukryj zablokowane”, żeby zobaczyć powody.'
                        : 'Nic nie pasuje do szukania.'}
                  </p>
                ) : (
                  <ul className="chrome-clinic-items" role="listbox" aria-label="Pozycje">
                    {visible.map((item, index) => {
                      const why = blockText(item);
                      const itemEntry = cyberwareEntry(entries, item.entryId);
                      const type = itemEntry?.type;
                      const previous = cyberwareEntry(entries, visible[index - 1]?.entryId)?.type;
                      const header =
                        activeTab === 'shelf' &&
                        sortBy === 'default' &&
                        type &&
                        (index === 0 || previous !== type);
                      const bodyHeader =
                        activeTab === 'harvest' &&
                        (index === 0 || visible[index - 1]?.bodyTokenId !== item.bodyTokenId);
                      const discounted =
                        item.listedPrice !== undefined && item.listedPrice !== item.price;
                      return (
                        <Fragment key={item.id}>
                          {header && (
                            <li className="chrome-clinic-group" role="presentation">
                              {CYBERWARE_TYPE_LABELS[type]}
                            </li>
                          )}
                          {bodyHeader && (
                            <li className="chrome-clinic-group" role="presentation">
                              {item.bodyName}
                            </li>
                          )}
                          <li>
                            <button
                              type="button"
                              role="option"
                              aria-selected={item.id === selected?.id}
                              className={`chrome-clinic-item${item.id === selected?.id ? ' chrome-clinic-item--on' : ''}${item.blocked ? ' chrome-clinic-item--blocked' : ''}`}
                              title={why ?? firstSentence(itemEntry?.description) ?? item.label}
                              onClick={() => pick(item)}
                            >
                              {item.service !== 'therapy' && (
                                <HudIcon
                                  name={cpredCyberwareIcon(itemEntry ?? {})}
                                  className="chrome-clinic-icon"
                                />
                              )}
                              <span className="chrome-clinic-name">
                                {item.label}
                                {item.qty !== undefined && item.qty > 1 ? ` ×${item.qty}` : ''}
                                {twinLabels.has(item.label) && type && (
                                  <span className="chrome-clinic-family">
                                    {' '}
                                    · {CYBERWARE_TYPE_LABELS[type]}
                                  </span>
                                )}
                              </span>
                              <span className="chrome-clinic-meta">
                                {item.place ?? ''}
                                {item.dv !== null ? ` PT ${item.dv}` : ''}
                                {item.fittingPaid ? ' · montaż opłacony' : ''}
                              </span>
                              <span className="chrome-clinic-price">
                                {discounted && (
                                  <s className="chrome-clinic-price-listed">
                                    {formatEd(item.listedPrice!)}
                                  </s>
                                )}
                                <span className="chrome-clinic-price-current">
                                  {formatEd(item.price)}
                                </span>
                              </span>
                            </button>
                          </li>
                        </Fragment>
                      );
                    })}
                  </ul>
                )}

                <div className="chrome-clinic-order">
                  {selected ? (
                    <>
                      <p className="chrome-clinic-about">
                        <strong>{selected.label}</strong>
                        {ucLabel ? <span className="chrome-clinic-spec"> · {ucLabel}</span> : null}
                        {slotsLabel ? (
                          <span className="chrome-clinic-spec"> · {slotsLabel}</span>
                        ) : null}
                        {about ? ` — ${about}` : ''}
                        {hasMoreDesc && (
                          <>
                            {' '}
                            <button
                              type="button"
                              className="compendium-fit-link chrome-clinic-entry-link"
                              onClick={() => setDescExpanded((value) => !value)}
                            >
                              {descExpanded ? 'Mniej' : 'Więcej'}
                            </button>
                          </>
                        )}
                        {/* Etap 79d2 (U1): pełny opis i skutek — karta wpisu w Kompendium. */}
                        {entry && (
                          <>
                            {' '}
                            <button
                              type="button"
                              className="compendium-fit-link chrome-clinic-entry-link"
                              title="Otwórz kartę tego wszczepu w Kompendium — pełny opis i to, co VTT z niego liczy"
                              onClick={() => useCompendiumStore.getState().reveal(entry.id)}
                            >
                              W Kompendium →
                            </button>
                          </>
                        )}
                      </p>
                      <div className="chrome-clinic-row">
                        {slots.length > 1 ? (
                          <label>
                            Miejsce
                            <select
                              value={bodySlot ?? ''}
                              disabled={busy}
                              onChange={(event) =>
                                setSlotChoice(event.target.value as CyberwareBodySlot)
                              }
                            >
                              {slots.map((choice) => (
                                <option
                                  key={choice.slot}
                                  value={choice.slot}
                                  disabled={choice.refusal !== null}
                                >
                                  {cpredChromeSlotLabel(choice)}
                                  {choice.refusal ? ' — nie wejdzie' : ''}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : slots.length === 1 ? (
                          <span>Miejsce: {cpredChromeSlotLabel(slots[0]!)}</span>
                        ) : null}
                        <span className="chrome-clinic-test-wrap">
                          <span className="chrome-clinic-test">
                            {selected.dv !== null ? `Test Medyka PT ${selected.dv}` : 'bez Testu'}
                          </span>
                          {destroysOnFail && (
                            <span className="chrome-clinic-risk">
                              {' '}
                              (porażka niszczy wszczep, bez zwrotu)
                            </span>
                          )}
                        </span>
                      </div>
                      {selected.chipSkill && (
                        <div className="chrome-clinic-row">
                          <ChipSkillPicker
                            choice={selected.chipSkill}
                            value={chipSkill}
                            disabled={busy}
                            onChange={setChipSkillPick}
                          />
                        </div>
                      )}
                      {selected.builtIn && selected.builtIn.options.length > 0 && (
                        <div className="chrome-clinic-row">
                          <BuiltInPicker
                            builtIn={selected.builtIn}
                            value={builtIn}
                            disabled={busy}
                            onChange={setBuiltInPick}
                          />
                        </div>
                      )}
                      {selected.pairedWarning && (
                        <p className="chrome-clinic-paired" role="status">
                          ⚠{' '}
                          {entry?.type === 'cyberoptics'
                            ? 'Działa dopiero w parze — potrzebujesz drugiego Cyberoka.'
                            : entry?.limb === 'leg'
                              ? 'Działa dopiero w parze — potrzebujesz drugiej Cybernogi.'
                              : 'Działa dopiero w parze (drugie Cyberoko / druga Cybernoga).'}
                        </p>
                      )}
                      {problem && <p className="chrome-clinic-problem">{problem}</p>}
                      {foundationShortcuts.length > 0 && (
                        <div className="chrome-clinic-shortcuts">
                          {foundationShortcuts.map((shortcut) =>
                            shortcut.kind === 'backpack' ? (
                              <button
                                key={shortcut.item.id}
                                type="button"
                                className="compendium-fit-link"
                                onClick={() => jumpToItem(shortcut.item)}
                              >
                                Przejdź do „Z plecaka”: {shortcut.item.label} →
                              </button>
                            ) : shortcut.kind === 'shelf' ? (
                              <button
                                key={shortcut.item.id}
                                type="button"
                                className="compendium-fit-link"
                                onClick={() => jumpToItem(shortcut.item)}
                              >
                                Wybierz na półce: {shortcut.item.label} →
                              </button>
                            ) : (
                              <button
                                key={shortcut.entry.id}
                                type="button"
                                className="compendium-fit-link"
                                onClick={() =>
                                  useCompendiumStore.getState().reveal(shortcut.entry.id)
                                }
                              >
                                W Kompendium: {shortcut.entry.name} →
                              </button>
                            ),
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="chrome-clinic-about chrome-clinic-about--none">
                      Wybierz pozycję z listy.
                    </p>
                  )}
                  {pending && <p className="chrome-clinic-pending">{pending}</p>}
                  <div className="clinic-footer chrome-clinic-footer">
                    <span className="clinic-cash">
                      Gotówka: {formatEd(offer.eddies)} · Człowieczeństwo: {offer.humanityCurrent} /{' '}
                      {offer.humanityMax} (EMP {offer.emp})
                    </span>
                    <div className="chrome-clinic-actions">
                      {canBuyToGear && selected && (
                        <button
                          type="button"
                          className="small-button"
                          disabled={busy || toGearShort}
                          title={
                            toGearShort
                              ? 'Za mało eurodolców — Medyk nie sprzedaje na kredyt'
                              : 'Kup czip prosto do Wyposażenia (bez montażu i bez utraty Człowieczeństwa) — włożysz go później w wolne Gniazdo czipów'
                          }
                          onClick={() => void order(true)}
                        >
                          Kup do plecaka — {formatEd(toGearPrice)}
                        </button>
                      )}
                      <button
                        type="button"
                        className="small-button"
                        disabled={
                          busy ||
                          !selected ||
                          !billed?.ok ||
                          short ||
                          chipSkillMissing ||
                          builtInMissing
                        }
                        title={
                          short
                            ? 'Za mało eurodolców — Medyk nie operuje na kredyt'
                            : chipSkillMissing
                              ? 'Najpierw wybierz Umiejętność czipu — wybór jest przed zapłatą'
                              : builtInMissing
                                ? 'Najpierw wybierz, co Medyk wbuduje w rękę — wybór jest przed zapłatą'
                                : offer.approval
                                  ? 'Zamówienie pójdzie kartą czatu — Medyk zatwierdza „Operuję”'
                                  : selected?.service === 'harvest' || selected?.service === 'clean'
                                    ? 'Test rzuca Medyk; porażka niszczy wszczep i nie zwraca pieniędzy'
                                    : selected?.dv !== null && selected !== null
                                      ? `${selected.fittingPaid ? 'Montaż już opłacony' : 'Płatne z góry'}; Test rzuca Medyk, porażka niszczy wszczep i nie zwraca pieniędzy`
                                      : 'Płatne z góry'
                        }
                        onClick={() => void order(false)}
                      >
                        {offer.approval
                          ? 'Poproś Medyka'
                          : selected
                            ? ORDER_VERBS[selected.service]
                            : 'Zamów'}
                        {selected
                          ? ` — ${selected.fittingPaid ? 'bez dopłaty' : formatEd(price)}`
                          : ''}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
      <WindowResizeGrip resizeProps={placement.resizeProps} />
    </section>
  );
}
