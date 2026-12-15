# Pedagogical engine: implemented behavior and limits

This document describes the pedagogical-engine changes in this update and the existing modules they connect. It
is an implementation contract, not a deployment record or evidence that Lyceo improves learning outcomes. The
research informed the design; passing software checks does not validate every pedagogical hypothesis.

## 1. Where authority lives

The model proposes teaching content and observations about an answer. Server code validates those proposals and
computes assessments. Authorized database functions preserve the student's observations and their conditions.
Course knowledge state is then recomputed from that record by a versioned policy.

| Responsibility | Authority | What the model may contribute |
| --- | --- | --- |
| Ownership, course boundaries, saved answers, hints shown, request concurrency | RLS and restricted database functions | No authority to change these facts |
| Course scope and teaching objectives | Selected course materials, accepted skill map and confirmed exam scope | Proposed concepts, source passages and teaching sequence |
| Explanation and examples | Checked lesson pipeline | Clearer examples, background, analogies, worked steps and alternative approaches |
| Answer assessment | Shared grader and its validation code | Whether each named rubric point is demonstrated, with supporting text |
| Mastery and review dates | `mastery.ts`, recomputed from eligible evidence | No direct mastery percentage, confirmation or review-date write |
| Teaching adaptation | Student Memory and bounded teaching briefs | A teaching response to the evidence and the student's changeable preferences |
| Exam coverage criteria | `exam-practice.ts`, over the exam's own history | Questions at the inferred exam level; no calibrated probability of passing |

The database enforces who can publish evidence and records its provenance. It does not independently establish
that a generated rubric, explanation or model judgment is academically correct. Two model judgments agreeing is
an operational consistency check, not an accuracy certificate.

### Main modules

| Part | Implementation |
| --- | --- |
| Lecture planning, teaching contracts and Ask Lyceo | [prompts-v2.ts](../../app/lib/server/prompts-v2.ts), [prompts.ts](../../app/lib/server/prompts.ts), [lessons.ts](../../app/lib/server/lessons.ts) |
| Question and corrective-explanation generation | [learning.ts](../../app/lib/server/learning.ts) |
| A checkpoint's actual taught scope | [unit-check.ts](../../app/lib/server/unit-check.ts), [lesson-loop.ts](../../app/lib/server/lesson-loop.ts), [session creation](../../app/api/sessions/route.ts) |
| Shared answer grading | [grading.ts](../../app/lib/server/grading.ts), [deterministic equivalence checks](../../app/lib/grading/equivalence.ts) |
| Complete, course-scoped evidence reads | [learning-data.ts](../../app/lib/server/learning-data.ts) |
| Mastery, assessment provenance and review policy | [mastery.ts](../../app/lib/mastery.ts) |
| Evidence-derived teaching support and preferences | [student-memory.ts](../../app/lib/adaptive/student-memory.ts), [brief.ts](../../app/lib/adaptive/brief.ts), [adaptive.ts](../../app/lib/server/adaptive.ts) |
| Next steps, Academy and course state | [next-step.ts](../../app/lib/next-step.ts), [academy.ts](../../app/lib/server/academy.ts), [Knowledge Tree](../knowledge-tree/README.md) |
| Exam selection, rounds and coverage criteria | [exam-practice.ts](../../app/lib/exam-practice.ts), [server exam practice](../../app/lib/server/exam-practice.ts), [exam-mock.ts](../../app/lib/server/exam-mock.ts) |
| Durable exam state and summary reads | [exam-store.ts](../../app/lib/server/exam-store.ts) |
| Lesson and figure checks | [lesson-checks.ts](../../app/lib/lesson-checks.ts), [section-writer.ts](../../app/lib/server/section-writer.ts), [figure claims](../../app/lib/figures/claims.ts) |

## 2. Teaching contract

