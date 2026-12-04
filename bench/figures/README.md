# The figures evaluation

What happens to a lesson when Lyceo may plan interactive figures into it (Visual Intelligence, `LYCEO_FIGURES`).
It plans and writes six lectures written for this purpose with the app's own requests, post-processing and checks
(`planRequest`, `keepPlan`, `sectionRequestV2`, `writeCheckedSection`: the code a student's lesson goes through), and
reports what the plans chose, what the sections wrote and what it cost. It never touches a database, a student's
lecture or a deployment, and it regenerates nothing that exists.

## The lectures

All six are in `materials.ts`: written for this evaluation, so nothing of a course or a student is in them.

| Lecture | Subject | Role |
|---|---|---|
| The normal distribution | Probability | taught: planned and every section written |
| Binary search trees | Computer Science | taught |
| The gradient | Multivariable Calculus | taught |
| Bayes' theorem | Probability | control: planned only |
| Hash tables | Computer Science | control |
| Double integrals over rectangles | Multivariable Calculus | control |

Each taught lecture has ideas one of Lyceo's figures fits and ideas none of them fits, so a run shows where a figure
is planned and where it is left out. No figure Lyceo can draw has a place in a control: a figure planned there is a
figure for its own sake.

## What it measures

- **The plans.** Which concepts get a figure, of which kind and for what; whether the kind has a place in the lecture;
  how many figures the controls get (the right number is 0).
- **The sections.** Whether each planned figure is there and can be drawn; whether a section was kept with a figure
  set aside; whether what the text says of the figure is what the figure computes (an area, a count of comparisons,
  a gradient: `app/lib/figures/claims.ts`); how much text comes before and after it; whether the student can move
  something in it; how many calls each section took.
- **Cost and time.** Each plan with figures on against the same lecture planned with them off; each section that
  carries a figure against the same section written without one (same plan, same earlier sections). In dollars from
  the provider's own usage, in seconds, in words.

With three lectures and four or five figures, a run says how large an effect is, not more: each comparison is two
separate answers of a model. It is enough to see a specification that can't be drawn, a figure planned where none
fits, or a cost several times what was expected.

## What it cannot measure

Whether a figure helps a student understand. That is read off the lessons, by a person, with the rubric below. Nor
does it measure how a figure draws: that is the browser's (Safari, and frame rates on a given machine, are checked by
hand).

## Commands

From the repository root:

```
npm run bench:figures -- checks    the checks on the hand-written sections (no model, free)
npm run bench:figures -- dry       the whole harness with stand-in providers (no model, free)
npm run bench:figures -- plan      what a paid run could cost at most, and what it is expected to cost
npm run bench:figures -- ledger    what paid runs have spent so far
npm run bench:figures -- sizes bench/private/figures/runs/<run>
                                   what that run's plan and sections weigh, field by field (no model, free)
npm run bench:figures -- run --run-budget 2 --confirm-paid
```

`run` takes `--only normal-distribution,the-gradient` (some lectures only), `--skip controls,pairs,plans-off`
(leave parts out) and `--cache none` or `--cache instructions` (the prompt cache, as `LYCEO_LESSON_CACHE` sets it in
the app; without it, the provider's own caching, as the app does by default). A first run of one lecture, to see that everything works before the rest:

```
npm run bench:figures -- run --only binary-search-trees --skip controls,pairs,plans-off --run-budget 0.5 --confirm-paid
```

The dry run answers every request from `canned.ts`: plans and sections written by hand, so the whole path can be run
and its report checked against known answers. It says nothing about a model.

## Spending

- The whole evaluation may spend **USD 2**, across every paid run (`FIGURES_CEILING_USD` in `harness.ts`). No flag
  raises it: a larger budget needs the owner's approval and a change there.
- The ledger is `bench/private/figures/ledger.jsonl`. Before each call its worst case (every token the call is
  allowed) is reserved; if it doesn't fit under the ceiling less USD 0.10, the run stops there and reports what it
  measured. The cost of each call is then priced from the provider's own usage. Deleting the ledger does not reset
  anything: a run refuses to start if earlier runs' own records add up to more than the ledger counts.
- `plan` gives the expected cost (about USD 1.2 for everything) from the requests' real sizes and the output the app
  usually gets from this model. A section's worst case is about USD 0.22, so the last calls of a run can be refused
  while the ledger still shows some room.
- A paid run needs `--confirm-paid` and `--run-budget`, refuses to run in CI, and needs `OPENAI_API_KEY` in the
  environment of the shell it runs in (the key is read there and never printed or written anywhere). Prices are
  those verified in `bench/teach/pricing.ts`; a run refuses to start once they are more than 14 days old.
- **Never run it without the owner's explicit approval of the spending.**

## What a run writes

Under `bench/private/figures/runs/<run>/`, which git ignores (a dry run writes to a temporary folder instead):

- `report.md`: the tables and counts above.
- `results.json`: every plan and section with its measures, and the numbers the report states.
- `calls.jsonl`: every model call with its tokens, cost and time, written as each finishes.
  Input tokens are split by how each was billed (plain, written to the cache, read from it); reasoning is part of
  the output count. `sizes` reads these two files and prints numbers and field names only, so its output can be
  passed on while the files stay private.
- `lessons/<lecture>.json` and `.md`: each lesson as it was written.

A model's output is kept private like every benchmark output: nothing under `bench/private` is committed, pushed or
shared without the owner's approval.

## Reading a generated lesson

Start the app on your machine (`npm run dev`), open `/dev/reading`, choose **Open a generated lesson** and pick a
`lessons/<lecture>.json` file. The lesson is drawn by the page a lecture's lesson is read on, with its figures live.
The file is read in the browser and sent nowhere.

## The rubric, for each figure

1. Does it show the concept the section teaches, and not something beside it?
2. Would the text alone have taught the same? (If so, the figure is decoration.)
3. Is there something to try, and does trying it settle the prediction the text asks for?
4. Is every number in the text around it right, and the one the figure shows?
5. Does it come after what it needs and before what explains it?

A figure earns its place with yes to 1, 3, 4 and 5 and no to 2. Note, for each lecture, any concept that got no
figure and would have been clearer with one, and any section that reads worse than its figure-free version.
