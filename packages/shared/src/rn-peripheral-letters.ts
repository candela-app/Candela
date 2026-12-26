/**
 * The phone app still plays the letter version of Peripheral View.
 * These replace the website lists so the phone app does not offer the center field,
 * the pediatric group, or the blink instructions before it has the blink game.
 * Delete this file, and its line in rn.ts, when the phone app gets the blink game.
 */
import { GAME_CATALOG, MODULE_LEVELS as WEB_LEVELS, type GameFamily, type GameLevelDef } from './game-registry';
import {
  HOW_TO_PLAY as WEB_HOW_TO_PLAY,
  HOW_TO_PLAY_CLAP_STEP,
  type HowToPlayGuide,
} from './how-to-play';
import type { TherapyModuleId } from './types';

export const MODULE_LEVELS: Record<TherapyModuleId, GameLevelDef[]> = {
  ...WEB_LEVELS,
  peripheral_view: WEB_LEVELS.peripheral_view.filter((level) => level.id !== 'center'),
};

export function levelsForTherapyModule(id: string): GameLevelDef[] {
  return MODULE_LEVELS[id as TherapyModuleId] ?? [];
}

export const PEDIATRIC_GAME_FAMILIES: GameFamily[] = [];

export const HOW_TO_PLAY: Record<TherapyModuleId, HowToPlayGuide> = {
  ...WEB_HOW_TO_PLAY,
  peripheral_view: {
    moduleId: 'peripheral_view',
    title: GAME_CATALOG.peripheral_view.name,
    subtitle: 'Keep eyes on center. Tap letters to the side',
    steps: [
      { title: 'Hold the center', body: 'Keep looking at the center mark. Do not turn to look at the sides.' },
      { title: 'Letters appear out wide', body: 'Letters pop on the left, right, or both fields around you.' },
      { title: 'Tap what you notice', body: 'Tap the letter you see or hear — while your eyes stay in the middle.' },
    ],
  },
};

export function getHowToPlay(moduleId: TherapyModuleId): HowToPlayGuide {
  const guide = HOW_TO_PLAY[moduleId];
  return { ...guide, steps: [...guide.steps, HOW_TO_PLAY_CLAP_STEP] };
}
