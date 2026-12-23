import type { ArmorEntry } from '@vtt/shared';
import { armorFitsHeadAndBody, armorWornOnLabel, cpredArmorIcon } from '@vtt/shared';
import { ItemIcon } from '../../ItemIcons.js';
import { Stat } from './Stat.js';

export function ArmorStats({ entry }: { entry: ArmorEntry }) {
  return (
    <>
      <Stat
        label="Ochrona"
        value={String(entry.sp)}
        hint="Ile obrażeń zatrzymuje pancerz — na karcie postaci pole OB."
      />
      {/* Zasada domowa MG z 24.11.2026: sztuka na głowę i korpus chroni
                obie naraz — mówi to sylwetka z osłoniętą głową, a nie zdanie
                o kupowaniu dwóch. */}
      <Stat
        label="Zakładasz na"
        value={
          armorFitsHeadAndBody(entry.locations) ? (
            <span className="compendium-stat-icon">
              <ItemIcon icon={cpredArmorIcon(entry.locations, false, entry.sp)} />
              {armorWornOnLabel(entry.locations)}
            </span>
          ) : (
            armorWornOnLabel(entry.locations)
          )
        }
        wide={entry.locations.length > 2}
        hint={
          armorFitsHeadAndBody(entry.locations)
            ? 'Jedna sztuka chroni głowę i korpus — kupujesz ją raz. Trafienie w którąkolwiek lokację zbija to samo OB.'
            : 'Gdzie sztuka chroni po założeniu.'
        }
      />
      {entry.penalty ? (
        <Stat
          label="Kara"
          value={String(entry.penalty)}
          hint="Modyfikator do Zwinności i Ruchu, gdy pancerz jest założony."
        />
      ) : null}
    </>
  );
}
