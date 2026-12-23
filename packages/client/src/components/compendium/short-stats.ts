import type { CompendiumEntry, WeaponTypeDefinition } from '@vtt/shared';
import {
  NET_DEFENSE_KIND_LABELS,
  NET_PROGRAM_CLASS_LABELS,
  armorFitsHeadAndBody,
  ARMOR_HEAD_AND_BODY_SHORT,
  CPRED_AMMO_PATTERN_LABELS,
  CRITICAL_INJURY_TABLE_LABELS,
  CPRED_VEHICLE_KIND_LABELS,
  formatCost,
  cpredVehicleUpgrade,
} from '@vtt/shared';
import { shortCyberwareStats } from '../../compendium-chrome-ui.js';

/**
 * One-line summary for the list. Weapon damage usually lives on the base type,
 * not on the entry, so it has to be resolved — otherwise every imported weapon
 * would show a dash where its dice belong.
 */
export function shortStats(
  entry: CompendiumEntry,
  weaponTypeById: Record<string, WeaponTypeDefinition>,
): string {
  switch (entry.category) {
    case 'weapon': {
      const damage =
        entry.damage ??
        (entry.weaponTypeId ? weaponTypeById[entry.weaponTypeId]?.damage : undefined) ??
        '—';
      return `${damage} · ${formatCost(entry)}`;
    }
    case 'ammo':
      return `${entry.patterns.map((id) => CPRED_AMMO_PATTERN_LABELS[id]).join(', ')} · ${formatCost(
        entry,
      )}`;
    case 'armor':
      return [
        `OB ${entry.sp}`,
        ...(armorFitsHeadAndBody(entry.locations) ? [ARMOR_HEAD_AND_BODY_SHORT] : []),
        formatCost(entry),
      ].join(' · ');
    case 'cyberware':
      return shortCyberwareStats(entry);
    case 'criticalInjury':
      return `2k6 = ${entry.roll} · ${CRITICAL_INJURY_TABLE_LABELS[entry.table]}`;
    case 'vehicle':
      return `${CPRED_VEHICLE_KIND_LABELS[entry.vehicleKind]} · PUK ${entry.hp} · Ruch ${entry.move} · ${formatCost(entry)}`;
    case 'vehicleUpgrade':
      return `Moto ${cpredVehicleUpgrade(entry.upgradeId)?.motoLevel ?? '—'} · ${formatCost(entry)}`;
    case 'program':
      return `${entry.blackIce ? 'Czarny LOD' : NET_PROGRAM_CLASS_LABELS[entry.programClass]} · ATK ${entry.atk} / OBR ${entry.def} / REZ ${entry.rez} · ${formatCost(entry)}`;
    case 'netDefense':
      // Wiersz listy niesie skrót; pełne „PT 17 Elektronika i zabezpieczenia ·
      // 5 min" czeka na karcie wpisu, bo tam jest na nie miejsce.
      return entry.defenseKind === 'demon'
        ? `${NET_DEFENSE_KIND_LABELS[entry.defenseKind]} · Interfejs ${entry.interfaceRank ?? 0} · ${formatCost(entry)}`
        : [
            NET_DEFENSE_KIND_LABELS[entry.defenseKind],
            entry.combatValue !== undefined ? `Wartość bojowa ${entry.combatValue}` : '',
            entry.hp !== undefined ? `${entry.hp} PW` : '',
            entry.disableDv !== undefined ? `PT ${entry.disableDv}` : '',
            formatCost(entry),
          ]
            .filter(Boolean)
            .join(' · ');
    default:
      return formatCost(entry);
  }
}
