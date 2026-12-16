/** Krótkie id wiersza karty — walidacja ścina id do 32 znaków, UUID jest dłuższe. */
export function newRowId(): string {
  return Math.random().toString(36).slice(2, 10);
}
