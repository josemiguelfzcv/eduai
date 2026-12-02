# The adaptive evaluation

What a lesson's models are told when Lyceo plans and writes it for the student who will read it (the Adaptive
Teaching Engine, `LYCEO_ADAPTIVE`). It calls no model and costs nothing: nine simulated students go through the app's
own loaders and request builders, and what each model would be told is held to seven properties.

It never touches a database, a student's lecture or a deployment, and it regenerates nothing that exists.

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

## The checks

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
