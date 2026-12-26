import { BeePathType, GameRegistryEntry, PursuitMovementPattern, TherapyFamilyId, TherapyModuleId } from './types';

/**
 * Shared central registry/catalog of games in the Candela vision therapy platform.
 */
export const GAME_CATALOG: Record<TherapyModuleId, GameRegistryEntry> = {
  rotatory: {
    id: 'rotatory',
    name: 'Rotatory Wheel',
    description:
      'Moving visual-search-and-touch on a rotating wheel. Measures search time and tap errors, not acuity or letter knowledge.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['tablet', 'tv'],
  },
  sorting: {
    id: 'sorting',
    name: 'Sorting Module',
    description: 'Visual discrimination & sequential recognition exercises.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['mobile'],
  },
  bee_tracing: {
    id: 'bee_tracing',
    name: 'Bee Path Tracing',
    description: 'Smooth pursuit tracking & visual-motor path control.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['mobile'],
  },
  pursuit: {
    id: 'pursuit',
    name: 'Pursuit Module',
    description: 'Continuous visual pursuit and selective attention under motion with moving target & decoys.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['mobile'],
  },
  mobile_target: {
    id: 'mobile_target',
    name: 'Mobile Target Bouncing Pursuit',
    description: 'Standalone mobile-optimized 2-target bouncing pursuit with high contrast dark backdrop and set timers.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['mobile', 'tablet'],
  },
  geoboard: {
    id: 'geoboard',
    name: 'Draw a Pattern',
    description: 'Digitized Bernell/OEPF pattern reproduction exercise to train hand-eye coordination and spatial memory.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['mobile', 'tablet'],
  },
  peripheral_view: {
    id: 'peripheral_view',
    name: 'Peripheral View',
    description: 'Side-vision practice. Notice cues on the left, center, right, or both sides while looking at the center.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['tablet', 'tv'],
  },
  number_search: {
    id: 'number_search',
    name: 'Crowded Search',
    description: 'Figure–ground visual search — find digits hidden in a crowded field of mixed letters.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['tablet', 'mobile'],
  },
  pattern_match: {
    id: 'pattern_match',
    name: 'Hold the Code',
    description:
      'Visual memory & code discrimination — hold a flashed code and tap every exact match in a near-miss field.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['tablet', 'mobile'],
  },
  location_memory: {
    id: 'location_memory',
    name: 'Location Memory',
    description:
      'Spatial number-location memory — explore a grid one cell at a time, then recall where each number was.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['tablet', 'mobile'],
  },
  direction_sense: {
    id: 'direction_sense',
    name: 'Direction Sense',
    description:
      'Spatial rotation — see a letter and a rotate arrow, then pick the matching 90° turn.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['tablet', 'mobile'],
  },
  computer_vision: {
    id: 'computer_vision',
    name: 'Gaze Hold',
    description: 'Look-to-select — hold gaze on a still bubble until it pops.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['mobile', 'tablet'],
  },
  familiar_faces: {
    id: 'familiar_faces',
    name: 'Familiar Faces',
    description:
      'Know the people around you — name them, find them, then hold a flashed face and pick it back.',
    supportedDevices: ['mobile', 'tablet', 'tv'],
    recommendedDevices: ['tablet', 'mobile'],
  },
};

/** Primary CTA fill (`bar`) and label ink — matches dashboard module chips. */
export const MODULE_CTA: Record<TherapyModuleId, { bar: string; ink: string }> = {
  rotatory: { bar: '#3B82F6', ink: '#FFFFFF' },
  sorting: { bar: '#8B5CF6', ink: '#FFFFFF' },
  bee_tracing: { bar: '#F59E0B', ink: '#0F172A' },
  pursuit: { bar: '#22D3EE', ink: '#0F172A' },
  mobile_target: { bar: '#34D399', ink: '#052e1c' },
  geoboard: { bar: '#14B8A6', ink: '#0F172A' },
  peripheral_view: { bar: '#818CF8', ink: '#0F172A' },
  number_search: { bar: '#F59E0B', ink: '#0F172A' },
  pattern_match: { bar: '#FB7185', ink: '#0F172A' },
  location_memory: { bar: '#FBBF24', ink: '#0F172A' },
  direction_sense: { bar: '#38BDF8', ink: '#0F172A' },
  computer_vision: { bar: '#22D3EE', ink: '#0F172A' },
  familiar_faces: { bar: '#FB7185', ink: '#0F172A' },
};

