# Learning Identity: architecture and evidence audit

Phase A of Learning Identity. Documentation only: nothing in the application changes with this report.

- **Audited revision.** Branch `learning-identity`, created from commit `9cbafc7` (patch 0047, tree `9f9cfb90f718cdbf5e352b0407b8f75c384602b4`). GitHub holds `6f6b7ee` on `teaching-reliability`; the 47 commits after it are local.
- **Later changes accounted for.** One commit exists after the 0041–0047 checkpoint: `a4b700e` on `teaching-reliability` (patch 0048), an optional experiment of the Tree of Knowledge's development gallery. It touches no learning data, and this branch does not depend on it.
- **How it was audited.** From code, migrations and the synthetic fixtures in this repository. No student record was read, exported or copied, in production or in staging, and no model was called.
- **Date.** 3 December 2026.

Learning Identity is meant to be a behavioural profile that changes with how a student actually uses Lyceo. It is not a questionnaire, a measure of intelligence, a validated psychological classification or a learning-style diagnosis, and it must never change a student's mastery state.

## 1. Summary

1. **Lyceo already keeps a careful record of answers, and almost nothing about anything else.** `session_events` holds one row per answer with raw facts (help used, novelty, difficulty, facet, verdict, the mistake's tag). Everything else a behavioural profile would read is thin: questions asked beside a lesson are stored as text, reading is stored as a position, and choices are stored as their current value with no history.
2. **Five of the fifteen dimensions have deterministic evidence today** (S08, S10, S12, S13, S15), all of them from answers and sessions. **Six depend on reading the student's own words** (S01, S02, S03, S05, S07, S09), which only Ask Lyceo's stored messages carry. **Four have little or nothing** (S04, S06, S11, S14) because the behaviour they describe is not a choice the student can make in Lyceo yet, or shows only in deadlines that are optional to enter.
3. **Opportunities are the weakest point.** For answers the denominator is known. For questions, exploration, synthesis and planning there is no record of the occasions on which the student could have shown the behaviour and did not, so absence cannot be told from lack of occasion.
4. **Who started something is mostly not recorded.** A Quick Check at the end of a unit and one started from My Academy are stored the same way; a skipped Quick Check leaves no trace, by design.
5. **The rich evidence exists only where the learning environment runs.** Migrations 0002 to 0010 are marked staging-only; production has the legacy tables. A real Learning Identity therefore depends on the same schema review the learning environment is waiting for.
6. **Nothing here needs a paid call to be audited or demonstrated.** A frontend demonstration on synthetic data is possible now. Scoring, eligibility and evolution are blocked on the complete Learning Identity Policy, whose parameters are not in this repository.

## 2. What exists today

### 2.1 Systems

| System | Where | What it keeps | Runs when |
| --- | --- | --- | --- |
| Evidence log | `public.session_events` (legacy table, extended in `supabase/migrations/0002_learning_loop.sql`); written only by `private.record_attempt` (`0006_hints_and_clarifications.sql`), called from `recordAttempt` in `app/lib/server/records.ts` | One row per answer, raw facts only | Learning environment on |
| Study sessions | `public.study_sessions`; `startSession`, `addItems`, `touchSession`, `finishSession` in `app/lib/server/records.ts`; routes under `app/api/sessions/` | Mode, skills, questions as shown, active seconds, start, last activity and end | Learning environment on |
| Mastery policy v1 | `app/lib/mastery.ts` (`POLICY_VERSION`, `skillState`, `isProof`) | Nothing: states are recomputed from the evidence every time | Always (pure) |
| Student Memory | `app/lib/adaptive/student-memory.ts` (`STUDENT_MEMORY_VERSION = 'student-memory-v1'`, `skillMemory`, `studentMemory`) | Nothing: recomputed from the evidence; no model writes it | `LYCEO_ADAPTIVE` |
| Course Memory | `app/lib/adaptive/course-memory.ts` (`courseMemory`, `readState`) | Nothing: what was taught and what was read, never what is known | `LYCEO_ADAPTIVE` |
| Briefs to the models | `app/lib/adaptive/brief.ts` (`plannerBrief`, `sectionBrief`), `app/lib/server/adaptive.ts` (`loadMemories`, `askedBefore`) | Nothing: bounded texts built per call | `LYCEO_ADAPTIVE` |
| Lessons and reading | `public.material_lessons`, `public.lesson_sections` (`0007_learning_environment.sql`, `0009`, `0010`); `app/api/lectures/[id]/progress/route.ts` | Outline, plan, current section, completed sections, one reading position, last opened, chosen depth | Learning environment on |
| Ask Lyceo | `public.lesson_messages`; `app/api/lectures/[id]/ask/route.ts`, `app/lib/server/lessons.ts`, `app/lib/server/ask-context.ts` | Both sides of the conversation as text, with the section and the quoted passage | Learning environment on |
| Quick Checks | Unit checks: `app/lib/lesson-loop.ts`, `app/lib/unit-check.ts`, `app/lib/server/unit-check.ts`. From My Academy: `app/api/sessions/route.ts` | Sessions and answers, as above | `LYCEO_LOOP` for unit checks |
| Practice | `app/api/sessions/[id]/teach/route.ts` (an explanation, then a new problem; at most two rounds per skill), mode `guided_review` | Explanations and problems in `study_sessions.items`; answers with `teaching_round` and `follows_event_id` | Learning environment on |
| Skill map | `public.skills`, `public.skill_sources`; `proposeSkillMap` in `app/lib/server/learning.ts` | Skills, facets, where each came from | Learning environment on |
| Planning | `public.deadlines` (`0001_my_academy.sql`), `private.calendar_connections` (`0008`), `app/lib/study.ts`, `app/lib/next-step.ts` | Deadlines the student entered and whether they are done; the calendar connection | Learning environment on |
| Declared profile | `public.users.career`, `users.learning_style`, `users.technical_depth` (`0010`); `app/profile/page.tsx`, `app/lib/learning-styles.ts` | What the student said about themselves | Always |
| Legacy learner model | `app/lib/server/learner.ts` (`computeLearner`, `paceFrom`) | Nothing: computed from legacy check-in rows | Legacy lessons |
| Usage log | `private.ai_usage` (`0003_trusted_server.sql`), `app/lib/server/usage.ts`, `app/lib/server/budget.ts` | One row per paid call: task, model, tokens, cost | Where the server connection is configured |

There is no analytics or activity-tracking library in the project (`package.json`), and no route that records page views, clicks or time on a page.

### 2.2 Persisted and queryable

| Signal | Table and columns | Notes |
| --- | --- | --- |
| An answer and its verdict | `session_events`: `verdict` (`correct`, `partial`, `incorrect`, `unclear`), `rubric_met`, `rubric_total`, `created_at` | Unclear answers count neither way (`app/lib/mastery.ts`) |
| Help taken before answering | `hints_used` (counted by the server, `private.reveal_hint`), `explained_before`, `teaching_round`, `attempt_mode` (`independent` or `assisted`, derived by the database) | The strongest behavioural facts in the system |
| Whether a question was new | `novel` | A clarification of an unclear answer is not novel |
| What kind of question | `difficulty` (1 to 3), `facet` (`conceptual`, `procedural`, `application`), `source` (`lesson_checkin`, `quick_check`, `practice`, `reassessment`), `item` (the question as asked) | Chosen by Lyceo, not by the student |
| The mistake | `error_tag` (2 to 6 words from the grader, `app/lib/server/grading.ts`) | Free text; Student Memory normalises it (`cleanTag`, `sameMistake`) |
| What an answer followed | `follows_event_id`, `study_session_id`, `item_id`, `skill_id`, `material_id` | Links a retry to the miss it follows |
| How long | `time_to_answer_seconds` per answer; `study_sessions.active_seconds`, `started_at`, `last_active_at`, `ended_at` | Seconds are reported by the browser and capped by the server |
| How a session ended | `study_sessions.status` (`active`, `completed`, `stopped`), `summary` | |
| Questions asked beside a lesson | `lesson_messages`: `role`, `content`, `context` (`sectionId`, `quote`), `created_at` | The student can delete the conversation (`DELETE /api/lectures/[id]/messages`) |
| Reading | `material_lessons.current_section`, `completed_sections`, `position`, `opened_at`, `updated_at`; `lesson_sections.created_at` | One position and one "last opened": no history of visits |
| Chosen depth | `material_lessons.depth`, `lesson_sections.depth`, `users.technical_depth` | Current value only |
| Planning | `deadlines`: `kind`, `due_on`, `topics`, `completed_at`, `created_at` | Entered by the student |
| Declared preferences | `users.career`, `users.learning_style` | Self-description, not behaviour |

### 2.3 Held only for a moment

- **Briefs given to the models** (`plannerBrief`, `sectionBrief`, `buildAskContext`): built per call and not stored. The plan keeps only counts of what it was made from (`LessonPlan.basis` in `app/lib/server/prompts-v2.ts`).
- **The grader's reasoning.** Only the verdict, the rubric counts, the tag and the confidence are kept. `grade_confidence` is stored and never read by a decision.
- **Interface state.** The sidebar, Ask Lyceo's width and similar choices live in the browser (`app/components/shell/store.ts`). Work done on an interactive figure, text selected and not asked about, search queries and scrolling are never sent.
- **Ask Lyceo's answer while it streams** (`streamText` in `app/lib/server/lessons.ts`): plain text, stored afterwards as a message. It has no structured part.

### 2.4 Not collected

- Visits: when a lesson was opened each time, for how long, and which sections were re-read. `opened_at` is overwritten.
- Time spent reading. Only study sessions count active seconds.
- A skipped Quick Check. `app/lib/lesson-loop.ts` says so: skipping leaves no trace.
- Where a session was started from (the end of a unit, My Academy, the Study Plan). `study_sessions` has no column for it; `unitChecks` in `app/lib/server/lesson-loop.ts` infers a unit's check from skills and times. The designed migration 0011 would record the unit and has not been applied.
- The history of a choice (depth, learning style): only its current value.
- What kind of question a message is (clarification, example, connection, challenge). Only the fixed request "Explain this more intuitively." can be recognised without reading (`INTUITIVE_ASK` in `app/lib/server/prompts-v2.ts`).
- Anything the student writes that is not an answer or a question: there are no notes, summaries or self-explanations in Lyceo.
- Feedback from the student about a lesson or an answer. The word appears in the code only for what Lyceo says to the student.
- Use of the Study Plan: which suggested step was taken, postponed or ignored.

### 2.5 Cannot be confirmed from this repository

- Which migrations production has. The files say 0002 to 0010 are staging-only and `scripts/db/migrate.mjs` refuses production; the database itself was not inspected.
- How much evidence any student has, and how complete legacy rows are (`time_to_answer_seconds`, for instance).
- How often answers are graded by a rule and how often by a model, which decides how many answers carry an `error_tag` written by a model.
- The real token counts of Ask Lyceo's calls. They are in `private.ai_usage`, which was not read.

## 3. Evidence availability matrix

Extraction: **D** deterministic from stored facts, **S** semantic (someone has to read the student's words), **M** mixed. Readiness: **now** when stored facts suffice, **partial** when part of it does, **none** when the behaviour is not recorded.

| ID | Dimension | Strongest evidence available | Extraction | Initiative known | Opportunities known | Readiness |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Structural Thinking | Wording of questions and of open answers | S | No | No | partial |
| S02 | Conceptual Connection | Questions that name another section or lecture | S | No | No | partial |
| S03 | Foundation Seeking | "Explain this more intuitively" on a quoted passage; questions about definitions | M | Yes for the fixed request | No | partial |
| S04 | Practical Application | Results on `application` questions (an outcome, not a preference); requests for examples | S | No | Only for answers | none as a preference |
| S05 | Intellectual Exploration | Questions that go beyond the section's pages | S | No | No | partial |
| S06 | Future-Oriented Thinking | Deadlines entered ahead of time | D | Yes | No | none beyond deadlines |
| S07 | Analytical Depth | Depth chosen; follow-up questions on the same passage | M | Yes for depth | No | partial |
| S08 | Review Behavior | `guided_review` sessions, `reassessment` answers, answers after the policy's review dates | D | No | Yes, from review dates | now |
| S09 | Synthesis | None beyond wording of questions | S | No | No | none |
| S10 | Learning Intensity | Days with answers, sessions or messages; active seconds of sessions | D | n/a | Yes, calendar days | now, without reading time |
| S11 | Challenge Seeking | None chosen by the student: difficulty is assigned | D | No | No | none |
| S12 | Completion Orientation | Sections completed of the outline; sessions `completed` or `stopped` | D | n/a | Yes | now |
| S13 | Error Correction | What follows a wrong answer: `follows_event_id`, `teaching_round`, later answers on the skill, recurring `error_tag` | D | Partly | Yes, each wrong answer | now |
| S14 | Goal Orientation | Deadlines and their completion | D | Yes | No | partial |
| S15 | Independent Attempt | `attempt_mode`, `hints_used`, `explained_before`, `novel` | D | Yes | Yes, each question | now |

### Notes by dimension

**S01 Structural Thinking.** Nothing structural is stored as a fact. The only material is `lesson_messages.content` and the `answer` text of open questions. Origin: `app/api/lectures/[id]/ask/route.ts`, `private.record_attempt`. Reliability is low until a reader labels messages, and students who never use Ask Lyceo have no evidence at all, which is not evidence against.

**S02 Conceptual Connection.** A message's `context.sectionId` says where the student was; a connection shows only in the words. The lesson plan knows which concepts depend on which (`LessonPlan.concepts`, `taughtEarlierInLesson` in `app/lib/server/adaptive.ts`), which a future extractor could use to check a claimed connection. Semantic.

**S03 Foundation Seeking.** One part is deterministic: a student message whose `content` equals `INTUITIVE_ASK` with a `context.quote` is a request made by the student about a passage they chose (`askedBefore`). Questions about definitions or prerequisites need reading. Missing: how many passages the student read without asking.

**S04 Practical Application.** `facet = 'application'` is a property of the question Lyceo chose, and the verdict is an outcome. Neither says the student prefers to apply. A request for an example is in the words of a message only. Treating application accuracy as this dimension would confuse proficiency with preference.

**S05 Intellectual Exploration.** `buildAskContext` already separates the section's own pages from a page the question names, so "outside the section" is checkable per message, at the cost of reading it. Lyceo offers no optional material to explore yet, so there is little to choose between.

**S06 Future-Oriented Thinking.** `deadlines.created_at` against `due_on` gives how far ahead a deadline was entered. That is one narrow fact about planning, and entering deadlines is optional. Nothing records why a student studies or what they aim at.

**S07 Analytical Depth.** `material_lessons.depth` and `users.technical_depth` are the student's choice (`app/api/lectures/[id]/depth/route.ts`), but only the current value is kept, so a change of mind is invisible. Chains of questions on the same `sectionId` or `quote` are countable; whether they go deeper needs reading.

**S08 Review Behavior.** Deterministic. Mastery policy v1 sets review dates (7, 14, then 28 days), so each one is an opportunity with a date. `study_sessions.mode = 'guided_review'` and `source = 'reassessment'` mark the response. Missing: re-reading, because visits are not recorded, and whether the review was suggested or sought.

**S09 Synthesis.** Not collected. Lyceo has no place where the student writes a summary or explains something in their own words outside an answer.

**S10 Learning Intensity.** Deterministic from timestamps: local days with at least one answer, session or message (`localDay` in `app/lib/mastery.ts` uses the time zone the browser sends, `clientClock` in `app/lib/server/sessions.ts`). `study_sessions.active_seconds` covers Quick Checks and practice only. Reading time does not exist, so "study time" cannot be reported honestly today without new instrumentation.

**S11 Challenge Seeking.** Difficulty is assigned by Lyceo's plan of questions (`PlannedQuestion` in `app/lib/study.ts`). The student cannot ask for a harder question, so there is nothing to observe. Continuing after an explanation is offered by Lyceo, not sought.

**S12 Completion Orientation.** `completed_sections` against the outline's length, and `study_sessions.status`. Reliable for what it covers. A lesson planned with `LYCEO_LOOP` is only written as far as the student goes, so "unfinished" must be read against what was offered.

**S13 Error Correction.** The best-supported behavioural dimension after S15. Each `incorrect` or `partial` answer is an opportunity; what follows is stored: the practice answers that follow it (`follows_event_id`, `teaching_round` 1 and 2), later independent answers on the same skill, and whether the same `error_tag` returns (`ErrorPattern`, `sameMistake` in `app/lib/adaptive/student-memory.ts`). The explanation is offered by Lyceo; asking for it is a call to `teach`, which leaves the explanation in `study_sessions.items`.

**S14 Goal Orientation.** Deadlines entered and completed. Nothing links a study session to a deadline, and the Study Plan's suggestions are computed on the page and not stored (`app/lib/study.ts`), so following a plan cannot be observed.

**S15 Independent Attempt.** Stored as a fact and derived by the database, not by the caller: `attempt_mode` is `independent` only with no hint, nothing explained earlier in the session and a question never seen. Every question is an opportunity. Limit: it describes answers. Whether a student tries a passage before asking Ask Lyceo is not observable.

### What the matrix says about the distinctions the policy needs

| Distinction | Supported today |
| --- | --- |
| Student-initiated or tutor-requested | Only where the action can come from one side: a hint (student), a depth change (student), a question in Ask Lyceo (student), a deadline (student). Not for sessions. |
| Mandatory or voluntary | In the learning environment nothing is mandatory, and a Quick Check can be skipped without a record. Voluntary acts are visible only when taken. |
| Observed outcome or inferred preference | Kept apart for answers (`verdict` against `attempt_mode`). Preferences are not recorded as such anywhere except the declared profile. |
| Occurrence or opportunity | Known for questions answered, review dates, wrong answers and sections. Unknown for everything read from Ask Lyceo. |
| Repeated or unique | A second answer to the same question is refused by the database (error 23505), and `novel` marks a first sight. Messages have no such guard. |
| Course and task context | Present on answers (`skill_id`, `material_id`, session), on messages (`material_id`, `sectionId`) and on lessons. |
| Time | Every table has timestamps; the student's local day needs the browser's time zone, which is sent per request and not stored on the row. |

## 4. Proposed architecture

Three parts, kept separable so that each can be tested and versioned alone. Nothing below is implemented.

### 4.1 Learning Signal Extractor

Turns stored facts into dated signals, each tied to the row it came from. Two families:

- **Deterministic rules** over `session_events`, `study_sessions`, `material_lessons`, `lesson_messages` (metadata only) and `deadlines`. They cost nothing and can be recomputed at any time, in the manner of `skillMemory`: pure functions over rows already loaded by `loadLearning` (`app/lib/server/learning-data.ts`).
- **Semantic labels** over the student's words. Three ways to obtain them without a paid call per interaction:
  1. **Ride a call that already returns structure.** The grader returns an object (`judgmentSchema` in `app/lib/server/grading.ts`). A few optional fields about the answer would travel in the same response. Only model-graded answers pass through it.
  2. **Give Ask Lyceo a structured part.** Today it is plain text (`streamText`). A short structured field alongside the answer would label the student's question in the call that answers it. This changes a production prompt and its output, so it needs its own approval and measurement.
  3. **Label stored messages in batches**, off the request path: many messages per call, with the instructions cached. Cheapest per message and it changes no teaching prompt; labels arrive later.

Reusable as they are: `loadLearning` and its row types, `localDay`, `cleanTag` and `sameMistake`, `askedBefore`, `courseMemory`, `route` and `recordUsage` for any model call, and the pattern of versioned pure policies (`POLICY_VERSION`, `STUDENT_MEMORY_VERSION`).

### 4.2 Deterministic Scoring Engine

A pure function from signals to dimension scores and from scores to a family and an archetype, versioned like the mastery policy. Its weights, quality multipliers, decay, minimum evidence, eligibility and evolution rules belong to the Learning Identity Policy, which has not been supplied. No parameter is proposed here.

Two properties can be fixed now because the audit forces them:

- **Rates need opportunities.** A dimension without recorded opportunities can only be reported as "observed N times", never as a share.
- **Unknown is a value.** A dimension with no opportunity recorded is unknown, and the engine must be able to say so instead of scoring it low.

### 4.3 Identity Management System

Holds what the student is shown: the state (forming, ready, revealed), the assigned family and archetype with the policy version that produced them, the snapshots over time, and the list of signals behind each statement. It never writes to mastery, and mastery never reads it.

### 4.4 Event schema (proposal, not implemented)

One row per signal. Names follow the existing tables.

| Field | Purpose |
| --- | --- |
| `id`, `user_id` | Owner. Row-level security as on `session_events`: the student reads their own rows, only a `private` function writes |
| `occurred_at`, `local_day` | When the behaviour happened (the source row's time), and the student's local day |
| `academy_course_id`, `material_id`, `section_id`, `study_session_id` | Course and task context, reusing existing identifiers |
| `source_kind`, `source_id` | Provenance: the table and the row the signal was read from |
| `dimension` | S01 to S15 |
| `kind` | `opportunity` or `occurrence` |
| `initiative` | `student`, `tutor` or `unknown` |
| `basis` | `observed` for a stored fact, `inferred` for a label read from words |
| `extractor`, `extractor_version` | What produced it, so that signals can be recomputed and compared |
| `dedupe_key` | Unique per student: source, dimension and extractor. Makes extraction idempotent and stops a retried request from counting twice |
| `excerpt` | A pointer to the supporting text (row and character range), never a copy of it |
| `revoked_at` | Set when the source row is deleted or the student removes the evidence |

Snapshots would be a second table: `policy_version`, the extractor versions, when it was computed, the scores, the result and the signals it rests on. Deterministic signals need not be stored at all if they are recomputed on read, as Student Memory is; only semantic labels cost money to obtain and are worth keeping.

### 4.5 Data boundary and privacy

- **Isolation.** Every row carries `user_id` with `on delete cascade`, as every existing table does. Account deletion (`public.delete_my_account`, `0004_account_deletion.sql`) must cover the new tables.
- **Deletion.** When the student clears a conversation, labels read from it must go with it. A source row deleted is a signal revoked.
- **Review.** The interface can only say "Lyceo observed this" where it can show the supporting row. A statement without a row behind it is not shown.
- **No copies of text.** Signals point at messages and answers; they do not duplicate them.
- **Sharing.** An identity card to share carries the family, the archetype and a quote. It never carries evidence, dates, courses or scores.
- **Separation from the declared profile.** `users.learning_style` is what the student said; Learning Identity is what was observed. Neither should overwrite the other.

## 5. Missing instrumentation

In the order in which it would unlock dimensions:

1. Where a study session was started from, and for which unit (the designed migration 0011 covers the unit).
2. Offered and declined: a Quick Check that was offered and skipped, an explanation offered and not taken. Today both are invisible.
3. Visits to a lesson and active reading time, measured as active time and not as time with a tab open.
4. The history of choices (depth, learning style), with dates.
5. A label for each question in Ask Lyceo, by one of the routes in 4.1.
6. The Study Plan's suggestions and what the student did with them.
7. A place for the student to write: a summary or an explanation in their own words. Without it S09 has no source.

Each of these is a schema or prompt change and needs its own design and approval. None is made here.

## 6. Risks

| Risk | Where it comes from in this codebase | What limits it |
| --- | --- | --- |
| Classification with too little evidence | A new student has no rows; six dimensions depend on optional use of Ask Lyceo | A forming state with no result, and a minimum set by the policy |
| Bias toward students who write more | Every semantic dimension reads `lesson_messages` | Score rates over opportunities, cap what one conversation can contribute, never read message count as quality |
| One course mistaken for the student | Evidence is per course; a student may have one | Keep `academy_course_id` on every signal and require spread before a general statement |
| Assigned work read as a preference | `difficulty` and `facet` are chosen by Lyceo | Use only acts the student could have declined; S04 and S11 stay unknown until such acts exist |
| The tutor shaping what it later scores | `LYCEO_ADAPTIVE` plans lessons from the student's answers; a brief could one day read the identity | Identity must not feed teaching until that loop has been examined; record `initiative` |
| Proficiency read as preference | `verdict` is an outcome | Keep outcomes out of preference dimensions, as `attempt_mode` is kept apart from `verdict` |
| Profiles as private data | A behavioural profile is more personal than a grade | Owner-only rows, deletion that reaches derived data, sharing limited to the card |
| The same act counted twice | Retries, clarifications, practice after a miss | `dedupe_key`, `novel`, `follows_event_id`; treat a miss and its practice as one episode |
| Cost and latency of reading words | See below | Batches off the request path |

## 7. Cost of semantic extraction

No call was made and no price was looked up. The repository's own table is `app/lib/server/usage.ts` (`PRICE_VERSION = '2026-11-27'`); it was not re-verified for this report.

Deterministic extraction costs nothing per student.

For labels, with prices in USD per million tokens:

- **Riding an existing call:** `cost per interaction = (Δin × p_in + Δout × p_out) / 1,000,000`, where `Δin` is the added instruction and `Δout` the added fields. Latency grows with `Δout` only.
- **Batches over stored messages:** `cost per batch = (I × p_cached + M × p_in + n × o × p_out) / 1,000,000`, with `I` the fixed instructions, `M` the tokens of the `n` messages in the batch and `o` the output tokens per label. No latency is added to anything the student waits for.

Inputs that are not in the repository and must be measured before any estimate is stated as a figure:

- Messages per student per week, and their length.
- The share of answers graded by a model.
- `Δin`, `Δout`, `I` and `o` for an extraction prompt that does not exist yet.
- Which model would do it, and its current price. `route` in `app/lib/server/model-routing.ts` assigns Ask Lyceo to `gpt-6-luna` under the `v2` profile; an extraction task has no route.

## 8. Implementation sequence

1. **Frontend on synthetic data** (authorised now): the section, its catalogue of four families and twelve archetypes, and its states, behind a data boundary that a real source can later fill.
2. **The policy**, complete and approved, with its version.
3. **Deterministic extractor** for S08, S10, S12, S13 and S15 as pure functions with tests, on simulated students first (the cohort used for the Adaptive Teaching Engine is the model).
4. **Instrumentation** from section 5, each item with its design and, where it needs one, its migration.
5. **Semantic labels**, starting with batches, measured for cost and agreement before anything is shown to a student.
6. **Scoring engine and identity management**, with the forming state as the default and every statement traceable to rows.
7. **Evaluation** for the risks in section 6 before a real student sees a result.

## 9. What can be shown with synthetic data

Everything the student would see: the four tabs, the profile of an archetype, the families and their archetypes, the reveal, sharing a card and the evolution timeline. All of it on fixtures that are labelled as illustrative, kept apart from real student rows, and unable to write anything.

What it cannot show: that Lyceo classified anyone. A demonstration assigns its example identity by construction.

## 10. Blocked on the complete policy

- Weights, quality multipliers and temporal decay for the fifteen dimensions.
- Minimum evidence and the rule that makes a reveal eligible.
- How scores map to a family and an archetype, and how ties are broken.
- Evolution: when an identity changes, and what the student is told.
- Whether some dimensions may be scored from outcomes at all (S04 in particular).
- The definitions of the figures shown beside the identity where they are not already Lyceo's: study time needs instrumentation first.

No policy file exists in this repository at the audited revision.
