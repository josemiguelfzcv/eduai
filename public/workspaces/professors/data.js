/**
 * Original, fictional curriculum for the Lyceo Professors design preview.
 * Course codes, materials, enrolments, publication states and dates are examples.
 * No actual institution, syllabus, student record or model call is represented.
 */
export const INITIAL_COURSES = [
  {
    id: 'responsible-ai',
    code: 'CSCI 382',
    title: 'Responsible AI',
    description: 'Help students question a model, examine the evidence, and explain a responsible decision.',
    term: 'Fall 2026',
    enrolled: 24,
    color: 'green',
    status: 'Active',
    objectives: [
      { id: 'ai-proxies', label: 'Explain how a seemingly neutral feature can act as a proxy.' },
      { id: 'ai-evidence', label: 'Compare model outcomes while identifying what the evidence cannot establish.' },
      { id: 'ai-documentation', label: 'Document a model’s intended use, limitations, and review process.' },
    ],
    policy: 'guided',
  },
  {
    id: 'probability',
    code: 'MATH 341',
    title: 'Probability & Decisions',
    description: 'Connect probability to everyday decisions through clear assumptions and careful reasoning.',
    term: 'Fall 2026',
    enrolled: 18,
    color: 'gold',
    status: 'Active',
    objectives: [
      { id: 'probability-condition', label: 'Choose the correct reference group for a conditional probability.' },
      { id: 'probability-base-rates', label: 'Use counts and base rates to distinguish reversed conditions.' },
      { id: 'probability-explain', label: 'Explain a probability result and the limits of the underlying sample.' },
    ],
    policy: 'guided',
  },
];

export const INITIAL_MATERIALS = [
  {
    id: 'ai-admissions-case',
    courseId: 'responsible-ai',
    title: 'A closer look at two admissions models',
    type: 'Case study',
    description: 'An original fictional case about selection rates, proxies, and unanswered questions.',
    origin: 'Example material',
    content: `The fictional Northbank Institute is reviewing two tools that recommend applicants for an interview. Neither tool makes the final admissions decision. This classroom case contains invented, aggregate data and is not a report about a real institution.

The review sample contains 200 applicants: 100 in Group P and 100 in Group Q. Model A recommends 60 applicants from Group P and 40 from Group Q. Model B recommends 50 from each group. Both models therefore recommend 100 applicants overall.

Model A’s selection rates are 60% and 40%, a difference of 20 percentage points. Model B’s rates are 50% and 50%. Equal selection rates describe one aspect of these outcomes; they do not, by themselves, establish that a model is fair, accurate, or appropriate for deployment.

The tools use prior grades, application essays, and travel distance to campus. Distance may reflect circumstances that are relevant to the review, including where people can afford to live. Removing an explicit group label would not establish that the remaining features carry no information about group membership.

The case gives no reliable measure of who would benefit from an interview, no error rates, and no account of how training labels were created. Before recommending either model, identify what these omissions prevent you from concluding. Propose additional evidence and a human review process.`,
  },
  {
    id: 'ai-review-notes',
    courseId: 'responsible-ai',
    title: 'From a model result to a reviewable decision',
    type: 'Reading',
    description: 'A short instructor-authored guide to evidence, limitations, and model documentation.',
    origin: 'Example material',
    content: `A model review begins with a specific use. Describe the decision a tool would support, who would use it, and who might be affected. A useful review also names uses for which the tool has not been evaluated.

Keep observations separate from interpretations. “Both groups had a 50% selection rate in this sample” is an observation. “The model treats everyone fairly” is a broader conclusion that the observation alone cannot support. Ask which definition, population, and outcome each measurement addresses.

Record where the data and labels came from. A historical decision can reflect past practices rather than an independent measure of merit. Look for missing groups, uncertain labels, and conditions that could differ at deployment. A feature can also carry information about another characteristic without naming it explicitly.

A short model card for the Northbank classroom case should contain: intended use; available evidence; missing evidence; foreseeable limitations; a review owner; and conditions for reconsidering deployment. Mark unknown information as unknown instead of filling gaps with plausible details.

End with a decision that can be questioned. Explain what you would investigate next, whose perspective is missing, and what finding would change your recommendation. Documentation makes reasoning visible; completing a template does not establish that deployment is justified.`,
  },
  {
    id: 'probability-workshop',
    courseId: 'probability',
    title: 'The campus shuttle: reading the reference group',
    type: 'Case study',
    description: 'An invented 100-day record for practicing conditional probability with counts.',
    origin: 'Example material',
    content: `Consider an invented record of 100 campus shuttle journeys. Each journey is classified by weather and whether the shuttle arrived late. “Rain” and “dry” are mutually exclusive categories in this exercise; “late” and “on time” are also mutually exclusive.

Rain: 12 late journeys and 18 on-time journeys, for 30 total.
Dry: 7 late journeys and 63 on-time journeys, for 70 total.
All weather: 19 late journeys and 81 on-time journeys, for 100 total.

To find the proportion of rainy journeys that were late, first restrict attention to the 30 rainy journeys. Twelve were late, so P(late | rain) = 12/30 = 0.40.

To find the proportion of late journeys that were rainy, restrict attention to the 19 late journeys instead. Twelve were rainy, so P(rain | late) = 12/19, approximately 0.632. The numerator is the same, but the denominator—and therefore the question—is different.

For comparison, the overall late proportion is 19/100 = 0.19, and the late proportion among dry journeys is 7/70 = 0.10. Treat these as proportions in this invented sample. The record alone does not establish that rain caused the delays or that these proportions will remain stable in another term. Explain your reference group before calculating.`,
  },
  {
    id: 'probability-notes',
    courseId: 'probability',
    title: 'Conditional probability, one denominator at a time',
    type: 'Lecture notes',
    description: 'A worked explanation of conditioning, reversed questions, and sample limitations.',
    origin: 'Example material',
    content: `Conditioning changes the group we are considering. For events A and B, with P(B) greater than zero, P(A | B) = P(A and B) / P(B). In a table of counts, divide the count meeting both conditions by the count meeting the condition after the vertical bar.

Write the question in words before using the formula. In the shuttle example, “late given rain” means: among rainy journeys, what fraction were late? “Rain given late” means: among late journeys, what fraction were rainy? These questions use different reference groups.

For a separate practice example, imagine 40 library visitors. Sixteen reserve a study room; 10 of those visitors also borrow a book. The proportion who borrow a book among visitors with a room reservation is 10/16 = 0.625. The information supplied does not tell us the total number of book borrowers, so it does not determine the reversed conditional probability.

A good explanation names the reference group, identifies the matching count, and checks that the result lies between zero and one. It also distinguishes a sample proportion from a broader prediction. If the necessary denominator is missing or zero, say so; do not invent a value or divide by zero.`,
  },
];

