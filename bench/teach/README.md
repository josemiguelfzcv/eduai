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

## Two phases, one change at a time

1. **Phase `conditions`**: A, B, C and D with the model fixed (Sonnet 4.6, today's model).
2. **Phase `models`**: the best condition from phase 1 with each candidate: Sonnet 4.6, Sonnet 5.5, Opus 5.5, GPT-6.2 Sol. Use `--reuse <phase-1 run>` so the Sonnet 4.6 sample isn't generated (and paid) twice. D's page transcriptions stay on the phase-1 model, so only the teaching model changes.

The runner refuses a phase that varies both at once.

## Privacy

- Materials, runs, caches and the spending ledger live in `bench/private/`, which git ignores. A test fails if anything there is ever tracked.
- Paid runs refuse to start in CI: this repository is public, and so are its workflow logs and artifacts.
- OpenAI calls are sent with `store: false`. Nothing is uploaded anywhere else.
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

## Commands

```bash
npm run bench:teach -- plan --materials bench/private/materials          # cost of phase 1, no calls
npm run bench:teach -- plan --phase models --condition C --models claude-sonnet-5-5,claude-opus-5-5,gpt-6.2-sol
npm run bench:teach -- dry                                                # everything, with fake providers
ANTHROPIC_API_KEY=… OPENAI_API_KEY=… npm run bench:teach -- check-models  # free availability check
ANTHROPIC_API_KEY=… OPENAI_API_KEY=… npm run bench:teach -- run --phase conditions --model claude-sonnet-4-6 --budget 15 --confirm-paid
ANTHROPIC_API_KEY=… OPENAI_API_KEY=… npm run bench:teach -- run --phase models --condition C --budget 15 --confirm-paid --reuse bench/private/runs/<phase-1 run>
npm run bench:teach -- score --run bench/private/runs/<run> --by condition
```

A paid run checks, before any call: `--confirm-paid`, not in CI, prices verified within 14 days, every needed model
available to the keys (free metadata endpoints), private output folder ignored by git, and a cap of at most USD 15
unless `--approved-above-15` is given. The cap covers all paid runs together (`bench/private/ledger.jsonl`).

## How cost is counted (fail closed)

- Prices live in `pricing.ts` with their sources and the date they were verified. A model without a verified price can't be called.
- Before every attempt, its worst case is reserved: all input at the dearest rate it could be billed, every output token allowed (reasoning included), and 1.1x for US-only routing on Claude. A call that could pass the cap is not sent.
- After the call, the cost is computed from the provider's raw usage block: plain input, cache reads, cache writes by lifetime, and output (Claude's thinking and OpenAI's reasoning are part of output).
- The SDK's own retries are off. Each retry is its own reserved and settled attempt. Error responses aren't billed; an attempt with no response at all is charged at its worst case.
- The run stops (after charging the worst case) on anything it can't price with certainty: another service tier, a different model in the response, fallback or advisor steps, server tools, unknown routing, or more output than allowed.

## Truncation

Every call's finish reason comes from the provider. A section or explanation that stopped for any reason other than a
normal stop is marked in the sample, shown to the reviewer with a notice, and never passed on to the next section as
if it were complete. The app follows the same rule: `trackedTextStream` saves a lesson section only when its finish
reason is "stop".

## Reviewing

Each run writes `review/index.html` (open it in a browser), one page per sample rendered like the app renders a
lesson, a page of automatic checks per sample (read after rating), and `review/ratings.csv`. Score each criterion 1
to 5; the headline is the mean of Correct, Builds understanding and Transfer. Word counts are reported beside the
scores so a longer sample that isn't better shows as such. `report.md` has tokens and cost per sample and per step;
it names conditions and models, so read it after rating.

The mathematical check is a model from the other provider (GPT-6.2 Sol checks Claude samples; Claude Opus 5.5 checks
GPT samples) reading each sample against the lecture. Its findings are flags for the reviewer, not verdicts.
