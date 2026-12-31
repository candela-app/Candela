/** Totals for a group of patients: all of Kandela, one hospital, or one doctor. */
export interface WeekComparison {
  now: number;
  before: number;
}

export interface GameTotals {
  gameId: string;
  sessions: number;
  patients: number;
  prescribedTo: number;
  /** Of those with the game in their plan now, how many played it. `patients` also counts the others. */
  prescribedPlayed: number;
}

export interface PracticeTimes {
  /** Sessions, Monday first. */
  weekdays: number[];
  /** Sessions, in the order of `DAY_PARTS`. */
  dayParts: number[];
}

export interface PracticeDayTotals {
  day: string;
  sessions: number;
  patients: number;
}

export interface PracticeWeek {
  /** A Monday, such as "2026-12-21". */
  weekStart: string;
  /** Patients who practised at least once. */
  practised: number;
  /** Patients who first opened their account. */
  joined: number;
}

export const DAY_PARTS = ['Morning (5 to 12)', 'Afternoon (12 to 5)', 'Evening (5 to 9)', 'Night (9 to 5)'] as const;
