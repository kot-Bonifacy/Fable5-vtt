import { useMemo, useState } from 'react';
import type { CpredChromeBuiltIn, CyberwareEntry, CyberwareSurgeon } from '@vtt/shared';
import {
  CYBERWARE_INSTALL_COST,
  CYBERWARE_INSTALL_DV,
  CYBERWARE_SURGEON_SKILL_DEFAULT,
  cpredChromeBuiltInFor,
  cpredGearRowOfEntry,
  cpredIsSkillChip,
  cpredMedicineSkillLevel,
  cpredRowWeapon,
  cyberwareAllowsSelfInstall,
  cyberwarePlayerPlugsIn,
  resolveWeapon,
} from '@vtt/shared';
import { notifyInfo, notifyRefusal } from '../../../notices.js';
import { sendCyberwareAction } from '../../../socket.js';
import { useCharacterStore, type CharacterSheetView } from '../../../stores/characterStore.js';
import { useCompendiumStore } from '../../../stores/compendiumStore.js';
import { defaultBuiltIn } from '../../BuiltInPicker.js';
import { chipSkillsInGear, defaultChipSkill, type ChipSkillChoice } from '../../ChipSkillPicker.js';
import { formatEd } from '../../exchange/items.js';
import type { EntryDeal } from './entry-deal.js';

export interface ChromeInstall {
  /** Wpis karty, gdy to wszczep. */
  chrome: CyberwareEntry | null;
  /** Etap 48c: „Znaleziony — montaż” tylko z wiersza Wyposażenia wybranej postaci. */
  foundInGear: boolean;
  /** MG 13.12: sztuka z opłaconym montażem — „Znaleziony — montaż” MG bierze ją pierwszą, za 0 ed. */
  fittingPaid: boolean;
  /** Robocizna za znaleziony wszczep. */
  fitting: number;
  /**
   * Etap 77b: gracz nie wszczepia chromu z Kompendium — kupuje go do
   * Wyposażenia, a wszczepia Medyk z Chirurgią przy figurze. Wyjątek (decyzja
   * MG z 03.12): czip „Bez operacji” wkłada sam, z Wyposażenia.
   */
  playerChip: boolean;
  chip: ChipPick | null;
  builtIn: BuiltInPick | null;
  surgery: Surgery;
  install: (payment: 'full' | 'installOnly') => Promise<void>;
}

/** Etap 79d2 (B8, #95): Czip Umiejętności — Umiejętność przed zapłatą UC. */
interface ChipPick {
  inGear: ChipSkillChoice;
  skillId: string;
  pick: (skillId: string) => void;
}

/**
 * Etap 79e2 (G3a, REK-03): broń albo dek, które wszczep wbudowuje w rękę —
 * obowiązkowe także u MG (decyzja z 05.12), wybór przed montażem.
 */
interface BuiltInPick {
  choice: CpredChromeBuiltIn;
  id: string;
  pick: (id: string) => void;
}

interface Surgery {
  /**
   * PT montażu jest **tylko** tam, gdzie podręcznik przewiduje operację: chip
   * w gnieździe („Bez operacji") nie ma czego oblać, więc nie ma też wyboru
   * chirurga.
   */
  dv: number | null;
  /** Medycy z punktem w Chirurgii (Umiejętność wyłącznie ze Specjalizacji). */
  surgeons: { character: CharacterSheetView; surgery: number; isPatient: boolean }[];
  /** Kto operuje (s. 226): '' — bez Testu montażu, `gm` — ripperdoc MG, inaczej id Medyka. */
  surgeonId: string;
  pickSurgeon: (id: string) => void;
  ripperdocSkill: number;
  setRipperdocSkill: (skill: number) => void;
}

