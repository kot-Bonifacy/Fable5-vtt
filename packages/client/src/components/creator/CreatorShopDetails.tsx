import type { ReactNode } from 'react';
import type { CompendiumEntry } from '@vtt/shared';
import {
  armorFitsHeadAndBody,
  armorWornOnLabel,
  cpredArmorIcon,
  describeAttachment,
  isAttachmentEntry,
  NET_PROGRAM_CLASS_LABELS,
  netProgramSlots,
  resolveWeapon,
  SHOP_TIER_LABELS,
  shopTierVerdict,
  toAttachmentProfile,
  WEAPON_QUALITY_LABELS,
} from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { ItemIcon } from '../ItemIcons.js';
import { useCreationShopRules } from './shop-rules.js';

/**
 * What a shelf row is, opened under it (naprawa 3b): the numbers the sheet will
 * carry, where it sits on the availability ladder and why, and the catalogue's
 * own description. Only the three categories the creator sells.
 */
export function CreatorShopDetails({
  id,
  entry,
  roleTool,
}: {
  id: string;
  entry: CompendiumEntry;
  roleTool: boolean;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const shopRules = useCreationShopRules();
  const availability = shopTierVerdict(entry, shopRules);
  const facts: { label: string; value: ReactNode }[] = [];

  if (entry.category === 'weapon') {
    const weapon = resolveWeapon(entry, {
      weaponTypeById: new Map(Object.entries(weaponTypeById)),
    });
    const skill = weapon.skillId
      ? registry.skills.find((row) => row.id === weapon.skillId)?.name
      : undefined;
    facts.push({ label: 'Obrażenia', value: weapon.damage });
    facts.push({ label: 'LA', value: String(weapon.rof) });
    if (weapon.magazine !== null) {
      facts.push({ label: 'Magazynek', value: String(weapon.magazine) });
    }
    facts.push({ label: 'Chwyt', value: weapon.hands === 2 ? 'oburęczna' : 'jednoręczna' });
    facts.push({ label: 'Da się ukryć', value: weapon.concealable ? 'tak' : 'nie' });
    facts.push({ label: 'Jakość', value: WEAPON_QUALITY_LABELS[entry.quality] });
    if (weapon.typeName) facts.push({ label: 'Typ', value: weapon.typeName });
    if (skill) facts.push({ label: 'Umiejętność', value: skill });
  } else if (entry.category === 'armor') {
    facts.push({ label: 'OB', value: String(entry.sp) });
    // Zasada domowa MG z 24.11.2026: głowa i korpus to jedna sztuka.
    facts.push({
      label: 'Zakładasz na',
      value: armorFitsHeadAndBody(entry.locations) ? (
        <span className="compendium-stat-icon">
          <ItemIcon icon={cpredArmorIcon(entry.locations, false, entry.sp)} />
          {armorWornOnLabel(entry.locations)}
        </span>
      ) : (
        armorWornOnLabel(entry.locations)
      ),
    });
    facts.push({
      label: 'Kara',
      value: entry.penalty ? `−${Math.abs(entry.penalty)} do REF, ZW i RUCH` : 'brak',
    });
  } else if (entry.category === 'program') {
    facts.push({
      label: 'Klasa',
      value: entry.blackIce ? 'Czarny LOD' : NET_PROGRAM_CLASS_LABELS[entry.programClass],
    });
    facts.push({ label: 'ATK / OBR / REZ', value: `${entry.atk} / ${entry.def} / ${entry.rez}` });
    facts.push({ label: 'Zajmuje gniazd deku', value: String(netProgramSlots(entry)) });
  } else if (isAttachmentEntry(entry)) {
    facts.push({ label: 'Działanie', value: describeAttachment(toAttachmentProfile(entry)) });
  } else if (entry.category === 'gear') {
    if (entry.deckSlots) facts.push({ label: 'Gniazda deku', value: String(entry.deckSlots) });
    if (entry.deckSlotCost) {
      facts.push({ label: 'Zajmuje gniazd deku', value: String(entry.deckSlotCost) });
    }
  }

  return (
    <div id={id} className="creator-shop-details">
      {facts.length > 0 ? (
        <dl className="creator-shop-facts">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p className="creator-hint">
        Dostępność: {availability.tier} — {SHOP_TIER_LABELS[availability.tier]} (
        {availability.reason}){roleTool ? ' · w kreatorze jako narzędzie Roli' : ''}
      </p>
      {entry.category === 'weapon' && entry.features?.length ? (
        <p className="creator-shop-text">{entry.features.join(' · ')}</p>
      ) : null}
      {entry.description ? (
        <p className="creator-shop-text">{entry.description}</p>
      ) : (
        <p className="creator-hint">Kompendium nie ma opisu tego przedmiotu.</p>
      )}
    </div>
  );
}