export function moduleCta(id?: TherapyModuleId | null): { bar: string; ink: string } {
  return (id && MODULE_CTA[id]) || MODULE_CTA.rotatory;
}

export const ALL_MODULE_IDS: TherapyModuleId[] = Object.keys(GAME_CATALOG) as TherapyModuleId[];

export function getGameCatalogEntry(id: string): GameRegistryEntry | undefined {
  return GAME_CATALOG[id as TherapyModuleId];
}

export function isTherapyModuleId(id: string): id is TherapyModuleId {
  return id in GAME_CATALOG;
}

export function levelsForTherapyModule(id: string): GameLevelDef[] {
  if (!isTherapyModuleId(id)) return [];
  return MODULE_LEVELS[id] ?? [];
}

export interface GameLevelDef {
  id: string;
  name: string;
}

export const MODULE_LEVELS: Record<TherapyModuleId, GameLevelDef[]> = {
  rotatory: [
    { id: 'uppercase', name: 'Uppercase Rotatory' },
    { id: 'lowercase', name: 'Lowercase Rotatory' },
    { id: 'numbers', name: 'Numeric Rotatory' },
    { id: 'colors', name: 'Color Discriminant' },
  ],
  sorting: [
    { id: 'uppercase', name: 'Uppercase Alphabet Sorting' },
    { id: 'lowercase', name: 'Lowercase Alphabet Sorting' },
    { id: 'numbers', name: 'Numeric Sorting' },
  ],
  bee_tracing: [
    { id: 'straight', name: 'Straight Line' },
    { id: 'curve', name: 'Gentle Curve' },
    { id: 'zigzag', name: 'Zigzag Shifts' },
    { id: 'wave', name: 'S-Curve Wave' },
    { id: 'spiral', name: 'Spiral Pursuit' },
    { id: 'branching', name: 'Branching Path' },
    { id: 'dotted', name: 'Dotted Gap Fill' },
    { id: 'auto', name: 'Auto Progress' },
    { id: 'procedural_random', name: 'Dynamic Path' },
    { id: 'random', name: 'Random Preset Path' },
  ],
  pursuit: [
    { id: 'linear_bounce', name: 'Linear Bounce' },
    { id: 'circular_orbit', name: 'Circular Orbit' },
    { id: 'figure_eight', name: 'Figure Eight' },
    { id: 'random_walk', name: 'Random Walk' },
    { id: 'freeze_drift', name: 'Freeze & Drift' },
  ],
  mobile_target: [
    { id: 'uppercase', name: 'Uppercase Bubble Chase' },
    { id: 'lowercase', name: 'Lowercase Bubble Chase' },
    { id: 'numbers', name: 'Numeric Bubble Chase' },
    { id: 'colors', name: 'Color Discriminant Bubble Chase' },
  ],
  geoboard: [
    { id: '6', name: 'Stand and Steep' },
    { id: '1', name: 'Simple Lines' },
    { id: '2', name: 'Alphabets' },
    { id: '3', name: 'Geometric Shapes' },
    { id: '4', name: 'Numbers' },
    { id: '5', name: 'Compound Figures' },
  ],
  peripheral_view: [
    { id: 'left', name: 'Left Field' },
    { id: 'center', name: 'Center Field' },
    { id: 'right', name: 'Right Field' },
    { id: 'both', name: 'Both Fields' },
  ],
  number_search: [
    { id: 'standard', name: 'Crowded Search' },
  ],
  pattern_match: [
    { id: 'standard', name: 'Standard' },
    { id: 'compound', name: 'Compound' },
  ],
  location_memory: [
    { id: 'practice', name: 'Practice' },
    { id: 'standard', name: 'Full Grid' },
    { id: 'match', name: 'Match Pairs' },
  ],
  direction_sense: [
    { id: 'face', name: 'Face' },
    { id: 'flip', name: 'Flip' },
    { id: 'straighten', name: 'Straighten' },
  ],
  computer_vision: [{ id: 'stationary', name: 'Gaze Hold' }],
  familiar_faces: [
    { id: 'name_it', name: 'Name It' },
    { id: 'find_them', name: 'Find Them' },
    { id: 'flash_match', name: 'Hold the Face' },
  ],
};

