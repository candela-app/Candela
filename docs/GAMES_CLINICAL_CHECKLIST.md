# Games checklist: from practice to clinical grade

Audit date: 26 December 2026. Covers all 13 games.

**Current verdict:** good for home practice. The scores should not yet be used to judge a patient's progress.

## How to use this list

Each item has two boxes:

- **Fixed**: the developer ticks it when the change is made and tested.
- **Reviewed**: you tick it after doing the "How to check" step yourself.

An item is done only when both boxes are ticked. To tick a box, change `[ ]` to `[x]`.

How the audit was done: by reading the web app code and comparing the same bugs in the phone app code. Items A1 and A4 were also confirmed by running the scoring and board code. The games were not played on screen.

---

## Part A. Bugs that make results wrong (do first)

### A1. Bee Tracing: the score stays at 100%
- **Problem:** when the finger leaves the path, the game saves a point on the path instead of the real finger position. In a simulation that left the path by 400 px a third of the time, the score was still 100% with 0 mistakes.
- **Apps:** web and phone
- **Code:** `BeeTracingGame.tsx` (web line 369, phone line 508)
- **How to check:** play one round and move well off the path several times. The score must be clearly below 100% and mistakes above 0. Then trace carefully; the score should be high.
- [x] Fixed
- [ ] Reviewed

### A2. Bee Tracing: the tolerance setting does nothing at low values
- **Problem:** a hidden minimum (96 px on web, 72 px on phone) overrides smaller settings.
- **Apps:** web and phone
- **Code:** `BeeTracingGame.tsx`, `INVISIBLE_CORRIDOR_PX`
- **How to check:** trace the same slightly-off line with the narrowest and widest tolerance. The narrow one must score lower.
- [x] Fixed
- [ ] Reviewed

### A3. Bubble Chase: the answer can be predicted
- **Problem:** after the first round, the target is always the bubble that was not just popped. Tapping the two bubbles in turn scores 100%.
- **Apps:** web and phone
- **Code:** `MobileTargetGame.tsx` (web line 357, phone line 265)
- **How to check:** play a full session tapping the bubbles in turn without reading them. It must produce wrong answers.
- [x] Fixed
- [ ] Reviewed

### A4. Location Memory: Practice and Standard are the same on the default board
- **Problem:** Practice should show 5 numbers and Standard 9, but the default 2 x 2 board only fits 4.
- **Apps:** web and phone
- **Code:** `packages/shared/src/location-memory-logic.ts`, `DEFAULT_LOCATION_MEMORY_GRID_SIZE`
- **How to check:** open each level without changing settings and count the numbers: 5 in Practice, 9 in Standard.
- [x] Fixed
- [ ] Reviewed

### A5. Location Memory: running out of time does not lower the score
- **Problem:** numbers not found when time ends are left out of the score.
- **Apps:** web and phone
- **Code:** `LocationMemoryGame.tsx`, `finishSession`
- **How to check:** find one number, then let the time run out. The score must be below 100%.
- [x] Fixed
- [ ] Reviewed

### A6. Direction Sense: unanswered questions are not counted
- **Problem:** questions left when time runs out are left out of the score.
- **Apps:** web and phone
- **Code:** `DirectionSenseGame.tsx`, `finishSession`
- **How to check:** set a time limit, answer one question correctly, then wait. The results must show the unanswered questions.
- [x] Fixed
- [ ] Reviewed

### A7. Direction Sense, Straighten: it cannot be failed
- **Problem:** only correct answers are recorded, so the score is always 100%.
- **Apps:** web and phone
- **Code:** `DirectionSenseGame.tsx`, `completeStraighten` (web line 414, phone line 437)
- **Decision needed:** what should count as a poor result, for example the remaining tilt or the time taken?
- **How to check:** leave shapes tilted or take very long. The result must differ from a careful session.
- [ ] Fixed
- [ ] Reviewed

### A8. Pursuit: a made-up distance is saved when time runs out
- **Problem:** a timeout saves an error of 25% of the screen width, although nothing was measured.
- **Apps:** web and phone
- **Code:** `PursuitGame.tsx` (web line 321, phone line 280)
- **How to check:** turn on a time limit and let a round time out. It must show as "timed out" with no distance, and must not change the average distance.
- [x] Fixed
- [ ] Reviewed

### A9. Location Memory and Direction Sense: pause time is counted
- **Problem:** time spent on pause is added to the patient's response time.
- **Apps:** web and phone
- **Code:** `LocationMemoryGame.tsx` and `DirectionSenseGame.tsx`, `usePauseShiftedClock`
- **How to check:** pause for 30 seconds in the middle of a question, then answer. The average response time must not jump.
- [x] Fixed
- [ ] Reviewed

### A10. Gaze Hold: no ending, no score, nothing saved
- **Problem:** the game repeats forever and leaves no record.
- **Apps:** web and phone
- **Code:** `GazeHoldGame.tsx`
- **Decision needed:** how many holds make one session?
- **How to check:** play to the end, see a results screen, then find the session in the patient's history.
- [ ] Fixed
- [ ] Reviewed

### A11. All games that save: a failed save loses the result
- **Problem:** if the internet drops when a session ends, the save is not tried again.
- **Apps:** web and phone
- **Code:** `use-saved-session-number.ts` in both apps
- **How to check:** turn off the internet just before finishing, finish, then turn it back on. The session must appear in history once, not twice.
- [x] Fixed
- [ ] Reviewed

