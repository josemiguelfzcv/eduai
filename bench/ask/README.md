# Ask Lyceo benchmark

Compares models for Ask Lyceo, the assistant beside the lesson, on the questions students actually ask there, and
checks the routing rules that decide when GPT-6 Luna hands a question to GPT-6.2 Sol. It is separate from the
teaching benchmark (`bench/teach`): Luna was not validated there for multi-turn tutoring, and this is where that is
measured.

It builds every request with the app's own code (`app/lib/server/ask-context.ts` for the context,
`app/lib/server/prompts-v2.ts` for the request, `app/lib/server/model-routing.ts` for escalation), so it measures what
students are sent under `LYCEO_AI_ROUTING=v2`.

## Commands (from the repository root)

| Command | What it does | Cost |
| --- | --- | --- |
| `npm run bench:ask -- rules` | The escalation rules on every case: what they decide, and accuracy, precision and recall. No model call. | Free |
| `npm run bench:ask -- dry` | The whole harness with fake providers and a throwaway ledger. Output in a temporary folder. | Free |
| `npm run bench:ask -- plan [--configs luna,sol]` | The most a paid run could cost, per configuration. | Free |
| `npm run bench:ask -- run --configs luna,sol,routed --run-budget 1 --confirm-paid` | A paid run. | Paid |

A paid run needs the owner's explicit approval first. It refuses to run in CI, checks that every model is available to
the keys (a free request), spends against the teaching benchmark's ledger (`bench/private/ledger.jsonl`, one ceiling
for the whole experiment, with the same provider limits), stops at `--run-budget`, and writes only under
`bench/private/ask/runs/` (never committed).

## Configurations

`luna`, `sol` and `terra` answer every question with one model; `routed` is Lyceo v2: Luna answers, the escalation
rules send derivations, computations, a student still confused after an answer, a misconception re-asserted after a
correction, and similar cases to Sol, and an answer that fails its check (empty, a formula that doesn't draw, cut off)
is rewritten by Sol. Each model runs at its provider's documented default effort, as in the app.

## Cases

Ten fixed cases on a synthetic lecture (scaled dot-product attention, written for this benchmark), covering
definitions, math, a multi-step computation, a follow-up that depends on the conversation, an ambiguous question, a
persistent misconception, a question about a selected passage, two that should escalate, and one whose answer is not
in the lecture. Each case lists what a correct answer must contain and the wrong claims it must not make, and whether
it should be escalated.

## What is measured

- **Correct**: every required fact present and no listed wrong claim (deterministic).
- **Faithful to the source**: for the selected passage and the out-of-lecture question, the answer works from the
  passage, or says the lecture doesn't cover it.
- **Corrects the misconception**, **carries the conversation**: for those cases.
- **Passes the answer check**: the same check the app runs before keeping an answer.
- **Latency, calls and cost**: from the providers' own usage, priced as in the teaching benchmark.
- **Escalation accuracy**: the routing rules against each case's expectation.
- **Usefulness** is for people: `rating-sheet.csv` lists every answer under a code, in an order that hides which
  configuration wrote it; `rating-key.csv` maps the codes back.

The deterministic scores are a first filter, not a verdict: they test for facts and known wrong claims, not for how
well an answer teaches.
