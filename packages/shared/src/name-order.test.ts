import { describe, expect, it } from 'vitest';
import { nameLetter, sortByName } from './name-order';

describe('name order', () => {
  it('files a name under its first letter', () => {
    expect(nameLetter(' anil')).toBe('A');
    expect(nameLetter('Élodie')).toBe('E');
    expect(nameLetter('4th Street')).toBe('#');
    expect(nameLetter('అనిల్')).toBe('#');
    expect(nameLetter('')).toBe('#');
  });

  it('sorts A to Z whatever the case, with other names last', () => {
    const list = ['ravi', '7 Hills', 'Élodie', 'Zoya', ' Anil', 'Ravi Kumar'].map((name) => ({ name }));
    expect(sortByName(list).map((item) => item.name)).toEqual([' Anil', 'Élodie', 'ravi', 'Ravi Kumar', 'Zoya', '7 Hills']);
    expect(list[0].name).toBe('ravi');
  });
});
