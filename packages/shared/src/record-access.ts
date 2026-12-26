/** Which part of a patient's record was opened. */
export type RecordAccessArea = 'profile' | 'results' | 'device_records';

export const RECORD_ACCESS_AREA_LABELS: Record<RecordAccessArea, string> = {
  profile: 'Profile and assigned activities',
  results: 'Practice results',
  device_records: 'Hospital records',
};

export interface RecordAccessItem {
  id: string;
  viewerName: string;
  area: RecordAccessArea;
  at: string;
}
