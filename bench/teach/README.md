# Teaching benchmark

Compares ways of teaching a lecture by what a student would understand, not by how much is written, and weighs that
against what each way costs and how long it takes. It builds the requests from the app's own prompt builders
(`app/lib/server/prompts.ts`), so condition A is exactly what Lyceo sends today; on Sonnet 4.6, Lyceo's production
model, it is Lyceo as it runs in production.

## The conditions

| | What it is |
| --- | --- |
| A | The current teaching architecture: the written lesson (plan, then sections) and the explanation after a wrong answer, with the app's prompts and limits. On Sonnet 4.6 it is Lyceo in production; on any other model, today's architecture on that model. |
| B | A with only the length limits removed: no word caps on sections and explanations, output limits raised (sections 5,000 → 8,000 tokens, explanations 600 → 2,000). Every other rule is kept. B is built by exact replacements of the app's wording and refuses to run if that wording changes. |
| C | Structured deep teaching: a plan with concepts, prerequisites, notation and common mistakes. Each section sees that plan, a digest of what earlier sections taught, the whole previous section and the student's recorded mistakes. Explanations diagnose the mistake, build on the lesson section and work an example. |
| D | C, with every page whose meaning the text layer loses (equations, tables, figures, scans) transcribed from its image. Transcriptions are cached and reused. |

## Three phases, one change at a time

1. **`conditions`**: A, B, C and D with the model fixed on Claude Sonnet 5.5, plus Lyceo in production (A on Sonnet
   4.6) as the baseline. A on Sonnet 5.5 differs from production only in the model; B, C and D differ from A only in
   the teaching. `--production none` leaves the baseline out.
2. **`models`**: the best condition from phase 1 with each candidate: Claude Sonnet 5.5, Opus 5.5 and Haiku 5.5;
   GPT-6.2 Sol, GPT-6.1 Terra and GPT-6 Luna. Use `--reuse <phase-1 run>` so the Sonnet 5.5 sample isn't generated
   (and paid) twice. D's page transcriptions stay on Sonnet 4.6, a fixed reading step every model shares, so only the
   teaching model changes. `--baseline A` also runs today's architecture on every model; to see it on a few (the
   inexpensive ones, say), run phase `models` with `--condition A --models ...` instead.
3. **`repeat`**: more samples of the strongest configurations, to see how consistent they are:
   `--pairs C:claude-opus-5-5,C:gpt-6.2-sol --reuse <run> --reuse <run>`. New samples are numbered after the ones the
   reused runs hold, and the earlier samples are shown again beside them, so all of them are rated in one sitting.
   Repetitions start with the samples that need the most room, so more of them fit in what is left. With
   `--admission likely`, a sample starts if three times its expected cost fits rather than its strict ceiling; that uses
   the last of the budget, at the risk that a sample which costs far more than expected meets the budget partway and is
   lost (the cap still holds: every call reserves its own worst case).

The runner refuses a phase that varies the condition and the model at once (the production baseline is the one
reference sample it adds, and it differs from A on the fixed model only in the model).

Every thinking model runs at its provider's documented default effort (`EFFORT` in `models.ts`: Sonnet 5.5 high; Opus
5.5 and Haiku 5.5 medium; the three GPT-6 models medium), gets the same extra output room for its thinking, and has
its thinking counted in its cost; no model is tuned up or down for the comparison. Each sample is checked by a model
from the other provider at the same list price: GPT-6.2 Sol checks Claude samples, Claude Sonnet 5.5 checks GPT
samples.

## Reusing samples

An earlier sample stands in for a new one only if it was made from exactly the same inputs. Every sample carries
fingerprints (`fingerprint.ts`) of: the lecture PDF; the manifest; the simulated student; the simulated mistakes; the
condition's prompts, limits and schemas (read from the requests it builds for a fixed probe lecture, so any change to
the app's prompt builders shows); the model and how it is called (provider options, output room, retries, SDK
versions); and the page texts it was taught from with, for D, the transcription settings. The required facts and the
reviewer's notes are left out: they never reach a model, and the checks and review pages are made again every run.

A sample whose inputs changed is not reused. `plan` lists it; a paid `run` refuses to start until you either restore
the inputs or pass `--regenerate-changed` to pay for writing it again. When only the mathematical check changed (its
model, prompt, or the lecture text it reads), the sample is reused and checked again. A paid run reuses only paid
runs, never a dry run's fake samples.

## Privacy

- Everything private lives in `bench/private/`: lecture PDFs, manifests, runs, caches and the spending ledger. Git
  ignores it; a test fails if anything there is ever tracked.
- Every path the benchmark writes to, or reads real material from, is checked (`privacy.ts`): inside the repository
  it must be under `bench/private/`, git itself must say the path is ignored, and nothing under `bench/private/` may
  be tracked. Symlinks are resolved first, so a link can't lead out. `--out`, `--reuse`, `--materials`, `score --run`
  and `ledger --file` all go through this check. Outside the repository, only a folder in the system's temporary
  directory is allowed, and only for dry runs on synthetic material.
