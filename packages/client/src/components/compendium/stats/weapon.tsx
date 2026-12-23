import type { ResolvedWeapon, WeaponEntry } from '@vtt/shared';
import { CPRED_RANGE_BANDS, WEAPON_QUALITY_LABELS, rangeBandLabel } from '@vtt/shared';
import { Stat } from './Stat.js';

export function WeaponStats({ entry, resolved }: { entry: WeaponEntry; resolved: ResolvedWeapon }) {
  return (
    <>
      <Stat
        label="Obrażenia"
        value={resolved.damage}
        hint="Pula kości k6 — na karcie postaci pole OBR."
      />
      <Stat
        label="Liczba ataków"
        value={String(resolved.rof)}
        hint="Ile ataków tą bronią można wykonać w jednej turze (na karcie: LA)."
      />
      <Stat
        label="Magazynek"
        value={resolved.magazine === null ? '—' : String(resolved.magazine)}
      />
      <Stat label="Chwyt" value={resolved.hands === 2 ? 'oburęczna' : 'jednoręczna'} />
      <Stat label="Da się ukryć" value={resolved.concealable ? 'tak' : 'nie'} />
      <Stat label="Jakość" value={WEAPON_QUALITY_LABELS[entry.quality]} />
      {resolved.typeName ? <Stat label="Typ broni" value={resolved.typeName} /> : null}
      {resolved.attachmentSlots > 0 ? (
        <Stat
          label="Gniazda na dodatki"
          value={String(resolved.attachmentSlots)}
          hint="Ile dodatków (celownik, tłumik, magazynek) można zamontować."
        />
      ) : null}
    </>
  );
}

export function WeaponRangeTable({ rangeDv }: { rangeDv: NonNullable<ResolvedWeapon['rangeDv']> }) {
  return (
    <div className="compendium-range-wrap">
      <table className="compendium-range">
        <caption title="Poziom trudności testu ataku na danym dystansie.">
          Poziom trudności (PT) w walce dystansowej
        </caption>
        <thead>
          <tr>
            {CPRED_RANGE_BANDS.map((band) => (
              <th key={band.id}>{rangeBandLabel(band)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {CPRED_RANGE_BANDS.map((band, index) => (
              <td key={band.id}>{rangeDv[index] ?? 'Nd.'}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
