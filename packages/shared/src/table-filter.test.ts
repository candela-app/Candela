import { describe, expect, it } from 'vitest';
import { columnOptions, filterRows, sortRows, type TableColumn } from './table-filter';

interface Row {
  name: string;
  city: string;
  games: string[];
  day: number | null;
}
const rows: Row[] = [
  { name: 'ravi', city: 'Pune', games: ['Memory', 'Blink'], day: 2 },
  { name: 'Anil', city: 'Delhi', games: ['Blink'], day: null },
  { name: 'Zoya', city: 'Pune', games: [], day: 9 },
];
const name: TableColumn<Row> = { key: 'name', label: 'Name', value: (row) => row.name };
const city: TableColumn<Row> = { key: 'city', label: 'City', value: (row) => row.city };
const games: TableColumn<Row> = {
  key: 'games',
  label: 'Games',
  value: (row) => (row.games.length ? row.games : ['No games']),
  sort: (row) => row.games.length,
};
const day: TableColumn<Row> = {
  key: 'day',
  label: 'Day',
  kind: 'date',
  value: (row) => (row.day === null ? 'Never' : `Day ${row.day}`),
  sort: (row) => row.day,
};
const columns = [name, city, games, day];
const names = (list: Row[]) => list.map((row) => row.name);

describe('table filter', () => {
  it('shows rows that fit every column', () => {
    expect(names(filterRows(rows, columns, {}))).toEqual(['ravi', 'Anil', 'Zoya']);
    expect(names(filterRows(rows, columns, { city: ['Pune'] }))).toEqual(['ravi', 'Zoya']);
    expect(names(filterRows(rows, columns, { city: ['Pune'], games: ['Blink'] }))).toEqual(['ravi']);
    expect(filterRows(rows, columns, { city: [] })).toEqual([]);
  });

  it('can leave out the column whose menu is open', () => {
    expect(names(filterRows(rows, columns, { city: ['Pune'], games: ['Blink'] }, 'city'))).toEqual(['ravi', 'Anil']);
  });

  it('sorts both ways and keeps empty values last', () => {
    expect(names(sortRows(rows, name, false))).toEqual(['Anil', 'ravi', 'Zoya']);
    expect(names(sortRows(rows, name, true))).toEqual(['Zoya', 'ravi', 'Anil']);
    expect(names(sortRows(rows, day, false))).toEqual(['ravi', 'Zoya', 'Anil']);
    expect(names(sortRows(rows, day, true))).toEqual(['Zoya', 'ravi', 'Anil']);
  });

  it('lists the values of a column with counts', () => {
    expect(columnOptions(rows, city)).toEqual([
      { value: 'Delhi', count: 1 },
      { value: 'Pune', count: 2 },
    ]);
    expect(columnOptions(rows, games).map(({ value }) => value)).toEqual(['Blink', 'Memory', 'No games']);
    expect(columnOptions(rows, day).map(({ value }) => value)).toEqual(['Day 9', 'Day 2', 'Never']);
  });
});
