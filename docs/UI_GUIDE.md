# UI guide

How the signed-in web app looks and behaves, so new pages match. It covers `apps/candela-app`. The public website and the phone app have their own styles, and the screens inside the games keep their own colours. Graph details are in [GRAPHS_AND_INSIGHTS.md](./GRAPHS_AND_INSIGHTS.md).

## 1. Principles

1. Same layout and parts for every role.
2. Say the most important thing first, details on request.
3. Plain, short sentences. No technical words on screen.
4. Colour supports the words and never replaces them.
5. Do not redesign a page when only a part of it needs to change.

## 2. Words

| On screen | In code, APIs and database | Notes |
|---|---|---|
| **Spark**, **Sparks** | `patient` | Always with a capital S: "a Spark", "My Sparks" |
| Hospital | `organization` | "Organisation" where a clinic may also be meant |
| Kandela | `candela` | Product name on screen |

- The **consent page** still says "patient", because it is a legal agreement and must be exact. The **public website**, with the privacy policy and terms, does too.
- Page addresses stay `/doctor/patients/…`, so saved links keep working.
- Say "adds to therapy", never "replaces". Results are game results, not a medical test.
- Graphs a Spark sees use the everyday words in `components/patient/graph-words.ts`, for example "How many you got right", not "Accuracy". Doctors keep the exact terms.
- On screen, use British spelling: practise (verb), practice (noun), organisation.

## 3. Colours

Defined as `--doc-*` in `components/doctor/DoctorDashboard.module.css` (`.doctorShell`) and as Tailwind names in `tailwind.config.js`. Use these names, not the hex values.

| Use | Colour | Variable |
|---|---|---|
| Page background | Cream `#f5f0e1` | `--doc-bg` |
| Cards | White `#ffffff` | `--doc-surface` |
| Quiet areas, hover | `#faf8f1`, `#f3eee0` | `--doc-surface-subtle`, `--doc-surface-hover` |
| Main colour: buttons, active menu item, graph lines | Navy `#2c3e5c` | `--doc-primary`, `--doc-accent` |
| Small highlights | Gold `#e0a93a` | `--doc-highlight` |
| Text, quiet text | `#1c2738`, `#5f6470` | `--doc-text`, `--doc-muted` |
| Lines | `#e4dcc6`, `#cfc5a9` | `--doc-border`, `--doc-border-strong` |
| Good | Green text `#047857` | `--doc-success-*` |
| Needs attention | Brown-orange text `#9a3412` | `--doc-warning-*` |
| Error, delete | Red text `#b42318` | `--doc-error-*` |

- **Gold is too pale for text on white.** Use it for lines, marks and areas, with the meaning written beside it.
- Green, orange and red always mean a state. Do not use them as decoration.
- Graph steps of one colour: `#2c3e5c`, `#5f7ba6`, `#9db0cc`.
- There is no dark mode.

## 4. Type and sizes

- Font: **Poppins**, everywhere.
- Usual sizes: page section title 20 px, card title 16 px, text 13–14 px, notes 12 px, large numbers 24 px. Weight 600 for titles and numbers.
- Numbers in tables and graphs use equal-width digits (`tabular-nums`).
- Content is at most 1184 px wide. Cards have 13 px corners and 20–24 px padding.

## 5. Page frame and menus

Every role has the same frame: a side menu on the left and content on the right. The menu is 244 px wide, or 72 px when collapsed, and the choice is remembered on the device. On small screens it opens over the page. It scrolls without a scrollbar; a fade and an arrow show that there is more.

| Role | Groups and pages |
|---|---|
| **Doctor** `/doctor` | Workspace: Overview, My Sparks, Invitations, Prescriptions, Transfers · Follow-up: Sparks to review, Recent practice, Hospital records · Insights: Insights, Analytics, Games guide · Account: My clinics, Announcements, My profile, Help |
| **Hospital admin** `/admin` | Workspace: Overview, Doctors, Sparks, Invitations, Transfers · Insights: Insights, Spark activity, Reports, Device records · Communication: Announcements · Organisation: Organisation profile, Administrators, Activity log, Help |
| **Super Admin** `/super-admin` | Platform: Overview, Insights, Hospitals, Spark calls, Users and access · Product: Subscriptions, Games, Platform activity · System: Announcements, Team, Audit log, Settings. A Kandela **employee** gets Home and only the pages of their role |
| **Spark** `/dashboard` | Practice: Home, Your plan, All games, Calendar · Progress: My progress, Sessions, Achievements, Hospital records · Care: My doctor, Family photos, Announcements · Account: Profile, Privacy, Subscription, Help |

