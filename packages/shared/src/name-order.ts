/** The letter a name is filed under. "É" counts as E. Names that do not start with A to Z go under "#". */
export function nameLetter(name: string): string {
  const first = name.trim().normalize('NFD').charAt(0).toUpperCase();
  return first >= 'A' && first <= 'Z' ? first : '#';
}

/** A to Z whatever the case, with "#" at the end. */
export function compareNames(a: string, b: string): number {
  const other = Number(nameLetter(a) === '#') - Number(nameLetter(b) === '#');
  return other || a.trim().localeCompare(b.trim(), 'en', { sensitivity: 'base', numeric: true });
}

/** Does not change the list it is given. */
export function sortByName<T extends { name: string }>(items: readonly T[]): T[] {
  return items.slice().sort((a, b) => compareNames(a.name, b.name));
}
