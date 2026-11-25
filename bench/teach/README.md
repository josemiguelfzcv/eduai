# Teaching benchmark

Compares ways of teaching a lecture by what a student would understand, not by how much is written. It builds the
requests from the app's own prompt builders (`app/lib/server/prompts.ts`), so condition A is exactly what Lyceo
sends today.

## The conditions

| | What it is |
| --- | --- |
| A | Lyceo today: the written lesson (plan, then sections) and the explanation after a wrong answer, with the app's prompts and limits. |
| B | A with only the length limits removed: no word caps on sections and explanations, output limits raised (sections 5,000 → 8,000 tokens, explanations 600 → 2,000). Every other rule is kept. B is built by exact replacements of the app's wording and refuses to run if that wording changes. |
| C | Structured deep teaching: a plan with concepts, prerequisites, notation and common mistakes. Each section sees that plan, a digest of what earlier sections taught, the whole previous section and the student's recorded mistakes. Explanations diagnose the mistake, build on the lesson section and work an example. |
| D | C, with every page whose meaning the text layer loses (equations, tables, figures, scans) transcribed from its image. Transcriptions are cached and reused. |

## Three phases, one change at a time

1. **`conditions`**: A, B, C and D with the model fixed (Sonnet 4.6, today's model).
2. **`models`**: the best condition from phase 1 with each candidate: Sonnet 4.6, Sonnet 5.5, Opus 5.5, GPT-6.2 Sol.
   Use `--reuse <phase-1 run>` so the Sonnet 4.6 sample isn't generated (and paid) twice. D's page transcriptions
   stay on the phase-1 model, so only the teaching model changes. `--baseline A` also runs today's Lyceo on every
   model, after the main condition, to see whether the better teaching holds on each of them.
3. **`repeat`**: more samples of the strongest configurations, to see how consistent they are:
   `--pairs C:claude-opus-5-5,C:gpt-6.2-sol --reuse <run> --reuse <run>`. New samples are numbered after the ones the
   reused runs hold, and the earlier samples are shown again beside them, so all of them are rated in one sitting.

The runner refuses a phase that varies the condition and the model at once.

## Privacy

- Materials, runs, caches and the spending ledger live in `bench/private/`, which git ignores. A test fails if anything there is ever tracked.
- Paid runs refuse to start in CI: this repository is public, and so are its workflow logs and artifacts.
- The lectures are sent to Anthropic and OpenAI. OpenAI calls are sent with `store: false`. Nothing is uploaded anywhere else. Use only material you may send to both.
- The blind review folder holds no condition or model names; the key is written outside it (`key/key.json`).

## Materials

One folder per lecture in `bench/private/materials/<id>/`: the PDF and a `material.json`.

```json
{
  "id": "stat-mgf",
  "title": "Moment generating functions",
  "course": "Stat 201",
  "pdf": "lecture.pdf",
  "source": "authorized-private",
  "graded": false,
  "skills": [{ "id": 1, "name": "Moments from MGF derivatives", "objective": null, "pages": [4, 5], "quote": null }],
  "student": {
    "career": "Computer Science",
    "learningStyle": "formal",
    "skills": [{ "skillId": 1, "state": "needs_practice", "reason": "The last answer was wrong.", "mistakes": ["set t = 0 before differentiating"] }]
  },
  "mistakes": [{
    "id": "m1", "skillId": 1,
    "question": { "prompt": "X has MGF 2/(2 - t). What is E[X]?" },
    "answer": "1", "verdict": "incorrect", "mistake": "evaluated M at 0 instead of its derivative",
    "solution": "M'(t) = 2/(2 - t)^2, so E[X] = M'(0) = 1/2.", "round": 1
  }],
  "facts": [{ "label": "E[X] = M'(0)", "pattern": "M'\\(0\\)" }]
}
```

`source` must be `authorized-private` (material you are authorized to use, kept private) or `synthetic`. Skills,
the student's record and the wrong answers are fixed per material, so they are the same in every condition.

## Budget

The whole experiment may spend at most **USD 20**, across every paid run, counted in `bench/private/ledger.jsonl`.
That ceiling is a constant in `cli.ts` (`EXPERIMENT_CEILING_USD`); no command-line flag can raise it, and a larger
budget needs a new approval and a change there. USD 0.50 of it is never reserved, so one call that cost more than
its estimate still can't take the total past USD 20. `--run-budget` gives a single run a smaller share.

## Commands

```bash
npm run bench:teach -- plan                     # cost of phase 1 on the materials, no calls
npm run bench:teach -- plan --phase models --condition C --reuse bench/private/runs/<phase-1 run>
npm run bench:teach -- dry                      # all three phases with fake providers; no real API is called
npm run bench:teach -- check-models             # free availability check (needs the keys)
npm run bench:teach -- smoke --confirm-paid     # two tiny calls per model, about a cent in all
npm run bench:teach -- run --phase conditions --run-budget 9 --confirm-paid
npm run bench:teach -- run --phase models --condition C --reuse bench/private/runs/<phase-1 run> --run-budget 10 --confirm-paid
npm run bench:teach -- run --phase repeat --pairs C:claude-opus-5-5,C:gpt-6.2-sol --reuse <phase-1 run> --reuse <phase-2 run> --confirm-paid
npm run bench:teach -- ledger                   # spent so far, by run, model and step
npm run bench:teach -- score --run bench/private/runs/<run> --by condition   # or model, or config
```

The keys are read from `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` in the shell that runs the command.

A paid run checks, before any call: `--confirm-paid`, not in CI, no flag trying to change the ceiling, prices verified
within 14 days, a passing smoke test of every model it will call (plain and structured answers) from the last 7 days,
every model available to the keys (free metadata endpoints), the private output folder ignored by git, no other
paid run using the ledger, and an expected cost within what is available.

## How cost is counted (fail closed)

- Prices live in `pricing.ts` with their sources and the date they were verified. A model without a verified price can't be called.
- Before every attempt, its worst case is reserved and written to the ledger: all input (the JSON schema of a structured answer included) at the dearest rate it could be billed, every output token allowed (reasoning included), and 1.1x for US-only routing on Claude. A call that could pass a limit is not sent.
- After the call, the cost is computed from the provider's raw usage block: plain input, cache reads, cache writes by lifetime, and output (Claude's thinking and OpenAI's reasoning are part of output). The settlement is written next to the reservation.
- A reservation that is never settled (a crash, or a run stopped mid-call, which the provider may still bill) stays charged at its worst case.
- The SDK's own retries are off. Each retry is its own reserved and settled attempt. Error responses aren't billed; an attempt with no response at all is charged at its worst case.
- The run stops (after charging the worst case) on anything it can't price with certainty: another service tier, a different model in the response, fallback or advisor steps, server tools, unknown routing, or more output than allowed. It also stops if a real cost ever passes the worst case reserved for it.
- A ledger that can't be read in full stops everything; only one paid run can use it at a time.
- A sample starts only if its ceiling with a usual plan (6 sections, everything at its limit, its check included) fits in what is left, and continues past its plan only if the rest still fits for the plan's real length. A run that reaches its budget leaves finished, checked samples, not half-written ones.

## Reasoning models

GPT-6.2 Sol always reasons, and its reasoning counts toward the output limit. With a condition's limit it could run
out of room where a Claude model wouldn't, so it is sent with twice the condition's limit plus 4,000 tokens; its worst
case covers all of it. If its visible answer is ever longer than the condition allows, the report lists it. The
Claude models run without extended thinking, as Lyceo does today.

## Truncation

Every call's finish reason comes from the provider. A section or explanation that stopped for any reason other than a
normal stop is marked in the sample, shown to the reviewer with a notice, and never passed on to the next section as
if it were complete. The app follows the same rule: `trackedTextStream` saves a lesson section only when its finish
reason is "stop".

## Reviewing

Each run writes `review/index.html` (open it in a browser), one page per sample rendered like the app renders a
lesson, a page of automatic checks per sample (read after rating), and `review/ratings.csv`. Score each criterion 1
to 5; the headline is the mean of Correct, Builds understanding and Transfer. Word counts are reported beside the
scores so a longer sample that isn't better shows as such. `score --by config` also reports the spread between
repetitions of the same configuration on the same material. `report.md` has tokens and cost per sample and per step;
it names conditions and models, so read it after rating.

The mathematical check is a model from the other provider (GPT-6.2 Sol checks Claude samples; Claude Opus 5.5 checks
GPT samples) reading each sample against the lecture. Its findings are flags for the reviewer, not verdicts.
