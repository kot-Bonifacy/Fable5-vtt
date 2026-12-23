import { cpredPurchasedAmmoRow, cpredPutAmmo } from '../ammostock.js';
import {
  type CompendiumEntry,
  type CompendiumRegistry,
  resolveWeapon,
  toAmmoProfile,
} from '../compendium.js';
import { cpredFitDeckFromGear } from '../cyberdeck.js';
import { humanityMaxWith } from '../cyberware.js';
import { hpMax } from '../derived.js';
import type { CpredLifestyle } from '../economy.js';
import type { CpredLifepath } from '../lifepath.js';
import { CPRED_TEAMWORK_ABILITY } from '../roles/exec.js';
import { type CpredCharacterData, createDefaultCharacterData } from '../sheet/data.js';
import { mergeCharacterData } from '../sheet/normalize.js';
import type { CpredRegistry } from '../sheet/registry.js';
import type { CpredArmorRow, CpredGearRow, CpredWeaponRow } from '../sheet/rows.js';
import { purchasedSheetRow } from '../shopping.js';
import {
  type CpredCreationPurchase,
  creationBasketEntry,
  creationBudget,
  creationPurchases,
  creationSpentEddies,
} from './basket.js';
import type { CpredCreationData } from './data.js';
import type { CpredCreationDraft } from './draft.js';
import {
  type CpredCreationKitLine,
  creationKitClothingNote,
  creationKitSheetRows,
  creationRoleKit,
} from './role-kit.js';
import { creationStats } from './stats.js';

// ───────────────────────────── szkic → karta ─────────────────────────────

/**
 * Turns a finished draft into a stage-07 sheet. The free language is written
 * here rather than carried in the draft: it costs nothing, so a draft holding
 * it would let the wizard show it as spendable.
 */
export function creationToCharacterData(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  /** From `creationLifestyle` — null leaves the sheet off the monthly bill. */
  lifestyle: CpredLifestyle | null = null,
): CpredCharacterData {
  const stats = creationStats(draft, data);
  const skills: Record<string, number> = {};
  for (const [skillId, level] of Object.entries(draft.skills)) {
    if (level > 0) skills[skillId] = level;
  }
  if (data.freeLanguage) {
    skills[data.freeLanguage.skillId] = Math.max(
      skills[data.freeLanguage.skillId] ?? 0,
      data.freeLanguage.level,
    );
  }
  const base = createDefaultCharacterData();
  return {
    ...base,
    stats,
    hpCurrent: hpMax(stats),
    luckCurrent: stats.luck,
    humanityCurrent: humanityMaxWith(stats, []),
    roleId: draft.roleId,
    roleAbilityRank: data.roleAbilityStart,
    skills,
    skillSpecialties: { ...draft.skillSpecialties },
    // Copied, not translated: the draft and the sheet hold the same shape, so
    // a Lifepath field the wizard collects cannot go missing on the sheet.
    lifepath: draft.lifepath,
    // „Styl" on page one (stage 27b) asks the same question the Lifepath has
    // just answered three times over, so it is filled in rather than left for
    // the player to copy by hand. It stays an ordinary editable line.
    style: lifepathStyleLine(draft.lifepath),
    lifestyle,
    // Etap 71g1 (G33): strój z pakietu Roli Krawędziarza. VTT nie ma katalogu
    // Mody (decyzja MG z 10.10), więc ubrania stoją w notatkach, nie w Wyposażeniu.
    notes: creationKitClothingNote(draft, data),
  };
}

/**
 * Where a fresh character lives (s. 105): a rented container on kibble — and
 * a Korpo in the company conapt on a good prepack. Only a character somebody
 * plays gets the bill; an NPC the GM builds stays off the monthly settlement
 * like every other NPC sheet (stage 23b). The book's free first month needs no
 * field: the settlement is the GM's button.
 *
 * The Korpo is known by the name of its Ability, like every Role test in the
 * engine — the Role ids come from a data file the table may rename.
 */
export function creationLifestyle(
  registry: Pick<CpredRegistry, 'roles'>,
  roleId: string | null,
  owned: boolean,
): CpredLifestyle | null {
  if (!owned) return null;
  const role = registry.roles.find((entry) => entry.id === roleId);
  return role?.ability === CPRED_TEAMWORK_ABILITY
    ? { level: 'goodPrepack', housing: 'corpoConapt' }
    : { level: 'kibble', housing: 'container' };
}

/** What „Utwórz postać" writes, as the summary shows it (naprawa 3a). */
export interface CpredCreationOutcome {
  /** The sheet after the starting money came in and every basket line went out. */
  sheet: CpredCharacterData;
  purchases: CpredCreationPurchase[];
  /** Wyposażenie Roli gratis (etap 47a) — także chrom, którego karta nie dostaje. */
  kit: CpredCreationKitLine[];
  budget: number;
  spent: number;
}

/**
 * The finished sheet, computed before anything is written — so the summary
 * reads the same rows, balance and lifestyle the server is about to store.
 *
 * `creation:finish` builds its sheet in steps (a ledger row per basket line),
 * but out of the same three pieces: `creationToCharacterData`, the catalogue
 * row of `purchasedSheetRow` and the eddies left after the basket. The server
 * test holds the two results equal, row ids aside.
 */
