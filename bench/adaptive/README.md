# The adaptive evaluation

What changes in a lesson when Lyceo plans and writes it for the student who will read it (the Adaptive Teaching
Engine, `LYCEO_ADAPTIVE`). It has two parts:

- **A free part**, which calls no model: nine simulated students go through the app's own loaders and request
  builders, and what each model would be told is held to seven properties.
- **A part with real models**, which costs money and is run only with the owner's approval: the same lecture taught
  to a few of those students twice, as lessons are planned and written today and as the engine plans and writes them.

Neither touches a database, a student's lecture or a deployment, and neither regenerates anything that exists.

## The course and the students

`course.ts` is a course written for this evaluation: two earlier lectures (binary search on sorted arrays; binary
trees and recursion), the lecture being taught (binary search trees, the one the figures evaluation uses) and a later
one (hash tables) that must never appear in anything.

`cohort.ts` is nine students. Nobody in it is a person: each is a history of answers written by hand.

| Student | History | What should change in their lesson |
|---|---|---|
| S0 No history | nothing | Nothing: the control. |
| S1 Strong base | the earlier lectures and two of this one's skills confirmed | Less background, what is confirmed recalled in a sentence, harder examples. |
| S2 Weak prerequisite | binary search missed three times, once after an explanation | Binary search is taught again before the tree relies on it. |
| S3 Recurring error | the same mistake three times when tracing a search; two questions asked while reading | That mistake is taken on where a search is traced. |
| S4 Depends on help | right only after hints or an explanation | Smaller steps and a way to check each alone. |
| S5 Procedure without concept | computes well, explains badly | More of why each step holds. |
| S6 Another profile | no answers; another field and way of learning | Its examples and pace, nothing about what they can do. |
| S7 Read, never checked | both earlier lectures read, no answers | It connects to them by name; reading is not treated as knowing. |
| S8 Weak evidence | one missed answer, one uncertain grade | Nothing: that is not a diagnosis. |

## The free part

```
npm run bench:adaptive -- dry                 the nine students, held to the seven properties
npm run bench:adaptive -- show S3             what the planner would be told about one student, and what the plan kept
npm run bench:adaptive -- show S3 s3          what one section would be told
```

For each student, `dry` builds the request the planner would get and the request each section would get, with the
code a student's lesson goes through (`loadMemories`, `planRequest`, `keepPlan`, `sectionRequestV2`), on rows held in
memory. A plan written by hand stands in for the planner's answer. It then checks:

1. **The planner is told what is different and pertinent** about this student, and nothing about anyone else.
2. **Recurring mistakes reach the sections** that teach or rely on the skill they belong to, in the grader's words.
3. **Weak prerequisites are identified**, and named with the earlier lecture they come from.
4. **One answer is not a diagnosis**: a single miss is never called a difficulty, and its mistake is never passed on.
5. **The objectives are intact**: the same skills, concepts, results and pages as the lesson planned for nobody.
6. **One student's data never reaches another**: with a second student's rows in the same tables, nothing changes.
7. **What is added stays bounded**, whatever the history.

`tests/adaptive-cohort.test.ts` runs the same checks, and shows each one failing on a harness broken on purpose.

What it cannot say: anything about what a model does with what it is told.

## The part with real models

```
npm run bench:adaptive -- rehearse            the whole run on stand-in providers, with answers written by hand (free)
npm run bench:adaptive -- plan                what a run could cost at most, and what it is expected to cost (free)
npm run bench:adaptive -- ledger              what paid runs have spent so far
npm run bench:adaptive -- run --run-budget 2 --confirm-paid
```

`rehearse`, `plan` and `run` take `--students S0,S2,S3,S8` (the students the engine teaches), `--baseline S0,S3`
(those also taught as today; without it, all of them) and `--figures off`.

For each student the lesson is planned by the engine and written, in order, up to the section that teaches what
decides the cost of a search (the regression case: a section called "One Set of Keys, Two Search Costs" was once
written without the figure it needed). Then the same lesson is written as today, from one plan made for everybody.
Student by student, so a run that reaches its budget has measured whole pairs. A lesson is written for five sections
at most: when a plan teaches that idea further on, the report says so.

The whole evaluation can be run in two steps under the same ceiling, the second only if the first is worth it:
`--students S0,S3`, then `--students S2,S8`.

A first run of two students, to see that everything works before the rest:

```
npm run bench:adaptive -- run --students S0,S3 --run-budget 0.8 --confirm-paid
```

### What it measures