export function resolveBeePathType(value?: string | null): BeePathType | 'auto' {
  const known = MODULE_LEVELS.bee_tracing.map((level) => level.id);
  if (value && known.includes(value)) return value as BeePathType | 'auto';
  return 'straight';
}

export function resolvePursuitPattern(value?: string | null): PursuitMovementPattern {
  const known = MODULE_LEVELS.pursuit.map((level) => level.id);
  if (value && known.includes(value)) return value as PursuitMovementPattern;
  return 'linear_bounce';
}

export function resolveLookPursuitPattern(value?: string | null): PursuitMovementPattern {
  const known = MODULE_LEVELS.computer_vision.map((level) => level.id);
  if (value && known.includes(value)) return value as PursuitMovementPattern;
  return 'stationary';
}

export function isStationaryLookPattern(pattern: string): boolean {
  return pattern === 'stationary';
}

export function pursuitPatternName(pattern: PursuitMovementPattern): string {
  return (
    MODULE_LEVELS.computer_vision.find((level) => level.id === pattern)?.name ??
    MODULE_LEVELS.pursuit.find((level) => level.id === pattern)?.name ??
    'Linear Bounce'
  );
}

export interface GameFamily {
  id: TherapyFamilyId;
  title: string;
  body: string;
  accent: string;
  bar: string;
  moduleIds: TherapyModuleId[];
}

/** Dashboard families — activities stay the existing games. */
export const GAME_FAMILIES: GameFamily[] = [
  {
    id: 'spin_field',
    title: 'Spin Field',
    body: 'Turning and sequential work on a field',
    accent: '#1D4ED8',
    bar: '#3B82F6',
    moduleIds: ['rotatory', 'sorting'],
  },
  {
    id: 'tap_timing',
    title: 'Tap Timing',
    body: 'Reach, tap, and react under motion',
    accent: '#059669',
    bar: '#34D399',
    moduleIds: ['mobile_target', 'pursuit', 'computer_vision'],
  },
  {
    id: 'look_jumps',
    title: 'Look Jumps',
    body: 'Find the next mark and land on it',
    accent: '#B45309',
    bar: '#F59E0B',
    moduleIds: ['number_search', 'peripheral_view'],
  },
  {
    id: 'glimpse_hold',
    title: 'Glimpse Hold',
    body: 'See it briefly, then use what you held',
    accent: '#BE123C',
    bar: '#FB7185',
    moduleIds: ['pattern_match', 'location_memory', 'direction_sense', 'familiar_faces'],
  },
  {
    id: 'trace_build',
    title: 'Trace & Build',
    body: 'Follow a path or rebuild a form',
    accent: '#0D9488',
    bar: '#14B8A6',
    moduleIds: ['bee_tracing', 'geoboard'],
  },
];

/**
 * Pediatric prescription families. A game may be listed here and in the standard
 * families: it is one game with one assignment, shown in both places.
 */
export const PEDIATRIC_GAME_FAMILIES: GameFamily[] = [
  {
    id: 'young_look',
    title: 'Look & Notice',
    body: 'Notice things to the side. No reading needed',
    accent: '#7C3AED',
    bar: '#A78BFA',
    moduleIds: ['peripheral_view'],
  },
];