export function useChromeInstall(deal: EntryDeal): ChromeInstall {
  const { entry, target, sheet, isGm, price, bodySlot } = deal;
  const chrome = entry.category === 'cyberware' ? entry : null;
  const gear = sheet?.gear ?? [];
  const fittingPaid = gear.some(
    (row) => row.compendiumId === entry.id && !row.dirty && row.fittingPaid === true,
  );
  const fitting = chrome?.install && !fittingPaid ? CYBERWARE_INSTALL_COST[chrome.install] : 0;
  const playerChip = !isGm && chrome !== null && cyberwarePlayerPlugsIn(chrome);
  const surgery = useSurgery(deal, chrome);
  const chip = useChipPick(deal, chrome);
  const builtIn = useBuiltInPick(deal, chrome);

  /** Kto operuje, w kształcie, którego oczekuje serwer — albo nikt. */
  function surgeonPayload(): CyberwareSurgeon {
    const { dv, surgeonId, ripperdocSkill } = surgery;
    if (dv === null || surgeonId === '') return { kind: 'none' };
    if (surgeonId === 'gm') return { kind: 'gm', skill: ripperdocSkill };
    return { kind: 'character', characterId: surgeonId };
  }

  /** Cyberware never goes through `economy:buy` — the Humanity is rolled. */
  async function install(payment: 'full' | 'installOnly') {
    if (!target) return;
    const surgeon = surgeonPayload();
    // Notka dopiero po odpowiedzi serwera (13.09). Stała tu przed nią, więc
    // odmowa („Nie ma w co tego wszczepić…") zostawiała na karcie „Instaluję…",
    // a czat mówił co innego. Przy odmowie karta mówi teraz to samo co czat.
    const refusal = await sendCyberwareAction({
      characterId: target,
      action: 'install',
      entryId: entry.id,
      payment,
      surgeon,
      ...(bodySlot ? { bodySlot } : {}),
      ...(chip?.skillId ? { skillId: chip.skillId } : {}),
      ...(builtIn?.id ? { builtInRowId: builtIn.id } : {}),
    });
    if (refusal) {
      notifyRefusal('character', refusal);
      return;
    }
    const money = playerChip
      ? `Wkładasz „${entry.name}” z Wyposażenia.`
      : payment === 'installOnly'
        ? `Montaż „${entry.name}” — ${formatEd(fitting)}.`
        : `Instaluję „${entry.name}” — ${formatEd(price ?? 0)}.`;
    notifyInfo(
      surgeon.kind === 'none'
        ? `${money} Rzut na Utratę Człowieczeństwa idzie na czat.`
        : `${money} Najpierw Test montażu (PT ${surgery.dv}), potem Utrata Człowieczeństwa — obie karty idą na czat.`,
      { topic: 'character' },
    );
  }

  return {
    chrome,
    foundInGear: chrome !== null && cpredGearRowOfEntry(gear, entry.id) !== undefined,
    fittingPaid,
    fitting,
    playerChip,
    chip,
    builtIn,
    surgery,
    install,
  };
}

function useSurgery({ targets, target }: EntryDeal, chrome: CyberwareEntry | null): Surgery {
  const registry = useCharacterStore((s) => s.registry);
  const [picked, pickSurgeon] = useState('');
  const [ripperdocSkill, setRipperdocSkill] = useState(CYBERWARE_SURGEON_SKILL_DEFAULT);
  // „Nie możesz sam sobie wszczepić cyborgizacji, chyba że…" (s. 226). Serwer
  // i tak odmówi (`SELF_INSTALL`), ale lista nie powinna tego podsuwać —
  // pacjent zostaje na niej wyszarzony, żeby było widać, dlaczego go nie ma.
  const selfInstallBlocked = chrome !== null && !cyberwareAllowsSelfInstall(chrome.install);
  const isPatient = (id: string) => selfInstallBlocked && id === target;
  return {
    dv: chrome?.install ? CYBERWARE_INSTALL_DV[chrome.install] : null,
    surgeons: targets
      .map((character) => ({
        character,
        surgery: cpredMedicineSkillLevel(character.data, registry, 'medicine.surgery'),
        isPatient: isPatient(character.id),
      }))
      .filter((row) => row.surgery > 0),
    surgeonId: isPatient(picked) ? '' : picked,
    pickSurgeon,
    ripperdocSkill,
    setRipperdocSkill,
  };
}

/**
 * Wybór zapamiętany dla pary wpis–postać: przy innym wpisie albo innej postaci
 * wraca domyślny (karta zostaje tym samym komponentem).
 */
function usePairPick(
  { entry, target }: EntryDeal,
  fallback: string,
): [string, (id: string) => void] {
  const key = `${entry.id}|${target}`;
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(null);
  return [picked?.key === key ? picked.id : fallback, (id) => setPicked({ key, id })];
}

function useChipPick(deal: EntryDeal, chrome: CyberwareEntry | null): ChipPick | null {
  const inGear =
    chrome && cpredIsSkillChip(chrome) ? chipSkillsInGear(deal.sheet?.gear ?? [], chrome.id) : null;
  const [skillId, pick] = usePairPick(deal, inGear ? defaultChipSkill(inGear) : '');
  return inGear ? { inGear, skillId, pick } : null;
}

function useBuiltInPick(deal: EntryDeal, chrome: CyberwareEntry | null): BuiltInPick | null {
  const { isGm, sheet } = deal;
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const entriesById = useCompendiumStore((s) => s.entries);
  const choice = useMemo(() => {
    if (!isGm || !chrome || !sheet) return null;
    const types = new Map(Object.entries(weaponTypeById));
    const entryOf = (id: string) => entriesById[id];
    return cpredChromeBuiltInFor(sheet, chrome, {
      entryOf,
      resolveWeaponRow: (row) => {
        const weaponEntry = row.compendiumId ? entryOf(row.compendiumId) : undefined;
        return weaponEntry?.category === 'weapon'
          ? cpredRowWeapon(resolveWeapon(weaponEntry, { weaponTypeById: types }), row)
          : null;
      },
    });
  }, [isGm, chrome, sheet, weaponTypeById, entriesById]);
  const [id, pick] = usePairPick(deal, defaultBuiltIn(choice ?? undefined));
  return choice ? { choice, id, pick } : null;
}
