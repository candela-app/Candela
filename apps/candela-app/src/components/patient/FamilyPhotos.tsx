'use client';

import {
  FAMILIAR_FACES_MAX_PHOTOS,
  FAMILIAR_FACES_MIN_PHOTOS,
  FAMILIAR_FACES_RELATION_PRESETS,
  normalizeRelationLabel,
} from '@candela/shared';
import { useRef, useState } from 'react';
import { DANGER_BTN, EmptyCard, FIELD } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { Loaded, messageOf } from '@/components/super-admin/Loaded';
import { deleteFamiliarFace, updateFamiliarFaceLabel, uploadFamiliarFace, type FamiliarFaceRecord } from '@/lib/api';
import { CARD, PatientPageFrame } from './PatientUi';

export function FamilyPhotos() {
  return (
    <PatientPageFrame
      title="Family photos"
      description={`People you know, used in the Familiar Faces game. It needs at least ${FAMILIAR_FACES_MIN_PHOTOS} photos.`}
    >
      <Loaded<FamiliarFaceRecord[]> path="/api/familiar-faces">
        {(photos, reload) => (
          <>
            <AddPhoto full={photos.length >= FAMILIAR_FACES_MAX_PHOTOS} onAdded={reload} />
            {photos.length === 0 ? (
              <EmptyCard>No photos yet.</EmptyCard>
            ) : (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {photos.map((photo) => (
                  <Photo key={photo.id} photo={photo} onChanged={reload} />
                ))}
              </ul>
            )}
          </>
        )}
      </Loaded>
    </PatientPageFrame>
  );
}

function AddPhoto({ full, onAdded }: { full: boolean; onAdded: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const label = normalizeRelationLabel(name);

  async function add(file: File | undefined) {
    if (!file || !label) return;
    setBusy(true);
    setError('');
    try {
      await uploadFamiliarFace(file, label);
      setName('');
      await onAdded();
    } catch (err) {
      setError(messageOf(err, 'We could not add that photo. Please try again.'));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <section className={CARD}>
      <h2 className="text-[16px] font-semibold">Add a photo</h2>
      <label htmlFor="photo-name" className="mt-3 block text-[13px] font-semibold text-[var(--doc-muted)]">
        Who is this?
      </label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input
          id="photo-name"
          list="photo-names"
          value={name}
          maxLength={64}
          onChange={(event) => setName(event.target.value)}
          placeholder="Mother, or any name"
          className={`${FIELD} w-full sm:w-72`}
        />
        <datalist id="photo-names">
          {FAMILIAR_FACES_RELATION_PRESETS.map((preset) => (
            <option key={preset} value={preset} />
          ))}
        </datalist>
        <button
          type="button"
          disabled={full || busy || !label}
          onClick={() => fileRef.current?.click()}
          className={styles.primaryBtn}
        >
          {busy ? 'Adding…' : 'Choose photo'}
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        aria-label="Photo file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(event) => void add(event.target.files?.[0])}
      />
      <p className="mt-2 text-[12px] text-[var(--doc-muted)]">
        {full ? `You have reached the limit of ${FAMILIAR_FACES_MAX_PHOTOS} photos.` : 'Type the name first, then choose a photo.'}
      </p>
      {error ? <p role="alert" className="mt-2 text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p> : null}
    </section>
  );
}

function Photo({ photo, onChanged }: { photo: FamiliarFaceRecord; onChanged: () => Promise<void> }) {
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [name, setName] = useState(photo.relationLabel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(change: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await change();
      await onChanged();
      setMode('view');
    } catch (err) {
      setError(messageOf(err, 'We could not save that. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const cancel = (
    <button type="button" disabled={busy} onClick={() => setMode('view')} className={styles.secondaryBtn}>
      Cancel
    </button>
  );

  return (
    <li className={`${styles.card} overflow-hidden`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.imageUrl} alt={photo.relationLabel} className="h-40 w-full object-cover" />
      <div className="space-y-2 p-3">
        {mode === 'rename' ? (
          <input
            aria-label="Name"
            value={name}
            maxLength={64}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            className={`${FIELD} w-full`}
          />
        ) : (
          <p className="truncate text-[14px] font-semibold">
            {mode === 'delete' ? `Delete ${photo.relationLabel}?` : photo.relationLabel}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {mode === 'view' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setName(photo.relationLabel);
                  setMode('rename');
                }}
                className={styles.secondaryBtn}
              >
                Rename
              </button>
              <button type="button" onClick={() => setMode('delete')} className={DANGER_BTN}>
                Delete
              </button>
            </>
          ) : mode === 'rename' ? (
            <>
              <button
                type="button"
                disabled={busy || !normalizeRelationLabel(name)}
                onClick={() => void run(() => updateFamiliarFaceLabel(photo.id, normalizeRelationLabel(name)!))}
                className={styles.primaryBtn}
              >
                Save
              </button>
              {cancel}
            </>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => void run(() => deleteFamiliarFace(photo.id))} className={DANGER_BTN}>
                Delete
              </button>
              {cancel}
            </>
          )}
        </div>
        {error ? <p role="alert" className="text-[12px] font-medium text-[var(--doc-error-text)]">{error}</p> : null}
      </div>
    </li>
  );
}
