import { GAME_CATALOG } from './game-registry';
import type { TherapyModuleId } from './types';

export interface HowToPlayStep {
  title: string;
  body: string;
}

export interface HowToPlayGuide {
  moduleId: TherapyModuleId;
  title: string;
  subtitle: string;
  steps: HowToPlayStep[];
}

export const HOW_TO_PLAY: Record<TherapyModuleId, HowToPlayGuide> = {
  rotatory: {
    moduleId: 'rotatory',
    title: GAME_CATALOG.rotatory.name,
    subtitle: 'Find and tap the matching mark on the spinning wheel',
    steps: [
      { title: 'Watch the wheel', body: 'Bubbles ride around the spinning wheel. Keep your eyes on them as they turn.' },
      { title: 'Three practice taps', body: 'The first three targets are just to learn the motion. They are not scored. After the third tap, the bubbles rearrange into a new layout for the scored round.' },
      { title: 'Find the target', body: 'A letter, number, or color is shown and/or spoken. Each scored letter or number appears once.' },
      { title: 'Tap the match', body: 'Tap only the matching bubble. A wrong bubble and a miss on empty space are different errors.' },
    ],
  },
  sorting: {
    moduleId: 'sorting',
    title: GAME_CATALOG.sorting.name,
    subtitle: 'Tap the next item in order',
    steps: [
      { title: 'See the set', body: 'Letters or numbers sit on the field. You will sort them in sequence.' },
      { title: 'Go in order', body: 'A then B then C, or 1 then 2 then 3 — always the next one.' },
      { title: 'Tap the next', body: 'Tap only the next item. Skip-ahead or wrong taps are misses.' },
    ],
  },
  bee_tracing: {
    moduleId: 'bee_tracing',
    title: GAME_CATALOG.bee_tracing.name,
    subtitle: 'Follow the bee along the path',
    steps: [
      { title: 'Find the path', body: 'A bee flies along a line. That line is the route to follow.' },
      { title: 'Stay on the line', body: 'Trace with your finger. Stay on the path — drifting off is a miss.' },
      { title: 'Finish the route', body: 'Reach the end of the path to complete the round.' },
    ],
  },
  pursuit: {
    moduleId: 'pursuit',
    title: GAME_CATALOG.pursuit.name,
    subtitle: 'Track the glowing target and tap it',
    steps: [
      { title: 'Watch the target', body: 'One bubble is the target. It keeps moving across the screen.' },
      { title: 'Ignore decoys', body: 'Other bubbles try to distract you. Do not tap those.' },
      { title: 'Tap when you can', body: 'Keep tracking, then tap the target. One session is 20 bubbles in a row.' },
    ],
  },
  mobile_target: {
    moduleId: 'mobile_target',
    title: GAME_CATALOG.mobile_target.name,
    subtitle: 'Tap the bouncing target, not the decoy',
    steps: [
      { title: 'Two bubbles bounce', body: 'Targets bounce around the dark field. One is the match.' },
      { title: 'Tap the match', body: 'Tap the called letter, number, or color. Leave the decoy alone.' },
      { title: 'Finish the set', body: 'Each set is timed. Keep going until the set ends.' },
    ],
  },
  geoboard: {
    moduleId: 'geoboard',
    title: GAME_CATALOG.geoboard.name,
    subtitle: 'Look, remember, then draw the same pattern',
    steps: [
      { title: 'Study the figure', body: 'A pattern is shown on the board. Look at the lines carefully.' },
      { title: 'Draw it back', body: 'Connect the dots to rebuild the same figure on your board.' },
      { title: 'Match the shape', body: 'Match the model as closely as you can before time is up.' },
    ],
  },
  peripheral_view: {
    moduleId: 'peripheral_view',
    title: GAME_CATALOG.peripheral_view.name,
    subtitle: 'Look at the center. Catch the blink at the side',
    steps: [
      { title: 'Look at the center mark', body: 'Keep your eyes on the round mark the whole time. Do not search for the blink.' },
      { title: 'A triangle blinks', body: 'It appears somewhere at the side after a short wait.' },
      { title: 'Tap it as soon as you notice it', body: 'It keeps blinking until you tap it, unless this is changed in the settings. If nothing blinks, just wait.' },
      { title: 'Watch for the star', body: 'Now and then the center mark turns into a star. Tap the star when you see it.' },
    ],
  },
  number_search: {
    moduleId: 'number_search',
    title: GAME_CATALOG.number_search.name,
    subtitle: 'Find digits hidden in a crowd of letters',
    steps: [
      { title: 'Scan the crowd', body: 'Digits hide among mixed letters. Look carefully across the field.' },
      { title: 'Find the next number', body: 'Search in order — the next digit you need is the one to tap.' },
      { title: 'Tap each find', body: 'Tap every digit as you find it until the search is done.' },
    ],
  },
  pattern_match: {
    moduleId: 'pattern_match',
    title: GAME_CATALOG.pattern_match.name,
    subtitle: 'Hold the flashed code, then tap every exact match',
    steps: [
      { title: 'See the code', body: 'A code flashes briefly. Hold it in your mind.' },
      { title: 'Scan the field', body: 'Many similar codes appear. Most are near-misses, not exact.' },
      { title: 'Tap exact matches', body: 'Tap every code that matches exactly. Skip the look-alikes.' },
    ],
  },
  location_memory: {
    moduleId: 'location_memory',
    title: GAME_CATALOG.location_memory.name,
    subtitle: 'Remember where each number sat, then tap them back',
    steps: [
      { title: 'Peek the grid', body: 'Numbers hide in cells. Open one cell at a time and remember where it was.' },
      { title: 'Hold the map', body: 'When the grid hides again, keep a picture of each number’s place.' },
      { title: 'Tap them back', body: 'Tap the cells in the right order to show where each number was.' },
    ],
  },
  direction_sense: {
    moduleId: 'direction_sense',
    title: GAME_CATALOG.direction_sense.name,
    subtitle: 'See the turn, then pick the matching letter',
    steps: [
      { title: 'See the letter and arrow', body: 'A letter is shown with a rotate arrow — that is the turn to imagine.' },
      { title: 'Turn it in your head', body: 'Imagine the letter rotating 90° the way the arrow points.' },
      { title: 'Pick the match', body: 'Tap the option that matches the turned letter.' },
    ],
  },
  computer_vision: {
    moduleId: 'computer_vision',
    title: GAME_CATALOG.computer_vision.name,
    subtitle: 'Look at the still bubble and hold your gaze until it pops',
    steps: [
      { title: 'Face the camera', body: 'Keep your face in view. The session pauses if the camera loses you.' },
      { title: 'Hold your look', body: 'One still bubble sits in the center. Look at it to pop it. It comes back so you can pop again until you quit.' },
      { title: 'Quit when done', body: 'Open the menu and tap Quit to leave and turn the camera off.' },
    ],
  },
  familiar_faces: {
    moduleId: 'familiar_faces',
    title: GAME_CATALOG.familiar_faces.name,
    subtitle: 'Name, find, or hold a face you know',
    steps: [
      { title: 'Add the people', body: 'A parent uploads photos and types who each person is — Mother, Nani, or any name you use.' },
      { title: 'Watch the prompt', body: 'You may see one face to name, all faces to find a relation, or a face that flashes then hides.' },
      { title: 'Tap the match', body: 'Tap the relation or the photo that matches. After every photo, the results card opens.' },
    ],
  },
};

/** Shown before every game. */
export const STOP_IF_UNWELL =
  'Stop if you feel unwell. If you get dizziness, a headache or eye pain, stop playing, rest, and tell your doctor.';

export const HOW_TO_PLAY_CLAP_STEP: HowToPlayStep = {
  title: 'Clap along at the end',
  body: 'When the results card opens, clap along to celebrate finishing the session.',
};

export function getHowToPlay(moduleId: TherapyModuleId): HowToPlayGuide {
  const guide = HOW_TO_PLAY[moduleId];
  return { ...guide, steps: [...guide.steps, HOW_TO_PLAY_CLAP_STEP] };
}