The lecture determines what must be taught: concepts, assumptions, terminology, notation, methods and required
results. Lyceo may choose a clearer route through that material, including an original simple example before the
lecture's example. Original examples must be identified as Lyceo examples; they must not be attributed to a page
of the lecture or to the professor.

The teaching prompts now make these distinctions explicit:

- Teach unfamiliar material directly when the student asks to learn it. Do not require them to guess an idea they
  have not been taught before receiving an explanation.
- Move from motivation and a concrete example to the course's formal result. Simpler presentation does not remove
  assumptions, derivations or academic content the course requires.
- During practice, move from worked steps to a partially completed step and then a new independent attempt when
  the student's answers warrant it. This is a prompt-level teaching instruction, not a measured optimal fading rule.
- Offer checkpoints around the taught sections without making an unanswered checkpoint evidence of inability.
  Reading, completing a section, skipping a checkpoint or saying "I understand" does not demonstrate a skill.
- Treat presentation and technical-depth choices as preferences. A preference for analogies, diagrams or a more
  technical explanation does not establish prior knowledge or assign a fixed learning style.

A unit checkpoint is resolved from the saved lesson on the server. Its questions receive the unit's title, goal,
content, skill IDs and source pages. Source excerpts are restricted to that unit's material and pages, so sharing a
canonical skill with another lecture does not make later material fair game for this checkpoint.

New study questions prefer open responses that retrieve, explain or apply an idea. The general study engine still
supports numeric and choice formats when they fit the stated objective; a selected option is not accepted as a
demonstration of a derivation. Exam Readiness uses written responses and submitted work. Existing question formats
and stored lessons remain readable.

## 3. Evidence and assessment

An observation records what happened. Whether it is sufficient to change a knowledge state is a separate decision.

| Condition | Recorded behavior | Effect on knowledge evidence |
| --- | --- | --- |
| Correct response to a new question without help | Answer, assessment provenance and independent conditions | Can become proof if its assessment meets the current eligibility policy |
| Hint, guidance, worked solution or declared outside help | Assistance remains attached to the attempt | Useful practice; not fresh independent proof |
| Retry after feedback or solution exposure | Retry and assisted conditions | Cannot restore an unseen first attempt |
| Familiar or repeated question without help | Repetition is distinct from received assistance | Does not establish fresh proof or transfer; does not by itself imply dependence on hints |
| Clarification after an inconclusive answer, with no help revealed | Same assessment context and clarification facts | May remain independent; the unclear observation itself supplies no proof |
| Unreadable answer, invalid rubric, inconsistent grading or `needsReview` | Pending assessment, with no solution automatically disclosed | Does not become a knowledge success or failure |
| Explicit solution view | Learning activity with the solution the student requested | Does not erase earlier demonstrations or count as an incorrect answer |
| Mock question omitted | Omission remains visible and can score zero on the mock | Does not become a knowledge failure in the shared course record |
| Skipped checkpoint or no response | No assessment evidence | Skill remains unverified; no negative evidence is manufactured |

Assistance Lyceo itself shows in a study session is recorded by the server. Help received in another screen, from
another person or outside the application depends on available activity facts and the student's declaration.
There is no monitoring that certifies the absence of outside help.

### Rubric grading

`grade-v2.1` uses deterministic number, expression or choice checks only when a semantic rubric is not required.
A matching final number cannot establish a reasoning criterion. For semantic answers, the model returns a
judgment for each named rubric point; code then:

1. Validates that the rubric has meaningful, distinct criterion identities and at least one required point.
2. Matches returned points by normalized identity, not array position. Missing, duplicated or invented points
   suspend assessment. A credited point must include supporting text rather than an empty evidence field.
3. Computes the verdict from required points. Optional points alone cannot earn partial credit.
4. When the caller requests confirmation, checks both favorable and unfavorable judgments again and requires
   agreement on the individual points and verdict. Disagreement remains pending.