export function creationOutcome(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  registry: Pick<CpredRegistry, 'roles'>,
  lookup: (entryId: string) => CompendiumEntry | undefined,
  compendium: Pick<CompendiumRegistry, 'weaponTypeById'>,
  owned: boolean,
): CpredCreationOutcome {
  const purchases = creationPurchases(draft, lookup, compendium.weaponTypeById);
  const budget = creationBudget(data, draft);
  const spent = creationSpentEddies(purchases);
  const base = creationToCharacterData(
    draft,
    data,
    creationLifestyle(registry, draft.roleId, owned),
  );
  const weapons: CpredWeaponRow[] = [...base.weapons];
  const armor: CpredArmorRow[] = [...base.armor];
  const gear: CpredGearRow[] = [...base.gear];
  let gearWithAmmo: CpredGearRow[] = gear;
  let rows = 0;
  // Etap 47a: wyposażenie Roli kładzie się przed koszykiem, tak jak w `creation:finish`.
  const kit = creationRoleKit(draft, data, lookup, compendium.weaponTypeById);
  for (const purchased of creationKitSheetRows(kit, lookup, compendium, () => {
    rows += 1;
    return `creation-${rows}`;
  })) {
    if (purchased.list === 'weapons') weapons.push(purchased.row);
    else if (purchased.list === 'armor') armor.push(purchased.row);
    else gearWithAmmo = [...gearWithAmmo, purchased.row];
  }
  for (const line of purchases) {
    const { entryId, weaponTypeId } = creationBasketEntry(line.entryId);
    const entry = lookup(entryId);
    if (!entry) continue;
    // Etap 46c: amunicja to pudełko — `qty` paczek jednym wierszem, sklejone
    // z pudełkiem tego samego rodzaju i kalibru.
    if (entry.category === 'ammo') {
      const type = weaponTypeId ? compendium.weaponTypeById.get(weaponTypeId) : undefined;
      rows += 1;
      const box = type
        ? cpredPurchasedAmmoRow(toAmmoProfile(entry), type, line.qty, `creation-${rows}`)
        : null;
      if (box?.ammo) {
        gearWithAmmo = cpredPutAmmo(gearWithAmmo, { ...box, ammo: box.ammo }, box.qty, () => {
          rows += 1;
          return `creation-${rows}`;
        });
      }
      continue;
    }
    const resolved = entry.category === 'weapon' ? resolveWeapon(entry, compendium) : null;
    for (let copy = 0; copy < line.qty; copy += 1) {
      rows += 1;
      const purchased = purchasedSheetRow(entry, resolved, `creation-${rows}`, armor);
      if (!purchased) continue;
      if (purchased.list === 'weapons') weapons.push(purchased.row);
      else if (purchased.list === 'armor') armor.push(purchased.row);
      else gearWithAmmo = [...gearWithAmmo, purchased.row];
    }
  }
  // Etap 48b (decyzja MG z 10.10): dek z pakietu Roli albo z koszyka
  // podpina się sam, a Programy i Ulepszenia wchodzą do gniazd, ile wejdzie —
  // to samo `cpredFitDeckFromGear`, które woła `creation:finish`.
  const sheet = cpredFitDeckFromGear(
    mergeCharacterData(base, { weapons, armor, gear: gearWithAmmo, eddies: budget - spent }),
    lookup,
    () => {
      rows += 1;
      return `creation-${rows}`;
    },
  );
  return {
    sheet,
    purchases,
    kit,
    budget,
    spent,
  };
}

/** One thing a new character still gets after the wizard — told as what comes next. */
export interface CpredCreationOutside {
  id: 'package' | 'cyberware' | 'kit';
  title: string;
  text: string;
}

/**
 * What arrives after „Utwórz postać" (naprawa 3a, przepisane 10.10): the
 * wizard's deliberate gaps of 25c, said as the next step and not as a missing
 * feature. The book's fashion money (800 ed, Kompletny Pakiet) is not named at
 * all — a new player read „VTT nie ma katalogu Mody" as something taken away
 * (decyzja MG z 10.10, `decyzje-i-uproszczenia.md`).
 */
export function creationLeftOutside(
  draft: Pick<CpredCreationDraft, 'method'>,
  /** Wyposażenie Roli gratis (`creationRoleKit`) — jego chrom kreator zostawia MG. */
  kit: readonly CpredCreationKitLine[] = [],
): CpredCreationOutside[] {
  const lines: CpredCreationOutside[] = [];
  const kitChrome = kit.filter((line) => !line.onSheet);
  if (kitChrome.length > 0) {
    lines.push({
      id: 'kit',
      title: 'Chrom Roli',
      text: `${kitChrome.map((line) => line.name).join(', ')} — gratis; MG wszczepi go na gotowej postaci.`,
    });
  }
  // Od 71g1 pakiet Krawędziarza kładzie kreator; MG daje go ręką tylko wtedy,
  // gdy dane Roli pakietu nie mają.
  if (draft.method === 'edgerunner' && kit.length === 0) {
    lines.push({
      id: 'package',
      title: 'Pakiet Roli',
      text: 'Broń, pancerz, sprzęt i chrom swojej Roli dostaniesz od MG zaraz po utworzeniu postaci — gratis.',
    });
  }
  lines.push({
    id: 'cyberware',
    title: 'Cyborgizacje',
    text:
      'Własny chrom kupisz za eurodolce z karty i wszczepisz na gotowej postaci, w Kompendium ' +
      '(Utrata Człowieczeństwa losuje się przy montażu).',
  });
  return lines;
}

/** „Biznesowe · Krótkie i kręcone · Kolczyki w nosie" — the sheet's Styl line. */
export function lifepathStyleLine(lifepath: CpredLifepath): string {
  return [lifepath.clothing, lifepath.hair, lifepath.affectation].filter(Boolean).join(' · ');
}
