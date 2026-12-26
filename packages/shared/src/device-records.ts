/**
 * Device records: results a hospital measures on its own equipment.
 * Nothing here names a vendor, metric or unit. Hospitals define those on each sheet.
 * Game sessions are a separate kind of data and never mix with these results.
 */

export type RecordFieldType = 'number' | 'text' | 'date' | 'choice' | 'yesno';
export type RecordFieldEye = 'left' | 'right' | 'both';
export type RecordFieldDirection = 'higher' | 'lower' | 'none';
export type RecordVisitValue = 'average' | 'best' | 'last';
export type RecordEntryStatus = 'completed' | 'incomplete' | 'missed';
export type RecordValue = string | number | boolean;

export const RECORD_FIELD_AREAS = [
  'left',
  'right',
  'upper',
  'lower',
  'upper-left',
  'upper-right',
  'lower-left',
  'lower-right',
  'centre',
] as const;
export type RecordFieldArea = (typeof RECORD_FIELD_AREAS)[number];

export interface RecordField {
  id: string;
  label: string;
  type: RecordFieldType;
  required: boolean;
  unit?: string;
  /** Allowed input range. Values outside it are refused. */
  min?: number;
  max?: number;
  /** Normal or goal range drawn on graphs. Never used to refuse a value. */
  targetMin?: number;
  targetMax?: number;
  /** Which direction is an improvement. */
  better?: RecordFieldDirection;
  eye?: RecordFieldEye;
  area?: RecordFieldArea;
  options?: string[];
}

export type RecordGraphType = 'line' | 'bar' | 'scatter';
export type RecordGraphView = 'value' | 'change';
/** "field:<id>" plots against another number field. */
export type RecordGraphX = 'visit' | 'date' | 'weeks' | `field:${string}`;

export interface RecordGraphSeries {
  fieldId: string;
  label: string;
}

export interface RecordGraph {
  id: string;
  title: string;
  type: RecordGraphType;
  view: RecordGraphView;
  x: RecordGraphX;
  series: RecordGraphSeries[];
  xLabel?: string;
  yLabel?: string;
  yMin?: number;
  yMax?: number;
  showTarget: boolean;
  showTrend: boolean;
}

export interface RecordSheetDefinition {
  fields: RecordField[];
  graphs: RecordGraph[];
  /** Expected days between visits. Null means there is no schedule. */
  expectedEveryDays: number | null;
  /** How several tries on one day become one dot. */
  visitValue: RecordVisitValue;
}

export interface RecordCondition {
  id: string;
  name: string;
  archived: boolean;
}

export interface RecordFolder {
  id: string;
  parentId: string | null;
  name: string;
  /** These two only apply to top-level folders. Subfolders follow their top folder. */
  forEveryone: boolean;
  conditionIds: string[];
  archived: boolean;
}

export interface RecordSheet {
  id: string;
  folderId: string;
  name: string;
  description: string | null;
  definition: RecordSheetDefinition;
  visibleToPatient: boolean;
  version: number;
  archived: boolean;
  /** Null for a shared hospital sheet. */
  ownerDoctorId: string | null;
}

export interface RecordEntry {
  id: string;
  sheetId: string;
  testedOn: string;
  testedTime: string | null;
  dateApproximate: boolean;
  status: RecordEntryStatus;
  statusReason: string | null;
  values: Record<string, RecordValue>;
  /** Field definitions at the time of entry, so an old result keeps its unit. */
  fields: RecordField[];
  notes: string | null;
  enteredByName: string | null;
  createdAt: string;
  updatedAt: string;
  corrected: boolean;
}

export interface RecordEntryInput {
  id: string;
  sheetVersion: number;
  testedOn: string;
  testedTime?: string | null;
  dateApproximate: boolean;
  status: RecordEntryStatus;
  statusReason?: string | null;
  values: Record<string, RecordValue>;
  notes?: string | null;
}

export interface RecordEntryChange {
  id: string;
  action: 'corrected' | 'removed';
  changedAt: string;
  changedByName: string | null;
  previous: Pick<
    RecordEntry,
    'testedOn' | 'testedTime' | 'dateApproximate' | 'status' | 'statusReason' | 'values' | 'fields' | 'notes'
  >;
}

