/** Days without practice before a reminder. */
export const REMINDER_AFTER_DAYS = 2;
/** Days between two reminders, so there are at most two in any week. */
export const REMINDER_GAP_DAYS = 4;
/** After this many days without practice the reminders stop, until the next practice. */
export const REMINDER_STOP_DAYS = 30;

export interface PracticeReminders {
  on: boolean;
}

export interface SetPracticeReminders extends PracticeReminders {
  /** Reminders are sent in the evening of this time zone. */
  timeZone: string;
}