The prompt accepts valid alternative methods and equivalent notation. Code validation cannot prove that the
model's supporting quotation entails the criterion or that the original rubric fully represents the objective.
Model confidence is retained for calibration work; it is not used to decide mastery.

Study answers are accepted, assessed and saved up to the same 4,000-character limit; overlong answers are rejected
instead of silently truncating their reasoning. Exam responses use the existing 6,000-character limit. See
[answer-limits.ts](../../app/lib/answer-limits.ts) and migrations 0021/0022.

### Complete history, separate certainty

`loadLearning` paginates the skill, source, material and event reads, applies course and owner filters before
pagination, and orders events deterministically. The recent-session-card limit does not truncate the evidence
used for mastery. A failed later page fails the read rather than returning a plausible but incomplete state.
Merged skill chains are followed with cycle protection; hidden skills do not independently appear as active ones.

Each skill exposes assessment counts separately from knowledge state: `ruleChecked`, `modelAgreement`, `pending`
and `unclear`. An uncertain or unverified negative model verdict does not overwrite a demonstrated performance.
Earlier observations remain in the record even when a later eligible error changes the recommendation to practice.

## 4. Provisional policies and the meaning of 100%

The shared mastery policy is **`v1.1`**, with `status: 'provisional'`. Its existing operational criteria are retained:

- At least two eligible correct answers under independent conditions, on at least two local calendar days.
- At least one answer of medium difficulty or above.
- An application answer when the canonical skill requires the application facet.
- A rule-checked assessment, or model agreement with no pending review, for a response to count as proof.

The review intervals remain 7, 14 and 28 days under this provisional policy. The review clock now starts from the
last eligible independent success, not the last answer of any kind. Viewing a solution, answering with help,
repeating a familiar item, a partial response or an uncertain grade does not postpone that review. Passing a
calendar-day threshold is an operational spacing criterion; it is not a measured forgetting curve.

The exam's **100%** means that all objectives in the confirmed exam blueprint meet the current exam practice
criteria: at least two distinct questions at the inferred exam level, answered correctly without assistance, with
a mixed-round demonstration. It does not mean every possible exam question has been answered, a predicted score
of 100%, proven long-term retention or a guarantee of passing. Difficulty is inferred from selected materials,
not externally equated to the professor's future exam.

| Measure | What it describes | What it does not establish |
| --- | --- | --- |
| Answer performance | Results on the assessed responses actually attempted | Coverage of every exam objective |
| Exam readiness percentage | Proportion of the confirmed blueprint meeting the exam's operational criteria | A calibrated probability of success or delayed retention |
| Shared course mastery | Evidence meeting policy `v1.1`, with conditions and grading provenance | Permanent knowledge or a psychometric certification |
| Review due date | Next review under the provisional interval policy | An individualized optimum for retention |

The entire selected source is not necessarily present in a model request. Exam building has bounded source
inputs: up to 18,000 characters per source and a shared 88,000-character allocation before subsequent processing.
Sampling and extraction can omit examinable material. Input size, a supported quote and the blueprint's 100% are
not measures of syllabus completeness. The scope and source limitations need review alongside the percentage.

`blueprint.sourceProcessing` records policy `text-sampling-v1` and, per source, its title, `full_text`/`sampled`
mode, supplied/used character counts, limit and whether it was already sampled before the build. The counts
describe text supplied to the builder, not the original PDF's length or semantic coverage. `full_text` means all
available text was supplied, not that every diagram, formula or page was extracted correctly. Selection,
confirmation and Overview show the source-processing notice for sampled material or historical plans with
unknown processing metadata; no completeness percentage is invented.

## 5. How Exam Readiness joins the common course record

Migration [0021](../../supabase/migrations/0021_exam_learning_evidence.sql) adds a one-way publication bridge:

```mermaid
flowchart TD
  L["Study checkpoint response"] --> G["Shared grader and code validation"]
  E["Exam response or completed mock"] --> G
  G --> S["Authorized database write"]
  S --> H["Course session_events"]
  H --> R["loadLearning"]
  R --> M["Mastery and Student Memory"]
  M --> P["Study Plan and Knowledge Tree"]
  M --> T["Next adaptive lecture request"]
  T --> L
```

The diagram describes evidence publication and downstream teaching. **It is not a bidirectional synchronization
of exam readiness.** `nextQuestion` and `skillProof` still use the exam's own `history`; a proof earned in Study
Zone is not automatically imported into the exam's percentage. Rebuilding the exam scope starts a new exam
history while the course record retains observations already published.

The bridge runs within `private.exam_practice_step(..., 'save', ...)`:

- It verifies the current revision, lease and student/course ownership before publishing anything. Skill mapping,
  event insertion and the saved exam document are one transaction.
- It publishes only released `history`. It never projects `stagedGrades` or answer keys. Mock observations require
  a completed result and are withheld while a mock is running.
- It creates a real completed `study_sessions` row with mode `exam_practice`. The Academy's recent Quick Check
  card excludes this mode; its answers remain available to the common evidence reader.
- Private mapping tables associate the exam's scope and skill fingerprint with a canonical course skill. Names
  match exactly under `lower(btrim(name))` within the same student and course. Supplied canonical IDs are ignored.
- Names longer than 120 characters, empty names and detectable homonyms across blueprint topics remain unlinked.
  They are not truncated into a potentially different concept. `blueprint.knowledgeSync` reports `complete` or
  `partial`, linked/total counts and projection version `exam-learning-v1`; the exam retains the objectives.
- A private observation ledger makes saves idempotent. Changing a bookmark or scope cannot republish an old
  observation or transfer its credit to a different skill. A student's subsequent canonical rename, hide or merge
  does not silently remap the original observation.
- Events retain the question, source description and quote, raw assessment metadata, facet and conditions in
  `item.exam`. Legacy observations without adequate grading or facet metadata remain pending in the shared record.

Only the restricted save function can invoke `private.project_exam_learning`; even `lyceo_server` cannot invoke
the helper directly or write the private tables. Published events are protected against direct student updates
and deletion. Normal account/course deletion still follows the existing cascading lifecycle.

### Migration 0022: pending answers stay pending

[0022](../../supabase/migrations/0022_assessment_clarifications.sql) replaces `private.record_attempt` without
adding privileges. A new `unclear` or `needs_review` assessment does not automatically reveal the solution or end
the question after a fixed number of attempts. The student can clarify it while the session remains open.
Previously shown hints and explanations continue to count as assistance.

An earlier final answer or exposed solution remains final: removing the record would not make the student unsee
the answer. The migration also preserves the full accepted study answer up to 4,000 characters and rejects larger
ones. Neither migration regrades stored answers, reconstructs previously truncated text or rewrites historical
grades. Existing exam history is considered for projection on the next valid save; a read does not silently
backfill it.

## 6. Quality checks: content, rubrics and visuals

The lesson pipeline has automated structural and domain-specific checks, followed by its existing bounded
rewrite path. These are useful rejection criteria; they do not replace a subject expert's review.

| Check | Implemented protection | Remaining review responsibility |
| --- | --- | --- |
| Plan and section consistency | Required concepts, ordering, source page references and section expectations are checked | Whether the source interpretation and teaching sequence are academically sound |
| Rubric identity | Every criterion must appear once under the correct identity; invalid/inconsistent judgments stay pending | Whether the rubric covers the intended skill and accepts valid alternative reasoning |
| Numerical figure claims | `figure-text-mismatch` is a blocking error that triggers correction; hiding the figure cannot bypass it | Claims outside the supported parsers, units and conceptual explanations |
| Broken figure specifications | Recoverable rendering failures can omit the malformed figure while retaining a valid explanation | Whether the remaining lesson still communicates the idea clearly |
| Visual teaching | Prompts ask for a figure that explains a relevant relation or step, placed beside its explanation | Whether that representation helps the target learner on this task |
| Interaction | Prediction, comparison and controls are optional when useful; a clear static comparison can be sufficient | Whether manipulation adds understanding or merely adds work |
| Adaptive support | Missing evidence and presentation preferences are not treated as demonstrated weaknesses or strengths | Whether the explanation actually responds well to the learner's needs |