### A12. Mark old results as "earlier scoring"
- **Why:** corrected scores may be lower than old ones, and a doctor could read that as the patient getting worse.
- **How to check:** open a patient with old and new sessions. The change in scoring must be clearly marked.
- [x] Fixed
- [ ] Reviewed

### Also found and fixed while playing the games
- **Countdown:** in Location Memory, Direction Sense, Crowded Search and Hold the Code the time limit restarted every second, so it almost never ran out. *Check:* set a 30 second limit and wait; the game must end after about 30 seconds.
- **Bee Tracing saved twice:** one finished set could appear two times in the history. *Check:* finish one set; the history must show it once.
- **Location Memory board:** it ran off the screen on computers, and empty boxes were counted as explored numbers.
- **Not tested on a real phone yet:** the phone versions of all the fixes above.

---

## Part B. Safety

### B1. Seizure warning before the blink game (Peripheral View)
- **Needed:** a clear warning and an epilepsy question before the first blink. The game already limits blinking to 2 per second.
- **How to check:** open the game as a patient. Nothing should blink until the question is answered, and answering "yes" must stop the game from starting.
- [x] Fixed
- [ ] Reviewed

### B2. "Stop if you feel unwell" message in every game
- **How to check:** start any game and see the message about dizziness, headache or eye pain.
- [x] Fixed
- [ ] Reviewed

---

## Part C. Needed across the games

### C1. Real size on screen
- **Needed:** a simple screen setup and viewing distance, so sizes and speeds mean the same on phone, tablet and TV.
- **How to check:** measure the same target with a ruler on two devices at the same distance. The sizes should match.
- [ ] Fixed
- [ ] Reviewed

### C2. Record eye and glasses
- **Needed:** left eye, right eye or both, and glasses on or off, saved with every session. Only Draw a Pattern records the eye today.
- **How to check:** the doctor can see both in the session details.
- [ ] Fixed
- [ ] Reviewed

### C3. Fixed test mode
- **Needed:** locked settings for before and after comparison, kept separate from practice. Start with Rotatory, Peripheral View and Crowded Search.
- **How to check:** in test mode, settings cannot be changed, and results are labelled "Test".
- [ ] Fixed
- [ ] Reviewed

### C4. Automatic difficulty
- **Needed:** games get harder or easier with the patient. Only Peripheral View does this today.
- **How to check:** answer well and the game gets harder; answer badly and it gets easier.
- [ ] Fixed
- [ ] Reviewed

### C5. Reliability checks
- **Needed:** flag sessions that are too short, guessed or interrupted. Only Rotatory and Peripheral View do this properly today.
- **How to check:** tap randomly through a session. The doctor must see a "may not be reliable" note.
- [ ] Fixed
- [ ] Reviewed

### C6. Before and after report for the doctor
- **How to check:** open a patient with two test sessions and get one clear report comparing them.
- [ ] Fixed
- [ ] Reviewed

### C7. Automatic tests for game scoring
- **Needed:** only Rotatory, Pursuit movement and Peripheral View have tests for their game logic today.
- **How to check:** ask for the test run; every game should be listed and passing.
- [ ] Fixed
- [ ] Reviewed

---

## Part D. Needed in each game

| No. | Game | Needed | Fixed | Reviewed |
|---|---|---|---|---|
| D1 | Rotatory | Show that repeat scores agree | ☐ | ☐ |
| D2 | Peripheral View | Check that eyes stay on the centre | ☐ | ☐ |
| D3 | Peripheral View | Move the phone app to the new blink version (it still uses letters) | ☐ | ☐ |
| D4 | Pursuit | Describe it honestly as tap speed on a moving bubble, or add eye tracking | ☐ | ☐ |
| D5 | Bee Tracing | Report the true distance from the path | ☐ | ☐ |
| D6 | Gaze Hold | Check camera accuracy before play | ☐ | ☐ |
| D7 | Bubble Chase | Add more than 2 bubbles | ☐ | ☐ |
| D8 | Sorting | Same number of items at a time on every device in test mode | ☐ | ☐ |
| D9 | Draw a Pattern | Vary the patterns so the list cannot be memorised | ☐ | ☐ |
| D10 | Crowded Search | Make numbers the same size as letters (now 32% bigger) | ☐ | ☐ |
| D11 | Crowded Search | More than 3 numbers by default, and left/right results | ☐ | ☐ |
| D12 | Hold the Code | More than 1 round, with codes that get longer | ☐ | ☐ |
| D13 | Location Memory | More rounds, with increasing difficulty | ☐ | ☐ |
| D14 | Direction Sense | Allow for guessing (1 in 3 by default) | ☐ | ☐ |
| D15 | Familiar Faces | Label as recognition practice, not a vision score | ☐ | ☐ |

In this table, change ☐ to ☑ when done.

---

## Part E. Cannot be solved with code

- [ ] E1. A vision specialist reviews each game, its levels and the safety messages
- [ ] E2. Repeat testing shows that scores stay steady when nothing has changed
- [ ] E3. Normal score ranges are collected from people without vision problems
- [ ] E4. A pilot is run with real patients
- [ ] E5. A regulatory consultant advises whether Kandela counts as a medical device

---

## Suggested order

1. Part A and Part B
2. C1 and C2
3. C3, starting with Rotatory, Peripheral View and Crowded Search
4. C6, the doctor report
5. E1, then the pilot (E4)

The remaining items can be done alongside these steps.

**Postponed by decision (26 December 2026):** separate test environment and test database.
