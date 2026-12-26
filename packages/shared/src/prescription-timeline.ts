import type { PatientAssignmentItem, PatientAssignmentRevision } from './auth-types';
import { MODULE_LEVELS, isTherapyModuleId } from './game-registry';
import { assignmentLevelName } from './prescription-coverage';

/** Every tick on the prescribe screen saves a revision. Ticks by one doctor this close together are one change. */
export const SAME_CHANGE_MS = 30 * 60 * 1000;

export interface PrescriptionGameChange {
  moduleId: string;
  kind: 'added' | 'changed' | 'removed';
  /** Level names. For a removed game, the levels it had. */
  levelsAdded: string[];
  levelsRemoved: string[];
}

export interface PrescriptionTimelineEntry {
  /** The last revision in the group. */
  id: string;
  from: string;
  to: string | null;
  actorLabel: string;
  isFirst: boolean;
  changes: PrescriptionGameChange[];
  /** The full prescription after this change. */
  assignments: PatientAssignmentItem[];
  sessionCount: number;
  lastSessionAt: string | null;
}

/** Level names in catalogue order, without repeats. */
export function assignmentLevelNames(moduleId: string, levels: readonly string[]): string[] {
  const order = isTherapyModuleId(moduleId) ? MODULE_LEVELS[moduleId].map((level) => level.name) : [];
  const names = Array.from(new Set(levels.map((level) => assignmentLevelName(moduleId, level))));
  const position = (name: string) => {
    const index = order.indexOf(name);
    return index < 0 ? order.length : index;
  };
  return names.sort((a, b) => position(a) - position(b));
}

export function hasEveryLevel(moduleId: string, names: readonly string[]): boolean {
  if (!isTherapyModuleId(moduleId)) return false;
  const all = MODULE_LEVELS[moduleId];
  return all.length > 1 && all.every((level) => names.includes(level.name));
}

export function comparePrescriptions(
  before: readonly PatientAssignmentItem[],
  after: readonly PatientAssignmentItem[],
): PrescriptionGameChange[] {
  const added: PrescriptionGameChange[] = [];
  const changed: PrescriptionGameChange[] = [];
  for (const item of after) {
    const { moduleId } = item;
    const now = assignmentLevelNames(moduleId, item.levels);
    const previous = before.find((other) => other.moduleId === moduleId);
    if (!previous) {
      added.push({ moduleId, kind: 'added', levelsAdded: now, levelsRemoved: [] });
      continue;
    }
    const then = assignmentLevelNames(moduleId, previous.levels);
    const levelsAdded = now.filter((name) => !then.includes(name));
    const levelsRemoved = then.filter((name) => !now.includes(name));
    if (levelsAdded.length || levelsRemoved.length) {
      changed.push({ moduleId, kind: 'changed', levelsAdded, levelsRemoved });
    }
  }
  const removed = before
    .filter((item) => !after.some((other) => other.moduleId === item.moduleId))
    .map(
      (item): PrescriptionGameChange => ({
        moduleId: item.moduleId,
        kind: 'removed',
        levelsAdded: [],
        levelsRemoved: assignmentLevelNames(item.moduleId, item.levels),
      }),
    );
  return [...added, ...changed, ...removed];
}

function later(a: string | null, b: string | null): string | null {
  if (!a || !b) return a ?? b;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

/** Newest first. Stored revisions are never changed: this only decides how they are shown. */
export function buildPrescriptionTimeline(revisions: readonly PatientAssignmentRevision[]): PrescriptionTimelineEntry[] {
  const ordered = revisions.slice().sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));

  const groups: PatientAssignmentRevision[][] = [];
  for (const revision of ordered) {
    const group = groups[groups.length - 1];
    const last = group?.[group.length - 1];
    if (
      last &&
      last.actorDoctorId === revision.actorDoctorId &&
      Date.parse(revision.effectiveFrom) - Date.parse(last.effectiveFrom) <= SAME_CHANGE_MS
    ) {
      group.push(revision);
    } else {
      groups.push([revision]);
    }
  }

  const entries: PrescriptionTimelineEntry[] = [];
  for (const group of groups) {
    const last = group[group.length - 1];
    const previous = entries[entries.length - 1];
    const changes = comparePrescriptions(previous?.assignments ?? [], last.assignments);
    const sessionCount = group.reduce((total, revision) => total + revision.sessionCount, 0);
    const lastSessionAt = group.reduce<string | null>((latest, revision) => later(latest, revision.lastSessionAt), null);
    if (changes.length === 0) {
      // Ticked and unticked again: the earlier prescription simply stayed in use.
      if (previous) {
        previous.to = last.effectiveTo;
        previous.sessionCount += sessionCount;
        previous.lastSessionAt = later(previous.lastSessionAt, lastSessionAt);
      }
      continue;
    }
    entries.push({
      id: last.id,
      from: group[0].effectiveFrom,
      to: last.effectiveTo,
      actorLabel: last.actorLabel,
      isFirst: entries.length === 0,
      changes,
      assignments: last.assignments,
      sessionCount,
      lastSessionAt,
    });
  }
  return entries.reverse();
}