The existing registered diagrams, mathematical visualizations and 3D catalog remain the available visual
vocabulary. This update does not add an unrestricted diagram generator or treat animation/3D as evidence of
better teaching. Removing the old "nothing moves" warning permits useful static figures; it does not lower the
checks on numerical claims.

For human QA, review representative lessons and answers against a concrete rubric: correctness and assumptions;
source attribution; completeness of required objectives; clarity of the simple example and its connection to the
formal result; suitability of the next practice question; feedback that addresses the student's actual reasoning;
and consistency between visual labels, values and text. Inspect wide and narrow layouts, keyboard operation and
whether pending/assisted/repeated states are understandable. These are review criteria, not claims that a human
learner pilot or all device checks have been completed in this update.

Existing evaluation harnesses live in [bench/teach](../../bench/teach/README.md),
[bench/figures](../../bench/figures/README.md), [bench/adaptive](../../bench/adaptive/README.md) and
[bench/grading.ts](../../bench/grading.ts). Their synthetic cases and model-generated reviews can expose defects;
they cannot establish causal learning effectiveness. Historical benchmark wording/results should not be read as
validation of changed prompts or of the stricter figure-mismatch rule in this update.

## 7. Local verification and staging activation

Run repository gates from the repository root:

```sh
npm run typecheck
npm run lint
npm test
```

Database tests require a disposable local or CI PostgreSQL superuser connection. The harness creates throwaway
databases, applies the baseline and all migrations, and tests the same restricted roles used by the application.
Do not point `TEST_DATABASE_URL` at a hosted project.

```sh
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npm run test:db
```

Focused checks for this change include:

```sh
node --conditions=react-server --import tsx --test \
  tests/grading.test.ts tests/learning-loop.test.ts tests/learning-data.test.ts \
  tests/student-memory.test.ts tests/adaptive-brief.test.ts \
  tests/teaching-experience.test.ts tests/teaching-depth.test.ts \
  tests/figures-claims.test.ts tests/figures-sections.test.ts tests/section-writer.test.ts \
  tests/exam-practice.test.ts tests/exam-mock.test.ts tests/academy-server.test.ts

node --conditions=react-server --import tsx --test --test-concurrency=1 \
  tests/db/exam-learning-evidence.test.ts tests/db/exam-practice.test.ts \
  tests/db/security.test.ts tests/db/server-modules.test.ts tests/db/lesson-loop.test.ts

npm run bench:figures -- checks
npm run bench:adaptive -- dry
```

The focused database command also needs `TEST_DATABASE_URL`. The two listed benchmark commands are offline
checks; a paid generation run has separate budget/approval requirements in its own README. Command availability
does not mean a paid benchmark or human labeling run was performed. Record the exact gate results with the change.

### Removing a test exam

Exam Readiness offers a delete action on each exam in My Exams, including past and unfinished exams, and in the
overview's Exam options. The confirmation identifies the selected exam and explains that its preparation,
answers, mock results and exam-derived learning evidence are permanently removed. Course lectures, materials,
reusable skills and unrelated study history remain available.

`DELETE /api/exam-practice/[id]` calls the ownership-scoped `private.delete_exam` entry point from migration 0023.
The deadline deletion trigger removes only the study sessions explicitly mapped to that exam before ordinary
foreign-key cascades remove its practice state, observations and exam-specific PDF cache. This also covers deletion
through the existing Academy deadline route. Without that trigger, deleting the projection maps alone would leave
their parent study sessions influencing mastery. A concurrent database save makes deletion retryable rather than
partially removing the exam; a later model result cannot recreate a deleted deadline. Missing or already-deleted
exams are safe no-ops, including a retry after a lost response.

