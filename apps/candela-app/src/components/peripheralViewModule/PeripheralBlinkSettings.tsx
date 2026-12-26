'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BLINK_DIFFICULTIES,
  BLINK_ROUND_OPTIONS,
  ClinicalColorFields,
  blinkFieldLabel,
  buildTriangleGrid,
  centerMarkPoint,
  getContrastAdjustedColor,
  trianglePoints,
  type BlinkDifficulty,
  type BlinkField,
  type BlinkMarkPlace,
  type BlinkTriangleSize,
} from '@candela/shared';
import styles from './PeripheralBlinkGame.module.css';

export interface PeripheralBlinkSettingsValue {
  difficulty: BlinkDifficulty;
  rounds: number;
  triangleSize: BlinkTriangleSize;
  markPlace: BlinkMarkPlace;
  /** Keep blinking until the triangle is tapped, instead of a set number of blinks. */
  untilTapped: boolean;
  /** Draw the whole triangle grid. */
  showOutlines: boolean;
  /** Center mark is a friendly face instead of a plain ring. */
  playful: boolean;
  /** Soft tone with every blink. */
  blinkSound: boolean;
  /** Vibrate after a tap or a missed blink. */
  vibration: boolean;
  bgColor: string;
  stimulusColor: string;
  contrast: number;
}

const SIZES: { id: BlinkTriangleSize; name: string; previewSide: number }[] = [
  { id: 'small', name: 'Small', previewSide: 26 },
  { id: 'medium', name: 'Medium', previewSide: 34 },
  { id: 'large', name: 'Large', previewSide: 44 },
];

const PREVIEW = { width: 600, height: 170 };

function Choice({
  selected,
  onSelect,
  title,
  note,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  note?: string;
}) {
  return (
    <button type="button" className={styles.choice} aria-pressed={selected} onClick={onSelect}>
      {title}
      {note ? <span>{note}</span> : null}
    </button>
  );
}