export interface RecordLibrary {
  conditions: RecordCondition[];
  folders: RecordFolder[];
  sheets: RecordSheet[];
}

export interface PatientRecordCondition {
  conditionId: string;
  startedOn: string | null;
}

export interface PatientRecordSheet extends RecordSheet {
  entryCount: number;
  lastTestedOn: string | null;
  /** The signed-in doctor owns this sheet and may change its layout. */
  canEdit: boolean;
  /** False for archived sheets and sheets from a previous hospital or doctor. */
  canEnter: boolean;
  /** False for results saved at a previous hospital. */
  canCorrect: boolean;
  /** The sheet is outside the patient's current folders but has saved results. */
  past: boolean;
}

export interface PatientRecordsOverview {
  conditions: RecordCondition[];
  patientConditions: PatientRecordCondition[];
  /** Folders added for this patient on top of the ones their conditions show. */
  extraFolderIds: string[];
  folders: RecordFolder[];
  visibleFolderIds: string[];
  sheets: PatientRecordSheet[];
}

export interface PatientRecordSheetDetail {
  sheet: PatientRecordSheet;
  entries: RecordEntry[];
}

export const RECORD_LIMITS = { fields: 60, graphs: 20, series: 6, options: 40, folderDepth: 6 } as const;

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES: RecordFieldType[] = ['number', 'text', 'date', 'choice', 'yesno'];

export function isRecordDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export type RecordDefinitionResult =
  | { ok: true; definition: RecordSheetDefinition }
  | { ok: false; error: string };