Family photos appears only when it applies to that Spark.

A Spark's page for the doctor has these buttons: **Analytics, Insights, Sessions, Prescription, Devices**. Until the Spark has joined, **Invitation** comes first; after that it is not shown.

Menu code: `DashboardSidebar.tsx` and `MenuScroller.tsx` in `components/admin`, filled by `DoctorShell`, `AdminSidebar`, `SuperAdminShell` and `PatientShell`.

## 6. Shared parts

| Part | Use it for | Where |
|---|---|---|
| Card | Every block of content | `styles.card` |
| `StatCard` | One number with a note | `super-admin/StatCard.tsx` |
| `InsightCard` | A graph with title and description | `super-admin/InsightCards.tsx` |
| `VerdictPill` | Better, Lower, Steady, … | `doctor/ProgressCharts.tsx` |
| `ColourKey` | Meaning of the areas under a line | `doctor/ProgressCharts.tsx` |
| `Tip` | Text shown when pointing at something | `super-admin/Charts.tsx` |
| `OpenList` | A list with names: Super Admin gives a reason, for an employee it opens at once | `super-admin/OpenList.tsx` |
| `Loaded` | Loading, error and content of a request | `super-admin/Loaded.tsx` |
| `SearchToggle` | A search icon that opens into a bar. On a phone the bar covers its row, which must be `relative` | `common/SearchToggle.tsx` |
| `SearchedPatients` | List by name, with search and letters to jump to | `doctor/CaseloadUi.tsx` |
| `AnnouncementBanners` | Important messages above the page | `layout/HeaderControls.tsx` |

Paths are inside `apps/candela-app/src/components`.

**Announcement banner:** a white card with a gold line on the left, or a red line and the word "Urgent:" for critical messages. Long text is folded to two lines, and "Read more" appears only when something is hidden.

**Streak:** on a Spark's Home page, a small moving flame sits on the "days in a row" number. It shows at 0 days too.

**Lists of people** are in alphabetical order, with letters at the side to jump to a name.

## 7. Layout of a result card

The result first, in large type, with a quiet line under it. Each number is written once, above the graph it belongs to. Graphs below, over the full width.

### On phones

Phone styles use `max-sm:` (below 640 px), so tablets and computers do not change.

