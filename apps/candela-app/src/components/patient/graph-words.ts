import type { AnalyticsMetricId } from '@candela/shared';

/**
 * Everyday words for the graphs on My progress. Doctors see the exact terms in `session-analytics-copy.ts`.
 * Each text must still match how that number is worked out there.
 */
export type GraphWords = {
  /** Heading of the graph, and its name in the list of graphs. */
  title: string;
  /** Which direction is the good one. */
  goal: string;
  /** Short name beside the graph. */
  axis: string;
  meaning: string;
  up: string;
  down: string;
};

/** These games are answered by choosing, not by tapping a target. */
const ANSWER_GAMES = new Set(['location_memory', 'direction_sense', 'familiar_faces']);

function rightWords(gameId: string): GraphWords {
  if (gameId === 'bee_tracing') {
    return {
      title: 'Staying on the path',
      goal: 'Higher is better',
      axis: 'On the path (%)',
      meaning: 'How much of your line stayed on the path. 100% means you never left it.',
      up: 'You stayed on the path more.',
      down: 'You left the path more. A harder path can do this too.',
    };
  }
  const geoboard = gameId === 'geoboard';
  return {
    title: geoboard ? 'Patterns you got right' : 'How many you got right',
    goal: 'Higher is better',
    axis: 'Right (%)',
    meaning: geoboard
      ? 'How many of your patterns were right. 80% means 8 out of 10. Wrong or unfinished patterns, or running out of time, bring it down.'
      : `How many of your tries were right. 80% means 8 out of 10. ${
          ANSWER_GAMES.has(gameId) ? 'Wrong answers' : 'Wrong or extra taps'
        }, or running out of time, can bring it down.`,
    up: 'You got more right.',
    down: 'You got fewer right. A harder level can do this too.',
  };
}

function speedWords(gameId: string): GraphWords {
  const [title, meaning] =
    gameId === 'bee_tracing'
      ? ['How soon you started', 'How long you took to start once the path was ready.']
      : gameId === 'geoboard'
        ? ['Time for each pattern', 'How long you took to finish a pattern. Only the right ones count.']
        : ['How fast you were', 'How long you took to get each one right.'];
  return {
    title,
    goal: 'Lower is faster',
    axis: 'Seconds',
    meaning,
    up: 'You took more time. That is fine if you are getting more right.',
    down: 'You were faster. That is good if you still get as many right.',
  };
}

export function graphWords(gameId: string, metric: AnalyticsMetricId): GraphWords {
  const geoboard = gameId === 'geoboard';
  switch (metric) {
    case 'accuracy':
      return rightWords(gameId);
    case 'reaction':
      return speedWords(gameId);
    case 'efficiency':
      return {
        title: 'Right and fast together',
        goal: 'Higher is better',
        axis: 'Points',
        meaning: `One number for ${
          gameId === 'bee_tracing' ? 'staying on the path and starting quickly' : 'getting it right and being fast'
        }. Compare it only with your own earlier days in this game, not with other games.`,
        up: 'You did better at one of them, or at both.',
        down: 'You were slower, or got fewer right.',
      };
    case 'wrongTapRate': {
      const what = geoboard ? 'patterns' : ANSWER_GAMES.has(gameId) ? 'answers' : 'taps';
      return {
        title: `Wrong ${what}`,
        goal: 'Lower is better',
        axis: `Wrong ${what} (%)`,
        meaning: geoboard
          ? 'How many of your tries had a wrong dot or a wrong shape. 10% means 1 out of 10.'
          : `How many of your tries were ${what === 'answers' ? 'a wrong answer' : 'a tap on the wrong thing'}. 10% means 1 out of 10.`,
        up: 'There were more mistakes. A harder level can do this too.',
        down: 'There were fewer mistakes.',
      };
    }
    case 'missRate':
      return {
        title: geoboard ? 'Unfinished patterns' : 'Taps on empty space',
        goal: 'Lower is better',
        axis: geoboard ? 'Unfinished (%)' : 'Empty taps (%)',
        meaning: geoboard
          ? 'How many of your patterns were not finished. 10% means 1 out of 10.'
          : 'How many of your tries landed where there was nothing. 10% means 1 out of 10.',
        up: geoboard ? 'More patterns were left unfinished.' : 'More taps landed on empty space.',
        down: geoboard ? 'You finished more of your patterns.' : 'Fewer taps landed on empty space.',
      };
    case 'duration':
      return {
        title: 'How long a game took',
        goal: 'Lower means you finished sooner',
        axis: 'Seconds',
        meaning: 'The time from the start of a game to its end. If the time runs out, the line stays high.',
        up: 'Your games took longer. That is fine if you are getting more right.',
        down: 'You finished sooner. That is good if you still get as many right.',
      };
  }
}

/** A result as people say it: "80%", "2.4 sec". */
export function graphValue(value: number, metric: AnalyticsMetricId): string {
  if (metric === 'accuracy' || metric === 'wrongTapRate' || metric === 'missRate') return `${Math.round(value)}%`;
  const number = value >= 10 ? String(Math.round(value)) : value.toFixed(1);
  return metric === 'efficiency' ? number : `${number} sec`;
}