/** Cleans an untrusted sheet layout, dropping unknown keys. Used by the server and the editor. */
export function parseRecordSheetDefinition(input: unknown): RecordDefinitionResult {
  const fail = (error: string): RecordDefinitionResult => ({ ok: false, error });
  if (!isObject(input) || !Array.isArray(input.fields) || !Array.isArray(input.graphs)) {
    return fail('The sheet layout is not valid.');
  }
  if (input.fields.length === 0) return fail('Add at least one field.');
  if (input.fields.length > RECORD_LIMITS.fields) return fail(`A sheet can have up to ${RECORD_LIMITS.fields} fields.`);
  if (input.graphs.length > RECORD_LIMITS.graphs) return fail(`A sheet can have up to ${RECORD_LIMITS.graphs} graphs.`);

  const fields: RecordField[] = [];
  const names = new Set<string>();
  for (const raw of input.fields) {
    if (!isObject(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return fail('A field is not valid.');
    const label = text(raw.label, 80);
    if (!label) return fail('Every field needs a name.');
    if (!TYPES.includes(raw.type as RecordFieldType)) return fail(`Choose a type for "${label}".`);
    if (fields.some((field) => field.id === raw.id)) return fail('Two fields share the same id.');
    const field: RecordField = { id: raw.id, label, type: raw.type as RecordFieldType, required: raw.required === true };
    if (raw.eye === 'left' || raw.eye === 'right' || raw.eye === 'both') field.eye = raw.eye;
    if ((RECORD_FIELD_AREAS as readonly unknown[]).includes(raw.area)) field.area = raw.area as RecordFieldArea;
    const nameKey = `${label.toLowerCase()}|${field.eye ?? ''}|${field.area ?? ''}`;
    if (names.has(nameKey)) return fail(`"${label}" is used twice. Give each field its own name, eye or area.`);
    names.add(nameKey);
    if (field.type === 'number') {
      field.unit = text(raw.unit, 32);
      field.min = finite(raw.min);
      field.max = finite(raw.max);
      field.targetMin = finite(raw.targetMin);
      field.targetMax = finite(raw.targetMax);
      field.better = raw.better === 'higher' || raw.better === 'lower' ? raw.better : 'none';
      if (field.min !== undefined && field.max !== undefined && field.min >= field.max) {
        return fail(`"${label}": the lowest value must be below the highest value.`);
      }
      if (field.targetMin !== undefined && field.targetMax !== undefined && field.targetMin > field.targetMax) {
        return fail(`"${label}": the target range is the wrong way round.`);
      }
    }
    if (field.type === 'choice') {
      const options = Array.isArray(raw.options)
        ? Array.from(new Set(raw.options.map((option) => text(option, 80)).filter((option): option is string => Boolean(option))))
        : [];
      if (options.length < 2) return fail(`"${label}" needs at least two choices.`);
      if (options.length > RECORD_LIMITS.options) return fail(`"${label}" can have up to ${RECORD_LIMITS.options} choices.`);
      field.options = options;
    }
    fields.push(field);
  }

  const numberField = (id: unknown) => fields.find((field) => field.id === id && field.type === 'number');
  const graphs: RecordGraph[] = [];
  for (const raw of input.graphs) {
    if (!isObject(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return fail('A graph is not valid.');
    if (graphs.some((graph) => graph.id === raw.id)) return fail('Two graphs share the same id.');
    const title = text(raw.title, 80);
    if (!title) return fail('Every graph needs a title.');
    const rawSeries = Array.isArray(raw.series) ? raw.series : [];
    if (rawSeries.length === 0) return fail(`"${title}": choose at least one measurement.`);
    if (rawSeries.length > RECORD_LIMITS.series) {
      return fail(`"${title}" can show up to ${RECORD_LIMITS.series} measurements.`);
    }
    const series: RecordGraphSeries[] = [];
    for (const item of rawSeries) {
      const field = isObject(item) ? numberField(item.fieldId) : undefined;
      if (!field || !isObject(item)) return fail(`"${title}" uses a field that is missing or is not a number.`);
      if (series.some((existing) => existing.fieldId === field.id)) return fail(`"${title}" shows "${field.label}" twice.`);
      series.push({ fieldId: field.id, label: text(item.label, 80) ?? recordFieldName(field) });
    }
    const units = new Set(series.map((item) => numberField(item.fieldId)?.unit ?? ''));
    if (units.size > 1) {
      return fail(`"${title}" mixes different units. Use one graph for each unit.`);
    }
    let x: RecordGraphX = 'visit';
    if (raw.x === 'date' || raw.x === 'weeks') x = raw.x;
    else if (typeof raw.x === 'string' && raw.x.startsWith('field:')) {
      if (!numberField(raw.x.slice(6))) return fail(`"${title}": the X axis must be a number field.`);
      x = raw.x as RecordGraphX;
    }
    const type = raw.type === 'bar' || raw.type === 'scatter' ? raw.type : 'line';
    const yMin = finite(raw.yMin);
    const yMax = finite(raw.yMax);
    if (yMin !== undefined && yMax !== undefined && yMin >= yMax) {
      return fail(`"${title}": the Y axis start must be below its end.`);
    }
    if (type === 'bar' && ((yMin !== undefined && yMin > 0) || (yMax !== undefined && yMax < 0))) {
      return fail(`"${title}": a bar graph has to include zero.`);
    }
    graphs.push({
      id: raw.id,
      title,
      type: x.startsWith('field:') ? 'scatter' : type,
      view: raw.view === 'change' ? 'change' : 'value',
      x,
      series,
      xLabel: text(raw.xLabel, 80),
      yLabel: text(raw.yLabel, 80),
      yMin,
      yMax,
      showTarget: raw.showTarget === true,
      showTrend: raw.showTrend === true,
    });
  }

  const every = finite(input.expectedEveryDays);
  if (every !== undefined && (!Number.isInteger(every) || every < 1 || every > 730)) {
    return fail('Days between visits must be between 1 and 730.');
  }
  const visitValue = input.visitValue === 'best' || input.visitValue === 'last' ? input.visitValue : 'average';
  return { ok: true, definition: { fields, graphs, expectedEveryDays: every ?? null, visitValue } };
}

/** A saved field may be renamed or removed, but never turned into a different kind of field. */
export function recordFieldTypeConflict(before: RecordField[], after: RecordField[]): string | null {
  for (const field of after) {
    const old = before.find((item) => item.id === field.id);
    if (old && old.type !== field.type) {
      return `"${old.label}" already has a type. Add a new field instead of changing it.`;
    }
  }
  return null;
}

export type RecordValuesResult =
  | { ok: true; values: Record<string, RecordValue> }
  | { ok: false; error: string };

export function parseRecordValues(
  fields: RecordField[],
  input: unknown,
  status: RecordEntryStatus,
): RecordValuesResult {
  if (!isObject(input)) return { ok: false, error: 'The values are not valid.' };
  const unknown = Object.keys(input).find((key) => !fields.some((field) => field.id === key));
  if (unknown) return { ok: false, error: 'This sheet has changed. Reload it and enter the values again.' };
  if (status === 'missed') return { ok: true, values: {} };
  const values: Record<string, RecordValue> = {};
  for (const field of fields) {
    const raw = input[field.id];
    if (raw === undefined || raw === null || raw === '') {
      if (field.required && status === 'completed') {
        return { ok: false, error: `Enter ${recordFieldName(field)}, or mark the test as not completed.` };
      }
      continue;
    }
    const wrong: RecordValuesResult = { ok: false, error: `${recordFieldName(field)} is not valid.` };
    if (field.type === 'number') {
      const value = finite(raw);
      if (value === undefined) return wrong;
      if (field.min !== undefined && value < field.min) {
        return { ok: false, error: `${recordFieldName(field)} cannot be below ${field.min}.` };
      }
      if (field.max !== undefined && value > field.max) {
        return { ok: false, error: `${recordFieldName(field)} cannot be above ${field.max}.` };
      }
      values[field.id] = value;
    } else if (field.type === 'yesno') {
      if (typeof raw !== 'boolean') return wrong;
      values[field.id] = raw;
    } else if (field.type === 'date') {
      if (!isRecordDate(raw)) return wrong;
      values[field.id] = raw;
    } else if (field.type === 'choice') {
      if (typeof raw !== 'string' || !field.options?.includes(raw)) return wrong;
      values[field.id] = raw;
    } else {
      if (typeof raw !== 'string') return wrong;
      const value = raw.trim();
      if (value.length > 2000) return { ok: false, error: `${recordFieldName(field)} is too long.` };
      if (value) values[field.id] = value;
    }
  }
  if (status === 'completed' && Object.keys(values).length === 0) {
    return { ok: false, error: 'Enter at least one value.' };
  }
  return { ok: true, values };
}

const AREA_LABEL = (area: RecordFieldArea) => area.replace('-', ' ');

/** Field name with its eye and area, e.g. "Hits (left eye, upper left)". */
export function recordFieldName(field: Pick<RecordField, 'label' | 'eye' | 'area'>): string {
  const parts = [
    field.eye === 'both' ? 'both eyes' : field.eye ? `${field.eye} eye` : '',
    field.area ? `${AREA_LABEL(field.area)} area` : '',
  ].filter(Boolean);
  return parts.length ? `${field.label} (${parts.join(', ')})` : field.label;
}

export function formatRecordValue(field: RecordField | undefined, value: RecordValue | undefined): string {
  if (value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    const shown = String(Math.round(value * 1000) / 1000);
    return field?.unit ? `${shown} ${field.unit}` : shown;
  }
  return value;
}

// ── Folders ────────────────────────────────────────────────────────────

/** The folder first, then each parent up to the top. Stops if the data loops. */
export function recordFolderPath(folders: RecordFolder[], folderId: string): RecordFolder[] {
  const path: RecordFolder[] = [];
  let current = folders.find((folder) => folder.id === folderId);
  while (current && !path.includes(current)) {
    path.push(current);
    const parentId: string | null = current.parentId;
    current = parentId ? folders.find((folder) => folder.id === parentId) : undefined;
  }
  return path;
}

export function visibleRecordFolderIds(
  folders: RecordFolder[],
  conditionIds: string[],
  extraFolderIds: string[],
): string[] {
  return folders
    .filter((folder) => {
      const path = recordFolderPath(folders, folder.id);
      if (path.some((item) => item.archived)) return false;
      const top = path[path.length - 1];
      return (
        top.forEveryone ||
        top.conditionIds.some((id) => conditionIds.includes(id)) ||
        path.some((item) => extraFolderIds.includes(item.id))
      );
    })
    .map((folder) => folder.id);
}

// ── Visits and graphs ──────────────────────────────────────────────────

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

export function daysBetween(from: string, to: string): number {
  return Math.round(dayNumber(to) - dayNumber(from));
}

export interface RecordVisit {
  /** 1-based, in test-date order. */
  number: number;
  date: string;
  approximate: boolean;
  /** Completed tries on this day, earliest first. */
  tries: RecordEntry[];
  /** Tries marked missed or not completed. They are shown as markers, never as zero. */
  unfinished: RecordEntry[];
}

/** One visit per test date. Two tests on one day are two tries in the same visit. */
export function recordVisits(entries: RecordEntry[]): RecordVisit[] {
  const sorted = [...entries].sort(
    (a, b) =>
      a.testedOn.localeCompare(b.testedOn) ||
      (a.testedTime ?? '').localeCompare(b.testedTime ?? '') ||
      a.createdAt.localeCompare(b.createdAt),
  );
  const visits: RecordVisit[] = [];
  for (const entry of sorted) {
    let visit = visits[visits.length - 1];
    if (!visit || visit.date !== entry.testedOn) {
      visit = { number: visits.length + 1, date: entry.testedOn, approximate: false, tries: [], unfinished: [] };
      visits.push(visit);
    }
    visit.approximate ||= entry.dateApproximate;
    (entry.status === 'completed' ? visit.tries : visit.unfinished).push(entry);
  }
  return visits;
}

/** One number for a visit. Tries recorded in another unit are left out, not converted. */
export function recordVisitNumber(
  visit: RecordVisit,
  field: RecordField,
  mode: RecordVisitValue,
): { value: number | null; otherUnit: number } {
  const numbers: number[] = [];
  let otherUnit = 0;
  for (const entry of visit.tries) {
    const value = entry.values[field.id];
    if (typeof value !== 'number') continue;
    const recordedAs = entry.fields.find((item) => item.id === field.id);
    if ((recordedAs?.unit ?? '') !== (field.unit ?? '')) otherUnit += 1;
    else numbers.push(value);
  }
  if (numbers.length === 0) return { value: null, otherUnit };
  if (mode === 'last') return { value: numbers[numbers.length - 1], otherUnit };
  if (mode === 'best' && field.better === 'higher') return { value: Math.max(...numbers), otherUnit };
  if (mode === 'best' && field.better === 'lower') return { value: Math.min(...numbers), otherUnit };
  return { value: numbers.reduce((sum, value) => sum + value, 0) / numbers.length, otherUnit };
}

/** Gap in days that counts as "long" and is drawn dashed. */
export function longGapDays(visits: RecordVisit[], expectedEveryDays: number | null): number {
  if (expectedEveryDays) return Math.max(expectedEveryDays * 1.5, expectedEveryDays + 2);
  const gaps = visits
    .slice(1)
    .map((visit, index) => daysBetween(visits[index].date, visit.date))
    .sort((a, b) => a - b);
  if (gaps.length < 2) return 30;
  // Lower middle value, so one long absence cannot hide itself.
  return Math.max(14, gaps[Math.floor((gaps.length - 1) / 2)] * 2);
}

export interface RecordPoint {
  visit: number;
  date: string;
  approximate: boolean;
  x: number;
  y: number;
  /** Days since the previous plotted result in this series. Null for the first. */
  gapDays: number | null;
  longGap: boolean;
}

export interface RecordTrend {
  from: { x: number; y: number };
  to: { x: number; y: number };
  early: boolean;
}

export interface RecordPlotSeries {
  field: RecordField;
  label: string;
  points: RecordPoint[];
  trend: RecordTrend | null;
}

export interface RecordPlot {
  series: RecordPlotSeries[];
  unfinished: Array<{ x: number; date: string; status: RecordEntryStatus; reason: string | null }>;
  otherUnitCount: number;
}

/** Fewest results before a trend line is drawn, and before it stops being "early". */
export const RECORD_TREND_MIN = 3;
export const RECORD_TREND_STEADY = 5;

function linearTrend(points: RecordPoint[]): RecordTrend | null {
  if (points.length < RECORD_TREND_MIN) return null;
  const n = points.length;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / n;
  const spread = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (spread === 0) return null;
  const slope = points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0) / spread;
  const at = (x: number) => ({ x, y: meanY + slope * (x - meanX) });
  const xs = points.map((point) => point.x);
  return { from: at(Math.min(...xs)), to: at(Math.max(...xs)), early: n < RECORD_TREND_STEADY };
}

export function buildRecordPlot(
  definition: RecordSheetDefinition,
  graph: RecordGraph,
  entries: RecordEntry[],
  x: RecordGraphX = graph.x,
): RecordPlot {
  const visits = recordVisits(entries);
  const longGap = longGapDays(
    visits.filter((visit) => visit.tries.length > 0),
    definition.expectedEveryDays,
  );
  const start = visits[0]?.date;
  const xField = x.startsWith('field:') ? definition.fields.find((field) => field.id === x.slice(6)) : undefined;
  let otherUnitCount = 0;

  const xOf = (visit: RecordVisit): number | null => {
    if (x === 'visit') return visit.number;
    if (x === 'date') return dayNumber(visit.date);
    if (x === 'weeks') return start ? daysBetween(start, visit.date) / 7 : 0;
    return xField ? recordVisitNumber(visit, xField, definition.visitValue).value : null;
  };

  const series = graph.series.flatMap((item): RecordPlotSeries[] => {
    const field = definition.fields.find((candidate) => candidate.id === item.fieldId);
    if (!field) return [];
    const points: RecordPoint[] = [];
    let baseline: number | null = null;
    let previousDate: string | null = null;
    for (const visit of visits) {
      const result = recordVisitNumber(visit, field, definition.visitValue);
      otherUnitCount += result.otherUnit;
      const at = xOf(visit);
      if (result.value === null || at === null) continue;
      baseline ??= result.value;
      const gapDays: number | null = previousDate ? daysBetween(previousDate, visit.date) : null;
      points.push({
        visit: visit.number,
        date: visit.date,
        approximate: visit.approximate,
        x: at,
        y: graph.view === 'change' ? result.value - baseline : result.value,
        gapDays,
        longGap: gapDays !== null && gapDays > longGap,
      });
      previousDate = visit.date;
    }
    return [{ field, label: item.label, points, trend: graph.showTrend ? linearTrend(points) : null }];
  });

  const unfinished = xField
    ? []
    : visits.flatMap((visit) =>
        visit.tries.length > 0
          ? []
          : visit.unfinished.slice(0, 1).map((entry) => ({
              x: xOf(visit) as number,
              date: visit.date,
              status: entry.status,
              reason: entry.statusReason,
            })),
      );
  return { series, unfinished, otherUnitCount };
}

export type RecordChange = 'better' | 'worse' | 'same' | 'changed';

/** Direction of a change, using only what the sheet says is an improvement. */
export function recordChange(field: RecordField, from: number, to: number): RecordChange {
  if (from === to) return 'same';
  if (field.better !== 'higher' && field.better !== 'lower') return 'changed';
  return to > from === (field.better === 'higher') ? 'better' : 'worse';
}

/**
 * Asks for a second look when a number is far from this patient's earlier results.
 * It is a typing check only and never blocks saving.
 */
export function isUnusualRecordValue(previous: number[], value: number): boolean {
  if (previous.length < 3) return false;
  const low = Math.min(...previous);
  const high = Math.max(...previous);
  const margin = Math.max((high - low) * 2, Math.abs((high + low) / 2) * 0.5);
  return value < low - margin || value > high + margin;
}

/** Whole days past the expected visit, or null when nothing is due. */
export function recordOverdueDays(
  lastTestedOn: string | null,
  expectedEveryDays: number | null,
  today: string,
): number | null {
  if (!lastTestedOn || !expectedEveryDays) return null;
  const overdue = daysBetween(lastTestedOn, today) - expectedEveryDays;
  return overdue >= 0 ? overdue : null;
}