The UI only sends the delete request after confirmation, prevents repeated submits while it is pending, and keeps
failures visible for retry. It removes the item after success, refreshes Academy and course evidence, and prevents
older list responses from restoring the deleted item. The new deletion endpoint requires migration 0023 even if
older exam-practice migrations are already installed. It makes no model call.

### Staging procedure

The rollout target for these migrations is **staging**. Follow [supabase/README.md](../../supabase/README.md) and
the existing [migration runner](../../scripts/db/migrate.mjs). It requires `STAGING_DATABASE_URL` and, for a hosted
project, `PRODUCTION_SUPABASE_REF`; it refuses a production project reference. It applies numbered migrations in
order, one transaction per file, and checks previously recorded file hashes.

```sh
npm run db:migrate:staging -- --dry-run
npm run db:migrate:staging
npm run check:staging -- --i-am-on-staging
```

The dry-run option skips applying migration bodies but still initializes/checks the migration ledger; use the
staging connection for it too. `check:staging` writes probe data and requires the staging test-account/configuration
variables documented in its [script](../../scripts/check-staging.ts). These are instructions for an authorized
staging rollout, not a claim that it has happened. Runtime flags do not themselves authorize a production rollout.

When 0011, 0018, 0019 or 0020 is absent from the ledger, the runner also emits a catalog-only audit of its existing
objects. The audit includes definitions, validation flags, policies, ownership and permissions, and hashes the PDF
checkpoint function rather than printing its body. It never reads student rows. If those objects already exist,
the runner requires a reviewed reconciliation rather than replaying the files. In particular, replaying 0018 after
0019 would temporarily exclude `review_problems` and can fail on valid existing materials. Presence checks alone
do not establish compatibility with the installed schema.

