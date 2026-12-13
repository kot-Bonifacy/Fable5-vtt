import { describe, expect, it } from 'vitest';
import { attachmentSights } from './attachments.js';
import { attachmentProfilesOf, buildCompendium, fittedAttachmentsFor } from './compendium.js';
import { cpredChromeModOf } from './chromestats.js';
import { CPRED_OPTICS_COMPENDIUM_FILE, withCpredOptics } from './optics.js';
import { cpredScaleCatalogPrices } from './pricing.js';

/** Podział optyki na noktowizję i termowizję (etap 85, decyzje MG z 13.12.2026). */

const weapon = (id: string, description: string) => ({
  id,
  category: 'weapon',
  name: id,
  weaponTypeId: null,
  damage: '3k6',
  cost: 550,
  attachmentSlots: 2,
  description,
  features: ['Celownik na podczerwień'],
  builtInAttachmentIds: ['attachment.night-sight'],
});

const registry = withCpredOptics(
  buildCompendium([
    {
      source: 'test',
      entries: [
        {
          id: 'attachment.night-sight',
          category: 'attachment',
          name: 'Celownik noktowizyjny (podczerwień)',
          cost: 500,
          fit: {},
          ignoresObscurement: true,
        },
        weapon('weapon.gunmart-midnight-defender', 'Ma celownik noktowizyjny na podczerwień.'),
        weapon('weapon.militech-starshot-l-atgm-n', 'Ma celownik noktowizyjny na podczerwień.'),
      ],
    },
    CPRED_OPTICS_COMPENDIUM_FILE,
  ]),
);

const sightsOf = (id: string) =>
  attachmentSights(
    fittedAttachmentsFor(undefined, attachmentProfilesOf(registry.entries), {
      attachmentSlots: 2,
      melee: false,
      skillId: 'handgun',
      magazine: 8,
      builtInAttachmentIds: (registry.entryById.get(id) as { builtInAttachmentIds?: string[] })
        .builtInAttachmentIds,
    } as never),
  );

describe('optyka do ciemności', () => {
  it('pięć wpisów z zasad domowych przechodzi walidację', () => {
    for (const entry of CPRED_OPTICS_COMPENDIUM_FILE.entries) {
      expect(registry.entryById.get(entry.id)?.name, entry.id).toBe(entry.name);
    }
    expect(CPRED_OPTICS_COMPENDIUM_FILE.entries).toHaveLength(5);
  });

  it('wszczepy i gogle mają swój wiersz skutków, każdy z jednym trybem', () => {
    const modes = (id: string, name: string, carrier: 'cyberware' | 'gear') => {
      const mod = cpredChromeModOf({ name, compendiumId: id }, carrier);
      return [mod?.nightSight ?? false, mod?.thermalSight ?? false, mod?.pair ?? null];
    };
    expect(modes('cyberware.noktowizja', 'x', 'cyberware')).toEqual([true, false, 'eyes']);
    expect(modes('cyberware.termowizja', 'x', 'cyberware')).toEqual([false, true, null]);
    expect(modes('gear.gogle-noktowizyjne', 'x', 'gear')).toEqual([true, false, null]);
    expect(modes('gear.gogle-termowizyjne', 'x', 'gear')).toEqual([false, true, null]);
  });

  it('Midnight Defender: sama noktowizja, Starshot: oba tryby', () => {
    expect(sightsOf('weapon.gunmart-midnight-defender')).toEqual(['night']);
    expect(sightsOf('weapon.militech-starshot-l-atgm-n')).toEqual(['night', 'thermal']);
    expect(registry.entryById.get('weapon.militech-starshot-l-atgm-n')).toMatchObject({
      features: ['Celownik noktowizyjny', 'Celownik termowizyjny'],
      description: 'Ma celownik noktowizyjny i termowizyjny.',
    });
  });

  it('podczerwień znika z nazw i opisów, które widzi gracz', () => {
    expect(registry.entryById.get('attachment.night-sight')?.name).toBe('Celownik noktowizyjny');
    expect(registry.entryById.get('weapon.gunmart-midnight-defender')?.description).toBe(
      'Ma celownik noktowizyjny.',
    );
  });

  it('ceny rosną w cenniku domowym jak reszta sprzętu trwałego', () => {
    const scaled = cpredScaleCatalogPrices(registry);
    const price = (id: string) => scaled.entryById.get(id)?.cost;
    expect(price('attachment.thermal-sight')).toBe(10_000);
    expect(price('cyberware.noktowizja')).toBe(1000);
    expect(price('cyberware.termowizja')).toBe(5000);
    expect(price('gear.gogle-noktowizyjne')).toBe(1000);
    expect(price('gear.gogle-termowizyjne')).toBe(5000);
  });
});
