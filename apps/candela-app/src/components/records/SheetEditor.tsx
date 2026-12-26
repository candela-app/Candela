'use client';

import { useId, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react';
import {
  RECORD_FIELD_AREAS,
  RECORD_LIMITS,
  parseRecordSheetDefinition,
  recordFieldName,
  recordFolderPath,
  type RecordField,
  type RecordFieldArea,
  type RecordFieldDirection,
  type RecordFieldEye,
  type RecordFieldType,
  type RecordFolder,
  type RecordGraph,
  type RecordGraphType,
  type RecordGraphX,
  type RecordSheet,
  type RecordSheetDefinition,
  type RecordVisitValue,
} from '@candela/shared';
import dash from '@/components/doctor/DoctorDashboard.module.css';
import { newId, type SheetDraft } from './records-api';
import styles from './records.module.css';

const TYPE_LABELS: Record<RecordFieldType, string> = {
  number: 'Number',
  text: 'Text',
  date: 'Date',
  choice: 'Choice from a list',
  yesno: 'Yes / No',
};

const shortId = () => newId().slice(0, 8);
const emptyField = (): RecordField => ({ id: shortId(), label: '', type: 'number', required: false, better: 'none' });
const emptyDefinition = (): RecordSheetDefinition => ({
  fields: [emptyField()],
  graphs: [],
  expectedEveryDays: null,
  visitValue: 'average',
});

function NumberInput({
  value,
  onChange,
  ...rest
}: { value: number | undefined; onChange: (value: number | undefined) => void } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type'
>) {
  return (
    <input
      {...rest}
      type="number"
      step="any"
      defaultValue={value}
      onChange={(event) => onChange(event.target.value === '' ? undefined : event.target.valueAsNumber)}
      className={styles.input}
    />
  );
}

/** Path such as "Field loss › Scanning", used wherever a folder is chosen. */
export function folderLabel(folders: RecordFolder[], folderId: string): string {
  return recordFolderPath(folders, folderId)
    .reverse()
    .map((folder) => folder.name)
    .join(' › ');
}

interface Props {
  /** An existing sheet to change, or a starting point for a copy when `asCopy` is set. */
  sheet?: RecordSheet;
  asCopy?: boolean;
  folderId: string;
  folders: RecordFolder[];
  /** Folder ids the sheet may be placed in. */
  allowedFolderIds: string[];
  /** Shown above the form, e.g. who will see the sheet. */
  notice: string;
  onSave: (draft: SheetDraft) => Promise<void>;
  onCancel: () => void;
}

export function SheetEditor({ sheet, asCopy = false, folderId, folders, allowedFolderIds, notice, onSave, onCancel }: Props) {
  const [name, setName] = useState(sheet ? (asCopy ? `${sheet.name} (copy)`.slice(0, 80) : sheet.name) : '');
  const [description, setDescription] = useState(sheet?.description ?? '');
  const [folder, setFolder] = useState(folderId);
  const [visible, setVisible] = useState(sheet?.visibleToPatient ?? false);
  const [definition, setDefinition] = useState<RecordSheetDefinition>(sheet?.definition ?? emptyDefinition);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const uid = useId();
  const savedFields = sheet && !asCopy ? sheet.definition.fields : [];
  const savedIds = new Set(savedFields.map((field) => field.id));
  const unitChanged = (field: RecordField) => {
    const saved = savedFields.find((item) => item.id === field.id);
    return saved?.type === 'number' && (saved.unit ?? '') !== (field.unit?.trim() ?? '');
  };
  const numberFields = definition.fields.filter((field) => field.type === 'number');

  const patchField = (id: string, patch: Partial<RecordField>) =>
    setDefinition((current) => {
      const fields = current.fields.map((field) => (field.id === id ? { ...field, ...patch } : field));
      // A field that stops being a number leaves its graphs.
      const graphs = patch.type && patch.type !== 'number' ? withoutField(current.graphs, id) : current.graphs;
      return { ...current, fields, graphs };
    });
  const patchGraph = (id: string, patch: Partial<RecordGraph>) =>
    setDefinition((current) => ({
      ...current,
      graphs: current.graphs.map((graph) => (graph.id === id ? { ...graph, ...patch } : graph)),
    }));

  function moveField(index: number, by: number) {
    setDefinition((current) => {
      const fields = [...current.fields];
      const [moved] = fields.splice(index, 1);
      fields.splice(index + by, 0, moved);
      return { ...current, fields };
    });
  }

  function duplicateField(index: number) {
    setDefinition((current) => {
      const source = current.fields[index];
      const eye: RecordFieldEye | undefined =
        source.eye === 'left' ? 'right' : source.eye === 'right' ? 'left' : source.eye;
      const fields = [...current.fields];
      fields.splice(index + 1, 0, { ...source, id: shortId(), eye });
      return { ...current, fields };
    });
  }

  function addGraph() {
    const first = numberFields[0];
    if (!first) return;
    setDefinition((current) => ({
      ...current,
      graphs: [
        ...current.graphs,
        {
          id: shortId(),
          title: first.label || 'New graph',
          type: 'line',
          view: 'value',
          x: 'visit',
          series: [{ fieldId: first.id, label: recordFieldName(first) }],
          showTarget: true,
          showTrend: false,
        },
      ],
    }));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = parseRecordSheetDefinition(definition);
    if (parsed.ok === false) {
      setError(parsed.error);
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSave({
        folderId: folder,
        name: name.trim(),
        description: description.trim() || null,
        definition: parsed.definition,
        visibleToPatient: visible,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the sheet.');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" onClick={onCancel} disabled={saving} aria-label="Back without saving" className={styles.iconBtn}>
            <ArrowLeft className="size-[18px]" />
          </button>
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold">{sheet && !asCopy ? 'Edit sheet' : 'New sheet'}</h2>
            <p className="text-pretty text-[13px] text-[var(--doc-muted)]">{notice}</p>
          </div>
        </div>
        <button type="submit" disabled={saving} className={dash.primaryBtn}>
          {saving ? 'Saving…' : 'Save sheet'}
        </button>
      </div>
      {error && (
        <p role="alert" className="rounded-[10px] border border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] px-4 py-3 text-[13px] font-medium text-[var(--doc-error-text)]">
          {error}
        </p>
      )}

      <section className={`${dash.card} grid gap-4 p-5 sm:grid-cols-2`}>
        <div>
          <label className={styles.label} htmlFor={`${uid}-name`}>Sheet name</label>
          <input id={`${uid}-name`} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={styles.input} />
        </div>
        <div>
          <label className={styles.label} htmlFor={`${uid}-folder`}>Folder</label>
          <select id={`${uid}-folder`} required value={folder} onChange={(e) => setFolder(e.target.value)} className={styles.input}>
            {allowedFolderIds.map((id) => (
              <option key={id} value={id}>{folderLabel(folders, id)}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className={styles.label} htmlFor={`${uid}-about`}>Description (optional)</label>
          <input id={`${uid}-about`} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} className={styles.input} />
        </div>
        <div>
          <label className={styles.label} htmlFor={`${uid}-every`}>Days between visits (empty = no schedule)</label>
          <NumberInput
            id={`${uid}-every`}
            min={1}
            max={730}
            value={definition.expectedEveryDays ?? undefined}
            onChange={(value) => setDefinition((current) => ({ ...current, expectedEveryDays: value ?? null }))}
          />
        </div>
        <div>
          <label className={styles.label} htmlFor={`${uid}-visit`}>Several tries in one day: graphs show</label>
          <select
            id={`${uid}-visit`}
            value={definition.visitValue}
            onChange={(e) => setDefinition((current) => ({ ...current, visitValue: e.target.value as RecordVisitValue }))}
            className={styles.input}
          >
            <option value="average">The average</option>
            <option value="best">The best try</option>
            <option value="last">The last try</option>
          </select>
        </div>
        <label className={`${styles.check} sm:col-span-2`}>
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
          Show results to the patient (your notes stay hidden)
        </label>
      </section>

      <section className="space-y-3">
        <h3 className="text-[16px] font-semibold">Fields</h3>
        {definition.fields.map((field, index) => (
          <fieldset key={field.id} className={`${dash.card} p-4`}>
            <legend className="sr-only">Field {index + 1}</legend>
            <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto]">
              <div>
                <label className={styles.label} htmlFor={`${uid}-${field.id}-label`}>Field name</label>
                <input
                  id={`${uid}-${field.id}-label`}
                  maxLength={80}
                  value={field.label}
                  onChange={(e) => patchField(field.id, { label: e.target.value })}
                  className={styles.input}
                />
              </div>
              <div>
                <label className={styles.label} htmlFor={`${uid}-${field.id}-type`}>Type</label>
                <select
                  id={`${uid}-${field.id}-type`}
                  value={field.type}
                  disabled={savedIds.has(field.id)}
                  title={savedIds.has(field.id) ? 'The type of a saved field cannot change. Add a new field instead.' : undefined}
                  onChange={(e) => patchField(field.id, { type: e.target.value as RecordFieldType })}
                  className={styles.input}
                >
                  {Object.entries(TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                {field.type === 'number' && (
                  <>
                    <label className={styles.label} htmlFor={`${uid}-${field.id}-unit`}>Unit</label>
                    <input
                      id={`${uid}-${field.id}-unit`}
                      maxLength={32}
                      placeholder="e.g. seconds"
                      value={field.unit ?? ''}
                      onChange={(e) => patchField(field.id, { unit: e.target.value })}
                      className={styles.input}
                    />
                  </>
                )}
              </div>
              <div className="flex items-center gap-1 pb-1">
                <button type="button" aria-label="Move field up" disabled={index === 0} onClick={() => moveField(index, -1)} className={styles.iconBtn}>
                  <ArrowUp className="size-4" />
                </button>
                <button type="button" aria-label="Move field down" disabled={index === definition.fields.length - 1} onClick={() => moveField(index, 1)} className={styles.iconBtn}>
                  <ArrowDown className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="Duplicate field"
                  title="Duplicate. A left-eye field becomes a right-eye field."
                  disabled={definition.fields.length >= RECORD_LIMITS.fields}
                  onClick={() => duplicateField(index)}
                  className={styles.iconBtn}
                >
                  <Copy className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="Remove field"
                  title="Saved results keep their values"
                  disabled={definition.fields.length === 1}
                  onClick={() =>
                    setDefinition((current) => ({
                      ...current,
                      fields: current.fields.filter((item) => item.id !== field.id),
                      graphs: withoutField(current.graphs, field.id),
                    }))
                  }
                  className={styles.iconBtn}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>

            {unitChanged(field) && (
              <p role="status" className="mt-3 rounded-[10px] border border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] px-3 py-2 text-[13px] text-[var(--doc-warning-text)]">
                Older results keep their old unit and will leave the graphs. Change this only if the device now measures in the new unit.
              </p>
            )}
            {field.type === 'choice' && (
              <div className="mt-3">
                <label className={styles.label} htmlFor={`${uid}-${field.id}-options`}>Choices, one on each line</label>
                <textarea
                  id={`${uid}-${field.id}-options`}
                  rows={3}
                  value={(field.options ?? []).join('\n')}
                  onChange={(e) => patchField(field.id, { options: e.target.value.split('\n') })}
                  className={styles.input}
                />
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
              <label className={styles.check}>
                <input type="checkbox" checked={field.required} onChange={(e) => patchField(field.id, { required: e.target.checked })} />
                Must be filled in
              </label>
            </div>
            <details className="mt-3">
              <summary className={`${styles.linkBtn} w-fit`}>More settings</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={styles.label} htmlFor={`${uid}-${field.id}-eye`}>Eye</label>
                  <select
                    id={`${uid}-${field.id}-eye`}
                    value={field.eye ?? ''}
                    onChange={(e) => patchField(field.id, { eye: (e.target.value || undefined) as RecordFieldEye | undefined })}
                    className={styles.input}
                  >
                    <option value="">Not specific</option>
                    <option value="left">Left eye</option>
                    <option value="right">Right eye</option>
                    <option value="both">Both eyes</option>
                  </select>
                </div>
                <div>
                  <label className={styles.label} htmlFor={`${uid}-${field.id}-area`}>Area of vision</label>
                  <select
                    id={`${uid}-${field.id}-area`}
                    value={field.area ?? ''}
                    onChange={(e) => patchField(field.id, { area: (e.target.value || undefined) as RecordFieldArea | undefined })}
                    className={styles.input}
                  >
                    <option value="">Not specific</option>
                    {RECORD_FIELD_AREAS.map((area) => (
                      <option key={area} value={area}>{area[0].toUpperCase() + area.slice(1).replace('-', ' ')}</option>
                    ))}
                  </select>
                </div>
                {field.type === 'number' && (
                  <>
                    <div className="sm:col-span-2">
                      <label className={styles.label} htmlFor={`${uid}-${field.id}-better`}>Improvement means</label>
                      <select
                        id={`${uid}-${field.id}-better`}
                        value={field.better ?? 'none'}
                        onChange={(e) => patchField(field.id, { better: e.target.value as RecordFieldDirection })}
                        className={styles.input}
                      >
                        <option value="none">Not set (no better or worse shown)</option>
                        <option value="higher">A higher number</option>
                        <option value="lower">A lower number</option>
                      </select>
                    </div>
                    {(
                      [
                        ['min', 'Lowest allowed'],
                        ['max', 'Highest allowed'],
                        ['targetMin', 'Target from'],
                        ['targetMax', 'Target up to'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key}>
                        <label className={styles.label} htmlFor={`${uid}-${field.id}-${key}`}>{label}</label>
                        <NumberInput
                          id={`${uid}-${field.id}-${key}`}
                          value={field[key]}
                          onChange={(value) => patchField(field.id, { [key]: value })}
                        />
                      </div>
                    ))}
                  </>
                )}
              </div>
            </details>
          </fieldset>
        ))}
        <button
          type="button"
          disabled={definition.fields.length >= RECORD_LIMITS.fields}
          onClick={() => setDefinition((current) => ({ ...current, fields: [...current.fields, emptyField()] }))}
          className={dash.secondaryBtn}
        >
          <Plus className="size-4" /> Add field
        </button>
      </section>

      <section className="space-y-3">
        <h3 className="text-[16px] font-semibold">Graphs</h3>
        {definition.graphs.length === 0 && (
          <p className="text-[13px] text-[var(--doc-muted)]">Results always show in a table. Add graphs for the numbers you want to follow.</p>
        )}
        {definition.graphs.map((graph) => {
          const chosenUnit = numberFields.find((field) => field.id === graph.series[0]?.fieldId)?.unit?.trim() ?? '';
          return (
            <fieldset key={graph.id} className={`${dash.card} p-4`}>
              <legend className="sr-only">Graph {graph.title}</legend>
              <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1.2fr))_auto]">
                <div>
                  <label className={styles.label} htmlFor={`${uid}-${graph.id}-title`}>Graph title</label>
                  <input
                    id={`${uid}-${graph.id}-title`}
                    maxLength={80}
                    value={graph.title}
                    onChange={(e) => patchGraph(graph.id, { title: e.target.value })}
                    className={styles.input}
                  />
                </div>
                <div>
                  <label className={styles.label} htmlFor={`${uid}-${graph.id}-type`}>Type</label>
                  <select
                    id={`${uid}-${graph.id}-type`}
                    value={graph.x.startsWith('field:') ? 'scatter' : graph.type}
                    disabled={graph.x.startsWith('field:')}
                    onChange={(e) => patchGraph(graph.id, { type: e.target.value as RecordGraphType })}
                    className={styles.input}
                  >
                    <option value="line">Line</option>
                    <option value="bar">Bars</option>
                    <option value="scatter">Dots</option>
                  </select>
                </div>
                <div>
                  <label className={styles.label} htmlFor={`${uid}-${graph.id}-view`}>Shows</label>
                  <select
                    id={`${uid}-${graph.id}-view`}
                    value={graph.view}
                    onChange={(e) => patchGraph(graph.id, { view: e.target.value as RecordGraph['view'] })}
                    className={styles.input}
                  >
                    <option value="value">The values</option>
                    <option value="change">Change from the first test</option>
                  </select>
                </div>
                <div>
                  <label className={styles.label} htmlFor={`${uid}-${graph.id}-x`}>X axis</label>
                  <select
                    id={`${uid}-${graph.id}-x`}
                    value={graph.x}
                    onChange={(e) => patchGraph(graph.id, { x: e.target.value as RecordGraphX })}
                    className={styles.input}
                  >
                    <option value="visit">Visit number</option>
                    <option value="date">Date</option>
                    <option value="weeks">Weeks since start</option>
                    {numberFields.map((field) => (
                      <option key={field.id} value={`field:${field.id}`}>{recordFieldName(field) || 'Unnamed field'}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  aria-label={`Remove graph ${graph.title}`}
                  onClick={() => setDefinition((current) => ({ ...current, graphs: current.graphs.filter((item) => item.id !== graph.id) }))}
                  className={`${styles.iconBtn} mb-1`}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>

              <div className="mt-4">
                <p className={styles.label}>Y axis: measurements and their legend names (same unit only)</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {numberFields.map((field) => {
                    const at = graph.series.findIndex((item) => item.fieldId === field.id);
                    const blocked =
                      at < 0 &&
                      graph.series.length > 0 &&
                      ((field.unit?.trim() ?? '') !== chosenUnit || graph.series.length >= RECORD_LIMITS.series);
                    return (
                      <div key={field.id} className="flex items-center gap-2">
                        <label className={`${styles.check} min-w-0 flex-1 ${blocked ? 'opacity-50' : ''}`}>
                          <input
                            type="checkbox"
                            checked={at >= 0}
                            disabled={blocked}
                            onChange={(e) =>
                              patchGraph(graph.id, {
                                series: e.target.checked
                                  ? [...graph.series, { fieldId: field.id, label: recordFieldName(field) }]
                                  : graph.series.filter((item) => item.fieldId !== field.id),
                              })
                            }
                          />
                          <span className="truncate">{recordFieldName(field) || 'Unnamed field'}</span>
                        </label>
                        {at >= 0 && (
                          <input
                            aria-label={`Legend name for ${recordFieldName(field)}`}
                            maxLength={80}
                            value={graph.series[at].label}
                            onChange={(e) =>
                              patchGraph(graph.id, {
                                series: graph.series.map((item, i) => (i === at ? { ...item, label: e.target.value } : item)),
                              })
                            }
                            className={`${styles.input} !w-1/2`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <details className="mt-3">
                <summary className={`${styles.linkBtn} w-fit`}>Axis names, range and lines</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {(
                    [
                      ['xLabel', 'X axis name'],
                      ['yLabel', 'Y axis name'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className={styles.label} htmlFor={`${uid}-${graph.id}-${key}`}>{label}</label>
                      <input
                        id={`${uid}-${graph.id}-${key}`}
                        maxLength={80}
                        placeholder="Automatic"
                        value={graph[key] ?? ''}
                        onChange={(e) => patchGraph(graph.id, { [key]: e.target.value })}
                        className={styles.input}
                      />
                    </div>
                  ))}
                  {(
                    [
                      ['yMin', 'Y axis starts at'],
                      ['yMax', 'Y axis ends at'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className={styles.label} htmlFor={`${uid}-${graph.id}-${key}`}>{label}</label>
                      <NumberInput
                        id={`${uid}-${graph.id}-${key}`}
                        placeholder="Automatic"
                        value={graph[key]}
                        onChange={(value) => patchGraph(graph.id, { [key]: value })}
                      />
                    </div>
                  ))}
                  <label className={styles.check}>
                    <input type="checkbox" checked={graph.showTarget} onChange={(e) => patchGraph(graph.id, { showTarget: e.target.checked })} />
                    Show the target range
                  </label>
                  <label className={styles.check}>
                    <input type="checkbox" checked={graph.showTrend} onChange={(e) => patchGraph(graph.id, { showTrend: e.target.checked })} />
                    Show a trend line
                  </label>
                </div>
              </details>
            </fieldset>
          );
        })}
        <button
          type="button"
          disabled={numberFields.length === 0 || definition.graphs.length >= RECORD_LIMITS.graphs}
          onClick={addGraph}
          className={dash.secondaryBtn}
        >
          <Plus className="size-4" /> Add graph
        </button>
      </section>
    </form>
  );
}

function withoutField(graphs: RecordGraph[], fieldId: string): RecordGraph[] {
  return graphs
    .map((graph) => ({
      ...graph,
      x: graph.x === `field:${fieldId}` ? ('visit' as const) : graph.x,
      series: graph.series.filter((item) => item.fieldId !== fieldId),
    }))
    .filter((graph) => graph.series.length > 0);
}
