import { useEffect, useMemo, useState } from 'react';
import {
  cyberwarePlacedSlot,
  cyberwareSpotBodySlot,
  cyberwareFitsSpot,
  isCyberwareBodySlot,
  type CpredCharacterData,
  type CpredChromeItem,
  type CpredChromeService,
  type CyberwareBodySlot,
} from '@vtt/shared';
import { chromeClinicFocusItemId, visibleChromeClinicTabs } from '../../chrome-clinic-ui.js';
import { noteAck } from '../../notices.js';
import { chromeErrorText, chromeOperate } from '../../socket.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useChromeClinicStore } from '../../stores/chromeClinicStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { defaultBuiltIn } from '../BuiltInPicker.js';
import { defaultChipSkill } from '../ChipSkillPicker.js';
import { useChromeOffer } from './chrome-offer.js';
import { clinicBill } from './clinic-bill.js';
import { cyberwareEntry } from './clinic-item.js';
import {
  NO_FILTERS,
  bodySlotOf,
  familiesOf,
  foundationShortcutsOf,
  itemsByService,
  listedItems,
  twinLabelsOf,
  type ShelfFilters,
} from './clinic-list.js';
import { usePatients } from './patients.js';

/** Zaznaczona pozycja i to, co się przy niej wybiera przed zapłatą. */
interface ClinicPick {
  id: string | null;
  slot: CyberwareBodySlot | null;
  /** Etap 79d2 (B8): Umiejętność Czipu Umiejętności. */
  chipSkill: string | null;
  /** Etap 79e2: broń albo dek do wbudowania w rękę. */
  builtIn: string | null;
  /** Pełny opis zamiast pierwszego zdania. */
  expanded: boolean;
}

const NO_PICK: ClinicPick = {
  id: null,
  slot: null,
  chipSkill: null,
  builtIn: null,
  expanded: false,
};

function hasFoundation(sheet: CpredCharacterData | undefined, slot: CyberwareBodySlot): boolean {
  return (
    sheet?.cyberware.some((row) => row.foundation === true && cyberwarePlacedSlot(row) === slot) ??
    false
  );
}