export const INITIAL_ACTIVITIES = [
  {
    id: 'fairness-check',
    courseId: 'responsible-ai',
    title: 'Two models. What can we actually conclude?',
    type: 'Discussion',
    objectiveId: 'ai-evidence',
    materialIds: ['ai-admissions-case', 'ai-review-notes'],
    prompt: 'Northbank’s committee prefers Model B because its two selection rates are equal. What does that observation establish, and what would you still need to investigate before recommending either model?',
    instructions: 'Write a short evidence-based response. Compare the selection rates, identify two missing pieces of evidence, and propose one next step. Refer to the classroom case; do not invent model accuracy or applicant outcomes.',
    criteria: [
      'Calculates the group selection rates and distinguishes percentages from percentage-point differences.',
      'Separates the observed rate difference from broader claims about fairness and accuracy.',
      'Names missing evidence and proposes a relevant review step.',
    ],
    assistance: 'guided',
    status: 'draft',
    reviewed: false,
    updatedAt: '2026-12-03T15:00:00Z',
  },
  {
    id: 'model-card-lab',
    courseId: 'responsible-ai',
    title: 'A model card with room for uncertainty',
    type: 'Assignment',
    objectiveId: 'ai-documentation',
    materialIds: ['ai-admissions-case', 'ai-review-notes'],
    prompt: 'Prepare a one-page model card for either of Northbank’s proposed interview recommendation tools. Make its intended use, available evidence, and unresolved questions clear to a review committee.',
    instructions: 'Include intended use, evidence, limitations, missing information, and a proposed review process. Label unsupported details as unknown. Finish with a conditional recommendation and explain what additional finding could change it.',
    criteria: [
      'Defines the intended decision and the limits of the proposed use.',
      'Grounds claims in the supplied case and clearly marks unknown information.',
      'Connects limitations to a concrete human review and reconsideration process.',
    ],
    assistance: 'independent',
    status: 'published',
    reviewed: true,
    updatedAt: '2026-12-02T14:30:00Z',
  },
  {
    id: 'conditional-check',
    courseId: 'probability',
    title: 'Same numerator, different question',
    type: 'Quick check',
    objectiveId: 'probability-condition',
    materialIds: ['probability-workshop', 'probability-notes'],
    prompt: 'Using the shuttle record, calculate P(late | rain) and P(rain | late). Why do the two answers differ even though both numerators are 12?',
    instructions: 'For each probability, name the reference group, write the fraction, and give the decimal or percentage. Add one sentence explaining what this sample cannot tell us about a future journey.',
    criteria: [
      'Uses 30 as the denominator for late given rain and 19 for rain given late.',
      'Obtains 0.40 and approximately 0.632 without reversing the conditions.',
      'Explains the reference groups and states a reasonable sample limitation.',
    ],
    assistance: 'guided',
    status: 'draft',
    reviewed: false,
    updatedAt: '2026-12-03T16:00:00Z',
  },
  {
    id: 'probability-warmup',
    courseId: 'probability',
    title: 'What is the question asking us to count?',
    type: 'Discussion',
    objectiveId: 'probability-base-rates',
    materialIds: ['probability-notes'],
    prompt: 'In the library example, what proportion of visitors with a room reservation also borrow a book? Can you calculate the proportion of book borrowers who reserve a room from the same information?',
    instructions: 'Use the supplied counts to answer the first question. For the reversed question, identify the missing count and explain why 10/16 would answer the wrong question. Compare your reasoning with a partner.',
    criteria: [
      'Calculates 10/16 = 0.625 using the reservation group.',
      'Recognizes that the total number of book borrowers is not supplied.',
      'Explains why reversing the condition requires a different denominator.',
    ],
    assistance: 'open',
    status: 'published',
    reviewed: true,
    updatedAt: '2026-12-02T15:00:00Z',
  },
];