export function PeripheralBlinkSettings({
  isOpen,
  field,
  value,
  sessionRunning,
  onApply,
  onClose,
}: {
  isOpen: boolean;
  field: BlinkField;
  value: PeripheralBlinkSettingsValue;
  sessionRunning: boolean;
  onApply: (next: PeripheralBlinkSettingsValue) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (isOpen) setDraft(value);
  }, [isOpen, value]);

  const set = <K extends keyof PeripheralBlinkSettingsValue>(key: K, next: PeripheralBlinkSettingsValue[K]) =>
    setDraft((prev) => ({ ...prev, [key]: next }));

  const side = SIZES.find((item) => item.id === draft.triangleSize)?.previewSide ?? 34;
  const mark = centerMarkPoint(field, draft.markPlace, PREVIEW.width, PREVIEW.height);
  const cells = useMemo(
    () => buildTriangleGrid({ ...PREVIEW, side, field, mark, padding: 6, bottomSpace: 6 }),
    // mark is rebuilt from field and markPlace
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [side, field, draft.markPlace],
  );
  if (!isOpen) return null;
  const line = getContrastAdjustedColor(draft.stimulusColor, draft.bgColor, 0.25);
  const lit = cells[Math.floor(cells.length / 3)];

  return (
    <div className={styles.backdrop}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="blink-settings-title">
        <div className={styles.panelHead}>
          <h2 id="blink-settings-title">Peripheral View settings</h2>
          <p>{blinkFieldLabel(field)}</p>
        </div>
        <div className={styles.panelBody}>
          <svg className={styles.preview} style={{ backgroundColor: draft.bgColor }} viewBox={`0 0 ${PREVIEW.width} ${PREVIEW.height}`} aria-hidden>
            <rect width={PREVIEW.width} height={PREVIEW.height} fill={draft.bgColor} />
            {[1, 2].map((third) => (
              <line
                key={third}
                x1={(PREVIEW.width * third) / 3}
                x2={(PREVIEW.width * third) / 3}
                y1={0}
                y2={PREVIEW.height}
                stroke={line}
                strokeDasharray="4 6"
              />
            ))}
            {cells.map((cell) => (
              <polygon
                key={cell.id}
                points={trianglePoints(cell.cx, cell.cy, side, cell.up, 0.84)}
                fill={
                  cell === lit ? getContrastAdjustedColor(draft.stimulusColor, draft.bgColor, draft.contrast) : 'none'
                }
                stroke={draft.showOutlines ? line : 'none'}
              />
            ))}
            <circle cx={mark.x} cy={mark.y} r={7} fill="#38BDF8" />
          </svg>

          <fieldset className={styles.group}>
            <legend>Difficulty</legend>
            <div className={styles.choicesWide}>
              {BLINK_DIFFICULTIES.map((item) => (
                <Choice
                  key={item.id}
                  selected={draft.difficulty === item.id}
                  onSelect={() => set('difficulty', item.id)}
                  title={item.name}
                  note={item.note}
                />
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.group}>
            <legend>Blinking</legend>
            <div className={styles.choicesWide}>
              <Choice
                selected={draft.untilTapped}
                onSelect={() => set('untilTapped', true)}
                title="Until tapped"
                note="Counts the blinks before each tap"
              />
              <Choice
                selected={!draft.untilTapped}
                onSelect={() => set('untilTapped', false)}
                title="Set number"
                note="Gentle blinks three times, the others once. No tap in 3 seconds is a miss"
              />
            </div>
          </fieldset>

          <fieldset className={styles.group}>
            <legend>Triangle outlines</legend>
            <div className={styles.choices}>
              <Choice selected={!draft.showOutlines} onSelect={() => set('showOutlines', false)} title="Hidden" />
              <Choice selected={draft.showOutlines} onSelect={() => set('showOutlines', true)} title="Shown" />
            </div>
          </fieldset>

          <fieldset className={styles.group}>
            <legend>Number of rounds</legend>
            <div className={styles.choices}>
              {BLINK_ROUND_OPTIONS.map((count) => (
                <Choice
                  key={count}
                  selected={draft.rounds === count}
                  onSelect={() => set('rounds', count)}
                  title={String(count)}
                />
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.group}>
            <legend>Triangle size</legend>
            <div className={styles.choices}>
              {SIZES.map((item) => (
                <Choice
                  key={item.id}
                  selected={draft.triangleSize === item.id}
                  onSelect={() => set('triangleSize', item.id)}
                  title={item.name}
                />
              ))}
            </div>
          </fieldset>

          {field === 'left' || field === 'right' ? (
            <fieldset className={styles.group}>
              <legend>Center mark position</legend>
              <div className={styles.choices}>
                <Choice
                  selected={draft.markPlace === 'middle'}
                  onSelect={() => set('markPlace', 'middle')}
                  title="Middle of the screen"
                />
                <Choice
                  selected={draft.markPlace === 'opposite'}
                  onSelect={() => set('markPlace', 'opposite')}
                  title="Far side, for a wider view"
                />
              </div>
              <p className={styles.note}>The far side roughly doubles how far out the blinks are. It helps on small screens.</p>
            </fieldset>
          ) : null}

          <fieldset className={styles.group}>
            <legend>Center mark</legend>
            <div className={styles.choices}>
              <Choice selected={!draft.playful} onSelect={() => set('playful', false)} title="Plain ring" />
              <Choice selected={draft.playful} onSelect={() => set('playful', true)} title="Friendly face" />
            </div>
          </fieldset>

          <fieldset className={styles.group}>
            <legend>Blink sound</legend>
            <div className={styles.choices}>
              <Choice selected={draft.blinkSound} onSelect={() => set('blinkSound', true)} title="On" />
              <Choice selected={!draft.blinkSound} onSelect={() => set('blinkSound', false)} title="Off" />
            </div>
            <p className={styles.note}>
              The same soft tone plays wherever the blink is, and also in the rounds with no blink. Turn it off to rely on
              sight alone.
            </p>
          </fieldset>

          <fieldset className={styles.group}>
            <legend>Vibration</legend>
            <div className={styles.choices}>
              <Choice selected={draft.vibration} onSelect={() => set('vibration', true)} title="On" />
              <Choice selected={!draft.vibration} onSelect={() => set('vibration', false)} title="Off" />
            </div>
            <p className={styles.note}>
              Works on Android phones and tablets. iPhones, iPads and computers do not vibrate for websites.
            </p>
          </fieldset>

          <ClinicalColorFields
            bgColor={draft.bgColor}
            stimulusColor={draft.stimulusColor}
            contrast={draft.contrast}
            onBgColor={(hex) => set('bgColor', hex)}
            onStimulusColor={(hex) => set('stimulusColor', hex)}
            onContrast={(next) => set('contrast', next)}
            hint="Lower contrast makes the blink harder to see."
          />
        </div>
        <div className={styles.panelFoot}>
          {sessionRunning ? <p>Applying starts the session again.</p> : null}
          <button type="button" className={styles.cancel} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={styles.apply} onClick={() => onApply(draft)}>
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