- Real material (`"source": "authorized-private"`) loads only from `bench/private/`, from a folder named after its id.
- Paid runs refuse to start in CI: this repository is public, and so are its workflow logs and artifacts.
- The lectures are sent to Anthropic and OpenAI. OpenAI calls are sent with `store: false`. Nothing is uploaded
  anywhere else. Use only material you may send to both.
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
  "facts": [{ "label": "E[X] = M'(0)", "pattern": "M'\\(0\\)" }],
  "reviewNotes": ["Page 3 states the MGF without saying for which t it exists."]
}
```

- `source` must be `authorized-private` (material you are authorized to use, kept private) or `synthetic`.
- Skills, the student's record and the wrong answers are fixed per material, so they are the same in every condition.
- An explanation sees only the **first three pages** of its skill (as Lyceo does), so list the page a mistake depends
  on among the first three.
- `facts` are regular expressions over the whole sample: flags for the reviewer, not a score.
- `reviewNotes` describe the lecture itself (where the slides simplify or disagree with themselves). They appear on the
  blind review so a lesson that corrects the slides isn't marked down, and are never sent to a model.

## Budget

The whole experiment may spend at most **USD 25**, across every paid run and every phase, as counted in
`bench/private/ledger.jsonl`. That ceiling is a constant in `cli.ts` (`EXPERIMENT_CEILING_USD`); no command-line flag
can raise it, and a larger budget needs a new approval and a change there (it was approved at USD 20 on 2026-11-24 and
raised to USD 25 on 2026-11-25). USD 0.50 of it is never reserved, so USD 24.50 can be spent, and one call that cost
more than its estimate still can't take the count past USD 25. `--run-budget` gives a single run a smaller share.

Each provider also has its own limit, matching the spend limits on the benchmark's keys: **USD 18** for Anthropic and
**USD 7** for OpenAI (`PROVIDER_LIMITS_USD` in `cli.ts`; change them only together with the consoles). The harness
keeps its count for each provider USD 0.25 under that limit (USD 17.75 and USD 6.75, together the usable USD 24.50),
and starts a sample only if its own calls fit under its model's provider's share and its check under the checker's, so
a provider's limit never stops a sample halfway. `plan` shows the expected cost by provider beside what is left of each.

Changing the ceiling never resets the count. The ledger records what each call cost, never what is left, and the
ceiling is applied when the ledger is read, so everything counted under USD 20 still counts under USD 25 (interrupted
and unmeasured calls at their worst case). Deleting the ledger or putting an older copy back doesn't reset it either:
each paid run also records its calls in its own folder (`calls.jsonl`), and a paid run or smoke test refuses to start
while the ledger counts less than those records. `plan` and `ledger` warn about it too.

### What the harness enforces, and what only the providers can

The harness enforces the ceiling on its own count: the usage each provider reports for each call, priced at the list
prices in `pricing.ts`. Before every call it reserves the call's worst case and refuses the call if that could pass
the ceiling, so it never sends more than the ceiling allows by its count. That count is not an invoice. A price
change, billing rounding, taxes, credits, or usage a provider bills but doesn't report back (a request it finished
after the connection dropped, which the harness counts at its worst case but can't see) can make a bill differ. The
reservations bound what the harness sends; they don't bound what a provider charges.

Only the providers can enforce a limit on their side:

- **Anthropic**: create a workspace for the benchmark in the Claude Console, set its spend limit, and use an API key
  from that workspace. A workspace limit can't be higher than the organization's, and the Default workspace can't
  have one. Don't lower the organization's limit for this: Lyceo's own key may share the organization.
- **OpenAI**: create a project for the benchmark, set a hard spend limit under the project's Limits, and use a
  project key. OpenAI says enforcement isn't instantaneous, so spend can slightly exceed the limit.
- A small prepaid balance without automatic recharge is the bluntest cap of all.

Both providers' limits are monthly and cover everything else billed to that workspace or project. After each run,
compare `npm run bench:teach -- ledger` (which totals by provider) with each provider's usage page.

## Commands

```bash
npm run bench:teach -- plan                     # cost of phase 1 on bench/private/materials, no calls
npm run bench:teach -- plan --phase models --condition C --reuse bench/private/runs/<phase-1 run>
npm run bench:teach -- dry                      # all three phases with fake providers; no real API is called
npm run bench:teach -- dry --materials bench/private/materials   # the same on the real lectures (output in bench/private/dry)
npm run bench:teach -- check-models             # free availability check (needs the keys)
npm run bench:teach -- smoke --confirm-paid     # two tiny calls to each of the seven models, a few cents at most
npm run bench:teach -- run --phase conditions --run-budget 12 --confirm-paid
npm run bench:teach -- run --phase models --condition D --reuse bench/private/runs/<phase-1 run> --run-budget 14 --confirm-paid
npm run bench:teach -- run --phase repeat --pairs D:claude-opus-5-5,D:gpt-6.2-sol --reuse <phase-1 run> --reuse <phase-2 run> --confirm-paid
npm run bench:teach -- ledger                   # counted so far, by provider, run, model and step
npm run bench:teach -- score --run bench/private/runs/<run> --by condition   # or model, or config
```

The keys are read from `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` in the shell that runs the command.

`plan` prices D from its page transcriptions, which on slides are far longer than the text layer: the real ones once
phase 1 has cached them, and before that about 2,500 characters for each page it would transcribe. Once D's reading
exists, every sample's check reads it, whatever the condition, and is priced that way too.

A paid run checks, before any call: `--confirm-paid`, not in CI, no flag trying to change the ceiling, prices verified
within 14 days, private paths for everything it reads and writes, a passing smoke test of every model it will call
(plain and structured answers) from the last 7 days, no earlier sample it would have to regenerate without
`--regenerate-changed`, every model available to the keys (free metadata endpoints), no other paid run using the
ledger, a ledger that counts at least what earlier paid runs recorded, and an expected cost within what is available.

## How cost is counted (fail closed)

- Prices live in `pricing.ts` with their sources and the date they were verified. A model without a verified price can't be called.
- Before every attempt, its worst case is reserved and written to the ledger: all input (the JSON schema of a structured answer included) at the dearest rate it could be billed, every output token allowed (reasoning included), and 1.1x for US-only routing on Claude. A call that could pass a limit is not sent.
- After the call, the cost is computed from the provider's raw usage block: plain input, cache reads, cache writes by lifetime, and output (Claude's thinking and OpenAI's reasoning are part of output). The settlement is written next to the reservation.
- A reservation that is never settled (a crash, or a run stopped mid-call, which the provider may still bill) stays counted at its worst case.
- The SDK's own retries are off. Each retry is its own reserved and settled attempt. Error responses are counted at zero; an attempt with no response at all is counted at its worst case.
- The run stops (after counting the worst case) on anything it can't price with certainty: another service tier, a different model in the response, fallback or advisor steps, server tools, unknown routing, or more output than allowed. It also stops if a real cost ever passes the worst case reserved for it.
- A ledger that can't be read in full stops everything; only one paid run can use it at a time.
- A ledger that counts less than the paid runs' own records of their calls (deleted, an older copy, cut short) stops every paid run and smoke test until it is put back.
- A sample starts only if its ceiling with a usual plan (6 sections, everything at its limit, its check included) fits in what is left, and continues past its plan only if the rest still fits for the plan's real length. A run that reaches its budget leaves finished, checked samples, not half-written ones. (`--admission likely` trades that guarantee for using more of the budget; see the phases above.)

## Models that think

Every candidate but Sonnet 4.6 thinks before it answers, and its thinking counts toward the output limit and is billed
as output: Claude Opus 5.5 always thinks (adaptive thinking can't be turned off); Claude Sonnet 5.5 and Haiku 5.5 think
by default; GPT-6.2 Sol, GPT-6.1 Terra and GPT-6 Luna reason at medium effort by default. With a condition's limit they
could run out of room where Sonnet 4.6, which runs without thinking as Lyceo does today, wouldn't. So they are sent
with twice the condition's limit plus 4,000 tokens, and their worst case covers all of it. If a visible answer is ever
longer than the condition allows, the report lists it. A lower price per token doesn't make a lesson cheaper by itself:
the thinking is paid as output, and the Claude 5.5 models' tokenizer counts about 30% more tokens for the same text.

Their effort is set explicitly, at each provider's documented default (`EFFORT` in `models.ts`), so it is part of every
sample's fingerprint and can't drift. Structured answers use the API's native JSON output, never forced tool use, which
Sonnet and Opus 5.5 reject; the 5.5 models are sent no temperature, which they reject too.

If Lyceo moves to one of these models, its own output limits need the same room: a 600-token explanation limit that
includes thinking would cut many answers short.

## Truncation

Every call's finish reason comes from the provider. A section or explanation that stopped for any reason other than a
normal stop is marked in the sample, shown to the reviewer with a notice, and never passed on to the next section as
if it were complete. The app follows the same rule: `trackedTextStream` saves a lesson section only when its finish
reason is "stop".

## Reviewing

Each run writes `review/index.html` (open it in a browser), one page per sample rendered like the app renders a
lesson, a page of automatic checks per sample (read after rating), and `review/ratings.csv`. Score each criterion 1
to 5; the headline is the mean of the four primary criteria: Correct (mathematical accuracy), Builds understanding,
Error correction and Transfer. Word counts are reported beside the scores so a longer sample that isn't better shows
as such, and so are each configuration's cost per sample and per explanation and its median section and explanation
times (whole answers, from the run that made each sample), so a cheaper or faster one that is as good shows too. The
explanation after a wrong answer is the benchmark's closest stand-in for a short interactive answer like Ask Lyceo's.
`score --by config` also reports the spread between repetitions of the same configuration on the same material.
`report.md` has tokens, cost and time per sample and per step; it names conditions and models, so read it after
rating.

The mathematical check is a model from the other provider at the same list price (GPT-6.2 Sol checks Claude samples;
Claude Sonnet 5.5 checks GPT samples) reading each sample against the lecture. Every sample of a lecture is checked against the same text:
the multimodal reading when the run makes it or it is cached, otherwise the text layer. Its findings are flags for the
reviewer, not verdicts.
