import { useRef, type ReactNode } from 'react';
import type { CpredItemRow } from '@vtt/shared';
import { useAskRemoval, RemoveItemButton } from './ask-removal.js';
import { parseNumberInput } from './number-input.js';

/**
 * Generic editable row-list table, in the sheet's own paper-on-red style.
 *
 * Bez guzika „+ wiersz” od etapu 48c (decyzja MG z 10.10): puste wiersze do
 * dopisania to relikt papierowej karty — rzeczy przychodzą z zakupu, wymiany,
 * łupu, kreatora i od MG („Dodaj za darmo” w Kompendium).
 */
export function RowTable<T extends CpredItemRow>({
  rows,
  columns,
  onChange,
  lead,
  below,
}: {
  rows: T[];
  columns: {
    key: keyof T & string;
    label: string;
    numeric?: boolean;
    max?: number;
    /** Sufit pola dla jednego wiersza — gracz ilości tylko ubywa (46c, 48c). */
    maxFor?: (row: T) => number | undefined;
    maxLength?: number;
    width?: string;
    /** Pole do czytania — u gracza nazwa przedmiotu (etap 48c). */
    readOnly?: boolean;
    title?: string;
  }[];
  onChange: (rows: T[]) => void;
  /** Co stoi przed polem pierwszej kolumny — miniatura rodzaju (24.09). */
  lead?: (row: T) => ReactNode;
  /** Co stoi pod polem pierwszej kolumny — „Dobądź” latarki (31.10). */
  below?: (row: T) => ReactNode;
}) {
  const askRemoval = useAskRemoval();
  // Usunięcie liczy listę z chwili „Usuń”, nie z chwili pytania — w tym
  // czasie MG mógł dać albo zabrać inny przedmiot.
  const rowsNow = useRef(rows);
  rowsNow.current = rows;
  function updateRow(rowId: string, key: keyof T & string, value: string | number) {
    onChange(rows.map((row) => (row.id === rowId ? { ...row, [key]: value } : row)));
  }

  return (
    <div className="cp-strip">
      <table className="cp-table cp-table--items">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} style={c.width ? { width: c.width } : undefined}>
                {c.label}
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((c, index) => {
                const field = c.numeric ? (
                  <input
                    type="number"
                    min={0}
                    max={c.maxFor?.(row) ?? c.max ?? 999}
                    value={row[c.key] as number}
                    aria-label={c.label}
                    readOnly={c.readOnly}
                    {...(c.title ? { title: c.title } : {})}
                    onChange={(e) => {
                      const value = parseNumberInput(e);
                      if (value !== undefined) updateRow(row.id, c.key, value);
                    }}
                  />
                ) : (
                  <input
                    type="text"
                    maxLength={c.maxLength ?? 64}
                    value={row[c.key] as string}
                    aria-label={c.label}
                    readOnly={c.readOnly}
                    {...(c.title ? { title: c.title } : {})}
                    onChange={(e) => updateRow(row.id, c.key, e.target.value)}
                  />
                );
                return (
                  <td key={c.key}>
                    {index === 0 && lead ? (
                      <span className="item-name-cell">
                        {lead(row)}
                        {field}
                      </span>
                    ) : (
                      field
                    )}
                    {index === 0 ? below?.(row) : null}
                  </td>
                );
              })}
              <td className="cp-remove-cell">
                <RemoveItemButton
                  label={`Usuń: ${row.name}`}
                  onClick={() =>
                    askRemoval(
                      row.name,
                      () => onChange(rowsNow.current.filter((r) => r.id !== row.id)),
                      'qty' in row && typeof row.qty === 'number' ? row.qty : undefined,
                    )
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
