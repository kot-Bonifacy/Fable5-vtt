import type { CpredCharacterData } from '@vtt/shared';
import {
  armorPlacementLabel,
  cyberdeckSlotsUsed,
  formatEddies,
  formatLifestyle,
} from '@vtt/shared';

/**
 * The goods as rows of the sheet, then the money: what came in, what went out,
 * what stays on the card — and the rent that starts running (s. 105).
 */
export function SummaryGear({
  sheet,
  budget,
  spent,
  npc,
}: {
  sheet: CpredCharacterData;
  budget: number;
  spent: number;
  npc: boolean;
}) {
  const empty =
    sheet.weapons.length + sheet.armor.length + sheet.gear.length === 0 && !sheet.cyberdeck;
  return (
    <section className="creator-summary-section" aria-label="Wyposażenie i pieniądze">
      <h4>Wyposażenie i pieniądze</h4>
      {empty ? (
        <p className="creator-hint">Nic kupionego — eurodolce zostają na karcie.</p>
      ) : (
        <ul className="creator-summary-gear">
          {sheet.weapons.map((row) => (
            <li key={row.id}>
              <span className="creator-summary-kind">Broń</span> {row.name}
              <span className="creator-hint">
                {` · OBR ${row.damage || '—'}`}
                {row.rof ? ` · LA ${row.rof}` : ''}
                {row.ammoMax > 0 ? ` · magazynek ${row.ammoMax}` : ''}
              </span>
            </li>
          ))}
          {sheet.armor.map((row) => (
            <li key={row.id}>
              <span className="creator-summary-kind">Pancerz</span> {row.name}
              <span className="creator-hint">
                {` · OB ${row.sp} · ${armorPlacementLabel(row)}`}
              </span>
            </li>
          ))}
          {/* Etap 48b: dek z pakietu albo koszyka kreator podpina sam, a Programy
              wkłada do gniazd, ile wejdzie — w Wyposażeniu ich już nie ma. */}
          {sheet.cyberdeck ? (
            <li>
              <span className="creator-summary-kind">Cyberdek</span> {sheet.cyberdeck.name}
              <span className="creator-hint">
                {` · gniazda ${cyberdeckSlotsUsed(sheet.cyberdeck)} / ${sheet.cyberdeck.slots}`}
                {sheet.cyberdeck.installed.length > 0
                  ? ` · ${sheet.cyberdeck.installed.map((row) => row.name).join(', ')}`
                  : ''}
              </span>
            </li>
          ) : null}
          {sheet.gear.map((row) => (
            <li key={row.id}>
              <span className="creator-summary-kind">{row.ammo ? 'Amunicja' : 'Sprzęt'}</span>{' '}
              {row.name}
              {row.qty > 1 ? <span className="creator-hint">{` × ${row.qty}`}</span> : null}
            </li>
          ))}
        </ul>
      )}
      <dl className="creator-facts">
        <div>
          <dt>Na start</dt>
          <dd>{formatEddies(budget)} ed</dd>
        </div>
        <div>
          <dt>Wydane</dt>
          <dd>{formatEddies(spent)} ed</dd>
        </div>
        <div>
          <dt>Na karcie</dt>
          <dd>{formatEddies(sheet.eddies)} ed</dd>
        </div>
        <div>
          <dt>Poziom życia</dt>
          <dd>
            {sheet.lifestyle ? formatLifestyle(sheet.lifestyle) : npc ? 'NPC — bez rachunków' : '—'}
          </dd>
        </div>
      </dl>
      {sheet.lifestyle ? (
        <p className="creator-hint">
          Pierwszy miesiąc bez opłat (s. 105) — rozliczenie miesiąca uruchamia MG. Inne mieszkanie
          albo Poziom życia MG ustawia na karcie.
        </p>
      ) : null}
    </section>
  );
}
