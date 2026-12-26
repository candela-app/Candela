import { compareNames } from './name-order';

/** A table column that can be sorted and filtered by its values, as in a spreadsheet. */
export interface TableColumn<T> {
  key: string;
  label: string;
  /** What the filter lists for a row. A list when the row has several, such as games. */
  value: (row: T) => string | string[];
  /** What to sort by, when it is not the text itself. Rows with null always come last. */
  sort?: (row: T) => number | null;
  kind?: 'text' | 'number' | 'date';
}

export interface ColumnOption {
  value: string;
  count: number;
}

/** The ticked values of each column. A column that is not here shows everything. */
export type PickedValues = Record<string, string[] | undefined>;

const valuesOf = <T>(column: TableColumn<T>, row: T): string[] => {
  const value = column.value(row);
  return Array.isArray(value) ? value : [value];
};

/** Rows that fit every column. `except` leaves one column out, to list what it can still offer. */
export function filterRows<T>(rows: readonly T[], columns: TableColumn<T>[], picked: PickedValues, except?: string): T[] {
  const active = columns.flatMap((column) => {
    const values = column.key === except ? undefined : picked[column.key];
    return values ? [{ column, values: new Set(values) }] : [];
  });
  return rows.filter((row) => active.every(({ column, values }) => valuesOf(column, row).some((value) => values.has(value))));
}

export function sortRows<T>(rows: readonly T[], column: TableColumn<T>, descending: boolean): T[] {
  const way = descending ? -1 : 1;
  return rows.slice().sort((a, b) => {
    if (!column.sort) return way * compareNames(valuesOf(column, a).join(', '), valuesOf(column, b).join(', '));
    const [left, right] = [column.sort(a), column.sort(b)];
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    return way * (left - right);
  });
}

/** The different values in a column with how many rows have each. Dates run newest first. */
export function columnOptions<T>(rows: readonly T[], column: TableColumn<T>): ColumnOption[] {
  const found = new Map<string, ColumnOption>();
  const ordered = column.sort ? sortRows(rows, column, column.kind === 'date') : rows;
  let several = false;
  ordered.forEach((row) => {
    const value = column.value(row);
    several = several || Array.isArray(value);
    valuesOf(column, row).forEach((item) => {
      const option = found.get(item);
      if (option) option.count += 1;
      else found.set(item, { value: item, count: 1 });
    });
  });
  const options = Array.from(found.values());
  return column.sort && !several ? options : options.sort((a, b) => compareNames(a.value, b.value));
}