/** Stan okna Medyka: pacjent, oferta, zakładka, zaznaczenie i zamówienie. */
export function useClinicDesk() {
  const surgeonTokenId = useChromeClinicStore((s) => s.surgeonTokenId);
  const focus = useChromeClinicStore((s) => s.focus);
  const nonce = useChromeClinicStore((s) => s.nonce);
  const setSpot = useChromeClinicStore((s) => s.setSpot);
  const clearSpot = useChromeClinicStore((s) => s.clearSpot);
  const entries = useCompendiumStore((s) => s.entries);
  const patients = usePatients(surgeonTokenId);
  const { surgeon, characterId, sheet, setPatientId } = patients;
  const { offer, loading, refusal, reload } = useChromeOffer({
    surgeonTokenId,
    characterId,
    sheet,
    clinicOpen: surgeon?.chromeClinic,
    nonce,
  });

  const [tab, setTab] = useState<CpredChromeService | null>(null);
  const [picked, setPicked] = useState<ClinicPick>(NO_PICK);
  const [filters, setFilters] = useState<ShelfFilters>(NO_FILTERS);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  /**
   * Etap 84b: po montażu podstawy przy aktywnym `spot.kind === 'foundation'`
   * czekamy na aktualizację karty — jeśli podstawa weszła w to pudełko, filtr
   * przechodzi automatycznie na opcje (`kind: 'option'`).
   */
  const [awaitingFoundationIn, setAwaitingFoundationIn] = useState<CyberwareBodySlot | null>(null);
  const refine = (patch: Partial<ClinicPick>) => setPicked((now) => ({ ...now, ...patch }));

  // Każde otwarcie ustawia okno od nowa: pacjent, zakładka i zaznaczenie z wejścia.
  useEffect(() => {
    setPatientId(focus.characterId ?? null);
    setTab(focus.tab ?? null);
    setPicked({ ...NO_PICK, id: chromeClinicFocusItemId(focus) });
    setFilters(NO_FILTERS);
  }, [nonce]);
  useEffect(() => {
    setPending(null);
    setAwaitingFoundationIn(null);
  }, [nonce, surgeonTokenId, characterId]);

  // Etap 84b: gdy karta po udanym montażu ma już podstawę w oczekiwanym pudełku,
  // filtr miejsca przechodzi automatycznie z podstawy na opcje tego pudełka.
  const spot = focus.spot;
  useEffect(() => {
    if (!awaitingFoundationIn || !sheet) return;
    if (
      spot?.kind === 'foundation' &&
      spot.window === awaitingFoundationIn &&
      hasFoundation(sheet, awaitingFoundationIn)
    ) {
      setSpot({ window: awaitingFoundationIn, kind: 'option' });
      setTab(null);
      refine({ id: null });
      setAwaitingFoundationIn(null);
    }
  }, [awaitingFoundationIn, sheet, spot, setSpot]);

  const byTab = useMemo(() => itemsByService(offer, entries, spot), [offer, entries, spot]);
  const visibleTabs = useMemo(() => visibleChromeClinicTabs(byTab), [byTab]);

  // Jeśli aktywna zakładka dynamiczna (`Oczyszczenie` / `Z ciała`) właśnie opustoszała,
  // wracamy na pierwszą dostępną zakładkę (dopiero po wczytaniu oferty, żeby nie
  // kasować `focus.tab` przed odpowiedzią serwera).
  useEffect(() => {
    if (offer !== null && !loading && tab !== null && !visibleTabs.includes(tab)) {
      setTab(null);
      refine({ id: null });
    }
  }, [offer, loading, tab, visibleTabs]);

  // Zakładka bez wyboru z wejścia: przy „+” plecak, gdy coś w nim pasuje,
  // inaczej pierwsza niepusta spośród widocznych.
  const activeTab: CpredChromeService =
    tab !== null && visibleTabs.includes(tab)
      ? tab
      : spot && byTab.backpack.length > 0
        ? 'backpack'
        : (visibleTabs.find((service) => byTab[service].length > 0) ?? 'shelf');

  const families = useMemo(() => familiesOf(byTab.shelf, entries), [byTab.shelf, entries]);
  const visible = useMemo(
    () => listedItems(byTab[activeTab], activeTab, filters, entries),
    [byTab, activeTab, filters, entries],
  );
  const twinLabels = useMemo(() => twinLabelsOf(byTab[activeTab]), [byTab, activeTab]);

  const selected = visible.find((item) => item.id === picked.id) ?? null;
  const entry = cyberwareEntry(entries, selected?.entryId);
  const chipSkill =
    picked.chipSkill ?? (selected?.chipSkill ? defaultChipSkill(selected.chipSkill) : '');
  const builtIn = picked.builtIn ?? defaultBuiltIn(selected?.builtIn);
  const bodySlot = bodySlotOf(selected, picked.slot, spot && cyberwareSpotBodySlot(spot));
  const shortcuts = useMemo(
    () => foundationShortcutsOf(offer, selected, entries),
    [offer, selected, entries],
  );
  const bill = offer && clinicBill(offer, selected, bodySlot);

  function pick(item: CpredChromeItem) {
    setPicked({ ...NO_PICK, id: item.id });
    setAwaitingFoundationIn(null);
  }

  async function order(toGear = false) {
    const active = toGear ? bill?.toGear?.bill : bill?.bill;
    if (!surgeonTokenId || !characterId || !selected || !active) return;
    const openedAt = nonce;
    const watched =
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
            ...(active.bodySlot ? { bodySlot: active.bodySlot } : {}),
            ...(selected.chipSkill && chipSkill ? { skillId: chipSkill } : {}),
            ...(selected.builtIn && builtIn ? { builtInRowId: builtIn } : {}),
          }),
      expectPrice: active.price,
    });
    setBusy(false);
    reload();
    if (!noteAck('character', ack, (code) => chromeErrorText(code, bodySlot))) return;
    // Potwierdzenie zabiegu czeka na kości (`emitSceneAck`) — przez ten czas
    // okno mogło się otworzyć na nowo z innym zaznaczeniem; tego nie ruszamy.
    if (useChromeClinicStore.getState().nonce !== openedAt) return;
    if (ack.data?.pending) {
      setPending(`Zamówienie „${selected.label}” czeka na „Operuję” — karta na czacie.`);
      return;
    }
    setPending(null);
    setPicked((now) => ({ ...NO_PICK, id: now.id === selected.id ? null : now.id }));
    if (!watched) return;
    if (hasFoundation(useCharacterStore.getState().characters[characterId]?.data, watched)) {
      setSpot({ window: watched, kind: 'option' });
      setTab(null);
    } else {
      setAwaitingFoundationIn(watched);
    }
  }

  return {
    ...patients,
    ...{ surgeonTokenId, entries, offer, refusal, spot, clearSpot },
    ...{ byTab, visibleTabs, activeTab, families, visible, twinLabels, filters, setFilters },
    ...{ selected, entry, bodySlot, chipSkill, builtIn, shortcuts, bill, busy, pending },
    expanded: picked.expanded,
    refine,
    pick,
    order,
    openTab(service: CpredChromeService) {
      setTab(service);
      refine({ id: null });
      setAwaitingFoundationIn(null);
    },
    /** Skok z zablokowanej opcji do jej podstawy; filtry nie mogą jej zasłonić. */
    jumpTo(target: CpredChromeItem) {
      const targetEntry = cyberwareEntry(entries, target.entryId);
      if (spot && targetEntry && !cyberwareFitsSpot(targetEntry, spot)) clearSpot();
      setTab(target.service);
      if (target.service === 'shelf') {
        setFilters((now) => ({ ...NO_FILTERS, sortBy: now.sortBy }));
      }
      pick(target);
    },
  };
}

export type ClinicDesk = ReturnType<typeof useClinicDesk>;
