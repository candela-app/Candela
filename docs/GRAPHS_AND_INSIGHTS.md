# Graphs, Analytics and Insights

Every graph in the web app: where it is, what it shows, how it is calculated and which code draws it. How a single session is scored and saved is in [SESSION_METRICS_AND_ANALYTICS.md](./SESSION_METRICS_AND_ANALYTICS.md). Colours and page layout are in [UI_GUIDE.md](./UI_GUIDE.md).

"Spark" on screen means the patient. Code, APIs and tables say `patient`.

**Contents**

1. [Which page answers which question](#1-which-page-answers-which-question)
2. [Doctor: Analytics of one Spark](#2-doctor-analytics-of-one-spark)
3. [Doctor: Insights of one Spark](#3-doctor-insights-of-one-spark)
4. [How better or worse is decided](#4-how-better-or-worse-is-decided)
5. [Colours and labels on the graphs](#5-colours-and-labels-on-the-graphs)
6. [When sessions are not compared](#6-when-sessions-are-not-compared)
7. [All other graphs](#7-all-other-graphs)
8. [Data flow, APIs and access](#8-data-flow-apis-and-access)
9. [Code map](#9-code-map)
10. [Adding or changing a graph](#10-adding-or-changing-a-graph)
11. [Known limits and open decisions](#11-known-limits-and-open-decisions)

---

## 1. Which page answers which question

| Question | Page | Who |
|---|---|---|
| How is this Spark doing in general, and what should I check? | Spark's page → **Insights** | Doctor |
| How is this Spark doing in one game and level? | Spark's page → **Analytics** | Doctor |
| What happened in one session? | Spark's page → **Sessions** | Doctor |
| How are all my Sparks doing? | Side menu → **Insights**, **Analytics** | Doctor |
| Who is practising in my hospital? | **Insights**, **Spark activity**, **Reports** | Hospital admin, without games or scores |
| How is Kandela used overall? | **Insights**, **Platform activity** | Super Admin, never for one hospital |
| How am I doing? | **My progress** | Spark |

---

## 2. Doctor: Analytics of one Spark

`/doctor/patients/:id?view=analytics` · `DoctorGameAnalytics.tsx`

One game and one level at a time. Levels are never added together, because they are not equally hard.

From top to bottom:

1. **Period:** 7, 30 or 90 days, or custom dates. Always compared with the same number of days just before.
2. **Game and level.** Without a choice, the page opens the game played last in the period, on the level played last. **All levels in a list** shows one row for each level.
3. **Main card.** The result (Better, Lower, …) and the number of sessions. Then one graph for accuracy and one for time to answer, each with its averages in large type above it, as `before → now`.
4. **Settings changed.** A dashed gold line on the day a setting changed, such as speed or contrast, with the change written below. With more than 6 such days the lines are left out and a sentence says so.
5. **More measures** (closed at first): wrong-tap rate, miss rate, time to finish and efficiency, where the game has them.
6. **Sessions** of this level in the period, newest first. Five are shown, then "show all". Each opens to its counts and settings.

**Direct links:** `?view=analytics&game=<gameId>&level=<levelId>&days=7|30|90`. Build them with `patientGamePath()` in `CaseloadUi.tsx`. Insights uses this for "See each session in Analytics". Unknown values are ignored.

---

## 3. Doctor: Insights of one Spark

`/doctor/patients/:id?view=insights` · `DoctorPatientInsights.tsx`

The Spark as a whole over 7, 30 or 90 days.

The page follows the questions of a doctor. Each card starts with its answer in large type, and each fact is written once.

| Part | What it shows |
|---|---|
| **Worth checking** | Up to 3 points, each a link to the right page. Without any: "Nothing stands out in this period" |
| **Practice** | Days practised, games finished, usual day (the median minutes on a day with practice), longest break (today is not counted). The calendar has one square for each day. Shades: 0, 1–2, 3–4, 5 or more games. **When they practise** is weekday by part of the day, in the doctor's local time; it is closed at first below 1024 px. A "usual time" is named only with at least 5 games, half of them in that part of the day |
| **Progress** | How many games are better, lower, steady and so on, then one row for each game and level, lower ones first. Each opens to the same graphs as Analytics. Those with too few sessions are behind a button |
| **Plan** | How many planned games were played, and the days each one was played |

The sentences of `summary` are only in the PDF report.

**Worth checking** can contain:

| Point | Shown when |
|---|---|
| No games in the plan | The plan is empty |
| No practice | 4 days or more without a session |
| Fewer sessions | At least 4 sessions before, and now half as many or fewer |
| Lower result | A game has the result "Lower" |
| Planned but not played | The Spark practised but skipped a planned game. Not in the first 3 days of a new plan |

Insights state facts. They never give a cause, a diagnosis or a medical conclusion.

---

## 4. How better or worse is decided

"Before" is the period before, "now" is the chosen period. Each is one average over all its sessions, not an average of the session percentages.

**One measure** (`measureChange`)

| Measure | Counts as a change from |
|---|---|
| Percentages (accuracy, wrong-tap rate, miss rate) | 10 points, using the rounded numbers on the page |
| Everything else (time, efficiency) | 15% of the value before |

Smaller changes are "about the same". Higher is better for accuracy and efficiency. Lower is better for times, wrong taps and misses. **Time to finish** is never judged, because a longer session is neither good nor bad.

**A whole level** (`verdictOf`) uses accuracy and time to answer together:

| Accuracy | Time | Result |
|---|---|---|
| Better | Better or the same | **Better** |
| The same | Better | **Better** |
| The same | The same | **Steady** |
| Worse | Worse or the same | **Lower** |
| The same | Worse | **Lower** |
| Better | Worse, or the other way round | **Mixed** |

Checked before that table:

- Fewer than 5 sessions in either period: **Too early to say**.
- The setting used most differs between the periods, for example another speed or device: **Settings changed**.

These limits are constants in `packages/shared/src/patient-insights.ts`: `INSIGHT_MIN_SESSIONS` (5), `INSIGHT_ACCURACY_POINTS` (10) and `INSIGHT_TIME_SHARE` (0.15). They are sensible starting values, **not yet confirmed by a clinician**.

---

## 5. Colours and labels on the graphs

The area under a line shows the result of **that measure**. One level can have a gold accuracy graph above a green time graph.

| Area | Words beside the title | Meaning |
|---|---|---|
| Strong green | Better than before | Changed enough, in the good direction |
| Light green | About the same as before | Change too small to count |
| Gold | Worse than before | Changed enough, in the wrong direction |
| Grey | Not compared | Too few sessions, settings changed, or a measure that is never judged |

Not every area is green on purpose: green under a falling result would look like good news.

**On each graph**

- **Title line:** measure, result in words, and "Higher is better", "Lower is better" or "Shorter is better".
- **Above the two halves:** "Period before: average …" and "This period: average …".
- **Background:** the darker left part is the period before.
- **Dots and line:** pale dots are single sessions. The line joins the average of each day with practice. On phones, single sessions are hidden and days close together share one dot.
- **Hollow dots:** sessions with the earlier scoring. They have their own pale line, no coloured area, and are not in the averages.
- **Pointing at a dot** (or reaching it with the keyboard) shows the day, the value and the number of sessions.

**Axes:** accuracy always runs from 0 to 100%. Other graphs start at 0 and end at a round number. The small lines in lists cover at least 20 points, so a small change does not look dramatic.

The colour is never the only sign: the result is always written as well.

---

## 6. When sessions are not compared

| Case | What happens |
|---|---|
| **Scoring was corrected** | Bee Tracing, Bubble Chase, Location Memory, Direction Sense and Pursuit save `metricsVersion = 2` since the correction. Older sessions stay visible as hollow dots, with a note, but are left out of averages and results |
| **Two versions of a game** | Peripheral View has a blink and a letter version. Only the one played last is shown. A note counts the others |
| **Another level** | Always separate |
| **Other settings** | The result becomes "Settings changed" and the areas are grey |
| **Joined recently** | Days before the Spark joined are not counted. Without a full earlier period, the days practised are not compared |
| **Gaze Hold** | Saves no sessions, so it has no graph |
| **Very long history** | Only the newest 2,000 sessions of the two periods are used, and the page says so |

---

## 7. All other graphs

| Page | Graph | Component |
|---|---|---|
| Doctor → Overview | Practice in the last 30 days | `PracticeChart` |
| | This week and the week before, for each Spark | `GapChart` |
| Doctor → Insights | Sparks practising each week | `ColumnChart` |
| | Sparks who changed most | List of names |
| | Games: how many with the game in their plan played it | Bars |
| | Time of day | `ColumnChart` |
| Doctor → Analytics | Sparks who practised in the chosen period | Bar |
| | When Sparks last played, one slice for each Spark | `SparkRing` |
| Hospital admin → Insights | Sparks of each doctor who practised this week | Bars in `AdminInsights` |
| Hospital admin → Overview | Practice each day | `PracticeChart` |
| | How regularly Sparks practise, busiest weekdays, practising and new each week | `ColumnChart` |
| Hospital admin → Spark activity | Who practises and who has stopped; choosing a part filters the list | `SparkRing` |
| Hospital admin → Reports | Sparks who practised each month | `ColumnChart` |
| Super Admin → Overview | Practice sessions per day | `PracticeChart` |
| Super Admin → Insights | Most played games, cities | `CountBars` |
| | Sparks who play the games in their plan | Bar |
| | Time of day, ages, new each week | `ColumnChart` |
| Super Admin → Platform activity | Last practice | `RingChart` |
| | Sessions per day | `PracticeChart` |
| Super Admin → Subscriptions | Trials | `RingChart` |
| Spark → Home | Practice in the last 30 days | `PracticeChart` |
| Spark → Achievements, Subscription | How far along one goal is | `GoalRing` |
| Spark → My progress, and one level of a game | Older charts by date, see [SESSION_METRICS_AND_ANALYTICS.md](./SESSION_METRICS_AND_ANALYTICS.md#6-analytics-plots) | `DoctorPatientAnalytics`, `SessionAnalyticsPanel` |
| Hospital records | Results of other devices, as set up on each sheet | `RecordGraphCard` |

The phone app uses its own `SessionAnalyticsPanel` for Sparks and doctors. It does not have the new Analytics or Insights pages.

---

## 8. Data flow, APIs and access

```mermaid
flowchart LR
  Game[Finished game] -->|POST /api/game-sessions| Table[(game_sessions)]
  Table --> Service[PatientInsightsService]
  Plan[(prescriptions and revisions)] --> Service
  Service -->|buildPatientInsights| Insights[Insights page]
  Service -->|buildGameAnalytics| Analytics[Analytics page]
  Insights -->|game, level, days in the link| Analytics
```

| Method | Path | Query |
|---|---|---|
| GET | `/api/doctors/me/patients/:patientId/insights` | `days` (7, 30 or 90; default 30), `timeZone` |
| GET | `/api/doctors/me/patients/:patientId/game-analytics` | `game` (optional), `from`, `to`, `timeZone` |

- **Doctor only.** A patient who is not this doctor's returns 404, the same as one who does not exist.
- **Every opening is logged** (`@LogsRecordAccess('results')`), and the Spark can see it on their Privacy page.
- **Nothing is stored.** Results are worked out on every request, so changed rules apply to old sessions at once.
- Lists of single answers are not loaded, because they are large and not needed for averages.
- Hospital admin and Super Admin graphs use other endpoints that never return scores.

---

## 9. Code map

| Concern | Where |
|---|---|
| Insights rules, limits, `measureChange`, `verdictOf` | `packages/shared/src/patient-insights.ts` |
| Analytics of one game | `packages/shared/src/game-analytics.ts` |
| Averages of one level | `packages/shared/src/level-analytics.ts` |
| Which games had their scoring corrected | `packages/shared/src/scoring-version.ts` |
| Database queries | `apps/candela-backend/src/auth/patient-insights.service.ts` |
| Routes | `apps/candela-backend/src/auth/role.controllers.ts` (`DoctorController`) |
| Line graph, small line, colour key, result label | `apps/candela-app/src/components/doctor/ProgressCharts.tsx` |
| Pages | `DoctorGameAnalytics.tsx`, `DoctorPatientInsights.tsx` in the same folder |
| Bars, columns, rings, tooltip | `apps/candela-app/src/components/super-admin/Charts.tsx` |
| Sessions per day | `apps/candela-app/src/components/super-admin/PracticeChart.tsx` |
| Hospital-device graphs | `apps/candela-app/src/components/records/RecordGraphCard.tsx` |
| Tests | `patient-insights.test.ts`, `game-analytics.test.ts` (shared), `patient-insights.integration.test.ts` (backend) |

Graphs are plain HTML and SVG. There is no chart library.

---

## 10. Adding or changing a graph

1. Put the calculation in `packages/shared` with a test. The page should only draw.
2. Reuse a component from section 7 before writing a new one.
3. For a before-and-now line, use `SessionChart` with `verdict`, `before`, `now` and `better`. It picks the colour and the words itself. Use `better={null}` when neither direction is clearly good.
4. Write the numbers or a table beside the graph. Never rely on colour or pointing alone.
5. Do not put two scales on one graph. Use two graphs.
6. When a game's scoring changes, raise its number in `CORRECTED_SCORING`. Otherwise doctors will read the correction as a change in the Spark.
7. After changing `packages/shared`, run `npm run build:shared` and restart the backend.

---

## 11. Known limits and open decisions

- **The limits** of 5 sessions, 10 points and 15% need a clinician's approval.
- **Straighten** (Direction Sense) always scores 100%, so its accuracy says nothing yet.
- **Planned:** print or save the Analytics page; a simpler My progress page for Sparks, without "Lower".
- **Paused:** insights for hospital-device results.

## Saving reports and pictures

- **Download report** (a doctor's Insights and Analytics of one Spark) saves a PDF. Insights covers every game; Analytics covers the chosen game, with the chosen level or all levels.
- The layouts are in `components/doctor/ProgressReports.tsx`. Each `Part` stays in one piece on a page; a long table continues on the next page with its headings.
- The picture button on a graph saves that graph alone, without the Spark's name.
- `lib/report-pdf.ts` makes both in the browser. Nothing is sent to a server. The PDF holds pictures of the page, so its text cannot be selected.
- Use written-out colours, not `var(--…)`, for `stroke` and `fill` in graphs. Saved pictures do not know the named ones.