- The top bar has a solid background, so content never shows through its buttons.
- The bar at the bottom holds the three most used pages and **More**, which opens the whole menu from the right. The bar is frosted glass, and a drop of clear blue glass (`phoneGlass`) with a navy icon and name inside slides to a page as soon as it is tapped. Its front end runs ahead and its back end drags behind, and a finger can also drag it along the bar and let go on a page (`use-phone-glass.ts`). While it moves, its two ends bend the icons and names under it; at rest it is clear, so no name is cut. Safari cannot bend the page behind an element, so the drop carries its own copy of the bar. It does not slide by itself when the device asks for less motion. Each shell chooses its pages with `phoneTabs`. The top bar shows the logo, or the back button on inner pages.
- One level of cards only. Inside a card, use rows with a line between them instead of more cards.
- Cards have a thin border, 16 px of padding and almost no shadow. Number cards stand two in a row.
- What people came to do comes first, for example the levels of a game. Its numbers come after.
- A Spark's **Home** fills the first screen: the streak and week, today's games, the start button and the next goal. The button is not last, because some phone browsers draw their address bar over the end of the page. The streak card grows into the calendar instead of opening a page (`ExpandingCalendar`): the header and bottom menu stay still, ✕ and the phone's back button close it back into the card, and it only fades when the device asks for less motion. It scrolls only when there is more, and the start button stays in reach. **My progress** shows one line of totals, the game, its graph and a closed "How to read this graph". Everything else is in the menu or under **Filters**. **Your plan** shows the games by family, and keeps the list of games in a closed section below.
- A doctor's **Sparks to review** (`DoctorReview`) has one card for each reason, most urgent first, and the worst case on top of each card. A Spark is only in the most urgent card that fits. A row shows one fact and opens the page where the doctor can act. A card shows five Sparks, then "Show all".
- A doctor's **Recent practice** (`DoctorRecentPractice`) starts with how many Sparks practised in the period. On a phone the Sparks are listed under Today, Yesterday and Earlier, and one opens at a time with its five latest sessions. A computer shows the table. Scores are not shown.
- A doctor's **Insights** (`DoctorInsights`) has four cards: the last 7 days, who changed most, games, and when they practise. Each opens with its answer in one line. With too little practice it shows the numbers without a conclusion. It does not repeat graphs from Overview, Analytics or Sparks to review.
- A doctor's **Analytics** (`DoctorCaseloadAnalytics`) is the way to each Spark's results. One card shows practice in the chosen period, with the period buttons inside it. The ring (`SparkRing`) has one slice for each Spark, coloured by when they last played. The buttons next to it name the colours, and choosing one shows only those Sparks in the list below, latest practice first.
- The doctor's **Games guide** (`GamesGuide`) lists every game with one line. Opening a game shows a picture, numbered rules, what it is practice for and its levels. The rules come from `HOW_TO_PLAY`, the same text the Spark reads, so change them only there.
- A doctor's **Transfers** (`DoctorTransfers`) puts the request that ends first on top. Each row says who asks, whether they come from another doctor, and the day to answer by (amber when it is close). Decline asks first; Accept offers the new Spark's plan.
- A doctor's **Overview** (`DoctorPhoneHome`) starts with one panel: a flame for each Spark, lit when they practised this week, and the waiting transfers. The panel is thick navy glass (`GlassPanel.module.css`): the flames light it up. The glow, the light on the rim and the light below follow each flame frame by frame: give them the same `pace` as the flame. Do not draw a second flame as a reflection, because it looks like one more Spark. When nobody practised, the glass has no warm light. Then the three most urgent Sparks to review, Invite a Spark and the 30-day graph. Everything else is in the menu.
- A doctor's **Prescriptions** list shows only how much of each plan is played: one piece of a bar for each game. A tap opens the plan. The full table is for tablets and computers.
- A Spark's **Prescribe** tab starts with the games in the plan. Adding games is a step of its own on phones, and a second column on computers.
- A Spark's **Overview** shows each fact once. Empty details are named in one line, not shown as rows with a dash.
- A Spark's **Analytics** for the doctor: game, level, period and report in one or two rows, then the result. Each average is written once, large, above its graph. Exact terms, setting changes and single sessions stay.
- A Spark's **Insights** answers in this order: what needs the doctor, are they practising, are they improving, do they follow the plan. Each card starts with the answer in large type.
- The **History** tab names the games that changed. Levels, time and the full plan from then open with a tap.
- **Hospital admin** pages use the same parts. `OverviewParts.tsx` has the glass panel (`SparksPanel`, `NumberPane`, `ActionPane`) and the “Needs attention” rows (`CareRow`), and `DayLog.tsx` groups a log by day. Letters beside a hospital list start after `LETTERS_FROM` names.
- **Super Admin** pages share one style (`SuperAdminUi.tsx`). A list shows a name, one quiet line and at most one badge, and only when something is not normal (`Row`). A tap opens the details and the buttons in a dialog (`Facts`). `ScreenHeading` hides its description on phones.
  - **Overview**: the navy panel with a flame for each Spark, hospitals and trials, then Sparks to take care of, hospitals to follow up (only when there are some) and the 30-day graph. The flames come from `SparkFlames`, as on the doctor's Overview.
  - **Insights** and **Platform activity**: each card opens with its answer (`AnswerCard`). Sparks to take care of is only on Overview. An employee without the Overview sees it on Insights.
  - **Spark calls**: search, one **Filters** button, and a chip for each filter in use. On a phone each Spark has a call button, and a tap opens the details and the form to save the call.
  - **Subscriptions** writes each number once, next to the ring. **Settings** puts what is not set up first. **Audit log** is grouped by day, and marks only what failed.
- Wide tables become rows: add `styles.phoneRows` to the table and `data-label` to each cell. Add `styles.phoneFilters` when the headings sort and filter. Tabs stay named, in one row that scrolls sideways.
- On a `SessionChart`, days close together share one dot and single sessions are hidden.

## 8. Accessibility

- Every control and every graph dot can be reached with the keyboard and shows a clear outline.
- Every colour has a word or number beside it.
- Icons without text have a label for screen readers.
- Check each page at phone width (390 px). Nothing may scroll sideways.

## 9. Checklist for a new page

- [ ] Uses the shared frame, cards and colour names
- [ ] Says "Spark", not "patient"
- [ ] Has a clear message when there is nothing to show
- [ ] Works at 390 px, about 1024 px and full width
- [ ] Works with the keyboard
- [ ] No errors in the browser console