/** Games found only in the pediatric families. Shared games count once, as standard. */
export function pediatricOnlyModuleIds(): Set<string> {
  const standard = new Set<string>(GAME_FAMILIES.flatMap((family) => family.moduleIds));
  return new Set<string>(
    PEDIATRIC_GAME_FAMILIES.flatMap((family) => family.moduleIds).filter((id) => !standard.has(id)),
  );
}

function allGameFamilies(): GameFamily[] {
  return [...GAME_FAMILIES, ...PEDIATRIC_GAME_FAMILIES];
}

export function isTherapyFamilyId(id: string): id is TherapyFamilyId {
  return allGameFamilies().some((family) => family.id === id);
}

export function getGameFamily(id: string | null | undefined): GameFamily | undefined {
  if (!id) return undefined;
  return allGameFamilies().find((family) => family.id === id);
}

export function familyForModuleId(moduleId: string): GameFamily | undefined {
  return allGameFamilies().find((family) => family.moduleIds.includes(moduleId as TherapyModuleId));
}

export interface FamilyGroup<T> {
  familyId: TherapyFamilyId | null;
  title: string;
  body: string | null;
  accent: string | null;
  bar: string | null;
  items: T[];
}

/** Resolve a catalog module id from an id and/or display name. */
export function resolveCatalogModuleId(
  moduleId?: string | null,
  moduleName?: string | null,
): TherapyModuleId | null {
  if (moduleId && isTherapyModuleId(moduleId)) return moduleId;
  if (moduleName) {
    const hit = (Object.keys(GAME_CATALOG) as TherapyModuleId[]).find(
      (id) => GAME_CATALOG[id].name === moduleName,
    );
    if (hit) return hit;
  }
  return null;
}

/** Group catalog items by dashboard family order; unknown modules land in Other. */
export function groupByGameFamily<T extends { moduleId?: string; moduleName?: string }>(
  items: readonly T[],
): FamilyGroup<T & { moduleId: string }>[] {
  type Row = T & { moduleId: string };
  const buckets = new Map<string, FamilyGroup<Row>>();
  for (const family of allGameFamilies()) {
    buckets.set(family.id, {
      familyId: family.id,
      title: family.title,
      body: family.body,
      accent: family.accent,
      bar: family.bar,
      items: [],
    });
  }
  const other: FamilyGroup<Row> = {
    familyId: null,
    title: 'Other',
    body: 'Activities outside the standard families',
    accent: null,
    bar: null,
    items: [],
  };

  for (const item of items) {
    const moduleId = resolveCatalogModuleId(item.moduleId, item.moduleName) ?? item.moduleId ?? 'unknown';
    const row = { ...item, moduleId } as Row;
    const family = familyForModuleId(moduleId);
    if (!family) {
      other.items.push(row);
      continue;
    }
    buckets.get(family.id)!.items.push(row);
  }

  const groups = allGameFamilies()
    .map((family) => {
      const group = buckets.get(family.id)!;
      const order = new Map(family.moduleIds.map((id, index) => [id, index]));
      group.items.sort((a, b) => (order.get(a.moduleId as TherapyModuleId) ?? 99) - (order.get(b.moduleId as TherapyModuleId) ?? 99));
      return group;
    })
    .filter((group) => group.items.length > 0);
  if (other.items.length > 0) groups.push(other);
  return groups;
}

/** Nest family items under their module for family → module → level layouts. */
export function groupFamilyItemsByModule<T extends { moduleId: string; moduleName: string }>(
  items: readonly T[],
): Array<{ moduleId: string; moduleName: string; items: T[] }> {
  const buckets = new Map<string, { moduleId: string; moduleName: string; items: T[] }>();
  for (const item of items) {
    const existing = buckets.get(item.moduleId);
    if (existing) {
      existing.items.push(item);
      continue;
    }
    buckets.set(item.moduleId, {
      moduleId: item.moduleId,
      moduleName: item.moduleName,
      items: [item],
    });
  }
  return Array.from(buckets.values());
}