One reviewed reconciliation is recorded in the versioned
[manifest](../../scripts/db/verified-staging-legacy.json): the four legacy migrations on staging project
`rbdzoezwgkslejozeepp`, as observed by [audit run 15](https://github.com/josemiguelfzcv/eduai/actions/runs/49463384924).
Its catalog matches a canonical PostgreSQL 17.12 database built through 0020, with the known migration-owner
identity (`postgres` in staging, `migrator` in the test harness). Runtime verification does not normalize owners or
permissions. The `service_role` grants on the two public notes tables are also present in that canonical baseline;
they do not extend to the private PDF checkpoint table or its function.

`plan` previews the recognition of the four entries and the genuinely pending SQL files. `migrate` checks the
project, migration role, PostgreSQL major version, source-file hashes and reviewed catalog again under locks before
recording all four entries in one transaction. A changed catalog, conflicting hash or partial history stops the
operation. Repeating an already-recorded reconciliation preserves its hashes and timestamps. The normal migration
path uses the same ledger lock and rereads each entry before executing its SQL, so a stale plan cannot replay a
concurrently recorded migration. The legacy SQL is never replayed by this reconciliation. The only application
migrations that remain in the reviewed plan are 0021 and 0022.

This recognizes the verified installed state; it does not reconstruct its original installation dates or claim
that 0018 was historically executed. Its intermediate CHECK was superseded by 0019. Ledger timestamps therefore
record the reconciliation time, and the manifest and workflow logs preserve its provenance. If a later migration
fails, the committed legacy entries remain valid and the runner resumes from the still-pending file. The guard
requires PostgreSQL major 17 and exact object definitions/hashes; the observed patch-version metadata is retained
as evidence but excluded from the catalog fingerprint. Administrators changing schema outside the migration runner
must still coordinate their work; the runner's locks do not make arbitrary outside DDL part of its protocol.

| Configuration | Role |
| --- | --- |
| Private material storage and `LYCEO_SERVER_DATABASE_URL` | Enable the existing trusted learning-loop path; the connection uses the restricted server role |
| `LYCEO_LEARNING_LOOP_EMAILS` | Optional account allowlist for that path; unset means all accounts where the path is configured |
| `LYCEO_AI_ROUTING=v2` | Selects the structured v2 teaching pipeline; model/provider credentials still need their existing configuration |
| `LYCEO_ADAPTIVE=on` | Enables evidence-informed planning/sections for new adaptive lessons under v2 |
| `LYCEO_LOOP=on` | Enables the lesson's own section/unit checkpoint integration |
| `LYCEO_FIGURES=on` | Allows new v2 lessons to plan the registered figures; existing rendered figures are not erased when it is off |
| Migration 0021 | Activates the exam publication bridge for successful saves; there is no separate bridge feature flag |
| Migration 0022 | Activates pending-assessment clarification and full accepted study-answer storage |
| Migration 0023 | Enables exam deletion with cleanup of that exam's projected learning evidence |

Apply the schema changes on staging before validating the corresponding application behavior. Do not edit an
already applied migration to revise it; the runner rejects a changed hash. Add a subsequent migration instead.

The existing `npm run local:env -- check --live` command also reads explicit function-revision markers from the
database catalog. Migrations 0021, 0022 and 0023 mark their installed policies. This detects a database that has an older,
callable `record_attempt` but still uses its former solution-reveal behavior, even though no table or column is
missing. The revision check reads catalog metadata and adds no permission to student or private evidence tables.

## 8. Explicit boundaries and unfinished validation

- **Legacy remains separate.** Older `learner.ts`/lesson check-in progress is not retrospectively converted into
  skill evidence under `v1.1`. Legacy lesson rendering, stored grades and previously exposed solutions remain
  readable. Historical exam percentages are not a retrospective certification under the shared mastery policy;
  missing metadata can make their shared-course projection more conservative.
- **The active learning loop owns review recommendations.** `planToday` retains its default legacy behavior for
  callers without the loop. When the loop supplies Academy/course planning inputs, `legacyReviews: false`
  suppresses new automatic `review` candidates derived from legacy first-try counts. It preserves starting or
  continuing those lessons, opening an existing review, and the lesson history itself. This prevents old first-try
  misses from displacing skill-based review recommendations without rewriting the old record.
- **Synchronization is conservative and directional.** The exam publishes to the course record. Study Zone
  proofs are not automatically imported into the exam selector or its percentage. Exact names can miss semantic
  duplicates; different wording may create separate skills. Detectable homonyms are left unlinked, and the system
  does not solve all ambiguity in concept identity.
- **No automatic prerequisite credit.** Plans may propose dependencies and reference earlier course skills, but
  that is not a validated global prerequisite graph. Knowing one objective does not automatically prove another.
- **No silent historical repair.** There is no bulk backfill/regrading job in these migrations. A new valid exam
  save can publish prior released observations with their original limitations; unsupported grading facts are
  never manufactured. Historical truncation and solution exposure cannot be undone by a policy change.
- **Heuristics remain provisional.** Mastery counts, review intervals, support thresholds and the exam's distinct
  question/mixed-round criteria are product policies to evaluate. They are not calibrated passing probabilities,
  individually optimized schedules or universal psychological constants.
- **Model agreement is not independent adjudication.** Correlated errors, a flawed rubric, incorrect source
  extraction and plausible but false feedback remain possible. The software checks have bounded coverage.
- **No causal efficacy or certification claim.** This change has software and database verification paths. It
  does not establish learning gains, delayed transfer, accessibility across all learners, a representative human
  grading calibration, or the superiority of a model/visual format. Those require separately designed evaluation.
- **No deployment claim.** This document records the source implementation and staging procedure. Production
  deployment, operational monitoring and an approved learner pilot are separate outcomes.