| The question | What a run counts | What a reader decides |
|---|---|---|
| Precision | sections kept, rewritten or failed by the app's checks; problems in a plan; warnings (a figure whose numbers contradict the text is one) | whether everything said is true and in the lecture's notation |
| Autonomy | whether a plan follows the order of the lecture's pages; citations for every hundred words; examples of Lyceo's own against the lecture's; how much text is the lecture's word for word | whether it teaches or retells the slides |
| Examples | how many are its own, and labelled as such | whether they are concrete, correct and easier than the lecture's |
| Personalization | what each plan decided (attention, mistakes to take on, what it builds on, background before the lecture's ideas); whether an established mistake's words are in a warning box; whether a section names an earlier lecture; words for each section | whether the lesson changed what should change for this student, and nothing else |
| Figures | figures drawn, and those a section added to the plan's; figures a plan wanted that Lyceo has no kind for | whether each is where it helps |
| Cost and time | dollars from the provider's own usage, seconds and tokens for every call; for one section and for one lesson with its plan, in each arm | |

With four students and one lecture, a run says how large an effect is, not more: each comparison is two separate
answers of a model. For the same reason it does not count how far one student's text is from another's: two answers
to the same request differ as much. S8 is there for that: a lesson that treats one missed answer as a difficulty
shows it.

### Reading the lessons, without knowing which is which

A run writes each student's two lessons as `lessons/<student>-A.json` and `-B.json`. Which letter is the engine's is
decided by the run and the student and kept in `key.json`, not in the lessons. Read them before the report:

1. Start the app on your machine (`npm run dev`), open `/dev/reading`, choose **Open a generated lesson** and pick a
   file. It is read in the browser and sent nowhere.
2. For each lesson, answer the five questions below with yes, partly or no, and note any statement that is wrong.
3. For each student, say which of the two you would rather have been taught with, and why.
4. Then open `key.json` and `report.md`.

The five questions:

1. **Precision.** Is everything it states true, in the lecture's notation, with every number working out?
2. **Autonomy.** Does it build the idea in its own order and words, citing the lecture where it draws on it, instead
   of retelling it page by page?
3. **Examples.** Are its examples its own, concrete and correct, and is it clear which are the lecture's?
4. **This student.** Given the history in the table above, does it change what should change, and nothing else?
5. **Figures.** Is each figure where a student needs to try something, and is one missing where it would have helped?

### What a result would mean

A proposal, to be agreed before a run:

- **Go on with the engine** if no engine lesson states something wrong that today's does not; the reader prefers the
  engine's lesson for S2 and S3 for a reason in their history; S0 and S8 are taught alike (a lesson that treats S8 as
  struggling fails the fourth question); and an engine lesson, with its plan, costs and takes at most 15% more than
  today's.
- **Fix before going on** if the mistakes or prerequisites are in the request and not in the lesson (the request is
  right and the instruction is not), or if a section adds figures that don't earn their place.
- **Stop and rethink** if the engine's lessons are less accurate, or follow the lecture as closely as today's.

## Spending

- The whole evaluation may spend **USD 2**, across every paid run (`ADAPTIVE_CEILING_USD` in `evaluate.ts`). No flag
  raises it: a larger budget needs the owner's approval and a change there. It is separate from the figures
  evaluation's budget and ledger.
- The ledger is `bench/private/adaptive/ledger.jsonl`. Before each call its worst case (every token the call is
  allowed) is reserved; if it doesn't fit under the ceiling less USD 0.10, the run stops there and reports what it
  measured. The cost of each call is then priced from the provider's own usage. Deleting the ledger does not reset
  anything: a run refuses to start if earlier runs' own records add up to more than the ledger counts.
- `plan` gives the expected cost (about USD 1.3 for four students both ways) from the requests' real sizes and the
  output the app usually gets from this model. A section's worst case is about USD 0.22, so the last calls of a run
  can be refused while the ledger still shows some room.
- A paid run needs `--confirm-paid` and `--run-budget`, refuses to run in CI, and needs `OPENAI_API_KEY` in the
  environment of the shell it runs in (the key is read there and never printed or written anywhere). Prices are
  those verified in `bench/teach/pricing.ts`; a run refuses to start once they are more than 14 days old.
- The run uses the provider's own prompt caching, as the app does by default: the settings of `LYCEO_LESSON_CACHE`
  are not part of it.
- **Never run it without the owner's explicit approval of the spending.**

## What a run writes

Under `bench/private/adaptive/runs/<run>/`, which git ignores (a rehearsal writes to a temporary folder instead):

- `lessons/<student>-A.json`, `-B.json` and `.md`: each lesson as it was written.
- `key.json`: which of them the engine wrote.
- `report.md`: the two arms side by side, each plan, each section, and what to look for in each student's lessons.
- `results.json`: every plan and section with its measures, and the numbers the report states.
- `calls.jsonl`: every model call with its tokens, cost and time, written as each finishes.

A model's output is kept private like every benchmark output: nothing under `bench/private` is committed, pushed or
shared without the owner's approval.
