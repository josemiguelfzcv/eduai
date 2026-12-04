/**
 * Class Insights — illustrative, instructor-reviewed aggregate evidence.
 * These fixtures are intentionally independent of browser-local publication.
 * Publishing or completing a preview does not manufacture class responses.
 */
const FIXTURES = {
  'responsible-ai': {
    enrolled: 24,
    submitted: 20,
    source: 'Admissions model · classroom quick check',
    sourceDescription: 'Three short explanations, submitted after the case reading. Source access was allowed; worked answers were not provided.',
    attention: 'Make the comparison visible.',
    attentionText: 'The biggest gap in this example is explaining what a comparison between groups can—and cannot—tell us. A short worked discussion could make the reasoning easier to see.',
    focus: 'comparison',
    topics: [
      {
        id: 'comparison', title: 'Comparing group outcomes', objectiveId: 'ai-evidence', materialIds: ['ai-admissions-case', 'ai-review-notes'],
        meets: 8, developing: 9, revisit: 3,
        summary: 'Several responses treat equal selection rates as enough evidence to recommend a model.',
        criteria: ['Compare group selection rates using the correct denominators.', 'Explain why equal selection rates alone do not establish overall fairness or accuracy.'],
        example: '“Model B recommends half of each group, so it must be fair.”',
        note: 'The rates are equal in the case, but accuracy, error patterns, and context remain unknown. This response makes a stronger conclusion than the evidence supports. That is a gap in this response, not a judgment of the student.',
        followup: {
          title: 'Which comparison would change your decision?', type: 'Discussion',
          prompt: 'Revisit the admissions case. Choose two groups that should be compared before recommending a model. Name the evidence you would request for each group, and explain how it could change your recommendation.',
          instructions: 'Work from the case and review notes. First make an individual attempt. Then compare explanations with a partner and revise one sentence. Where evidence is missing, say what is missing instead of assuming an outcome.'
        }
      },
      {
        id: 'proxies', title: 'Recognizing proxy variables', objectiveId: 'ai-proxies', materialIds: ['ai-admissions-case'],
        meets: 14, developing: 4, revisit: 2,
        summary: 'Most example responses identify a possible proxy; a smaller group needs support explaining the mechanism.',
        criteria: ['Identify a feature that could act as a proxy in this setting.', 'Explain the possible connection without treating correlation as proof.'],
        example: '“A location-based feature could carry information about access to educational opportunities. We would need to examine that connection in this dataset.”',
        note: 'This response names a plausible mechanism and marks the need for evidence. It does not claim that the feature has already been shown to be harmful.',
        followup: {
          title: 'Trace a possible proxy', type: 'Quick check',
          prompt: 'Choose one feature from the admissions case. Explain how it might act as a proxy for something the model should not use uncritically. What evidence would help you test your explanation?',
          instructions: 'Write a short explanation grounded in the case. Separate what the case tells you from what you are hypothesizing.'
        }
      },
      {
        id: 'limitations', title: 'Documenting model limitations', objectiveId: 'ai-documentation', materialIds: ['ai-review-notes', 'ai-admissions-case'],
        meets: 15, developing: 3, revisit: 2,
        summary: 'Most responses name a limitation; some stop before explaining its consequence for use.',
        criteria: ['Describe a limitation that follows from the available evidence.', 'Connect it to a condition for use, further review, or additional evidence.'],
        example: '“The evaluation does not cover every intended context. Before using the model in a new setting, I would check whether the evidence transfers.”',
        note: 'The explanation connects the scope of evaluation to a decision about deployment. It remains a response to this task, not a general measure of understanding.',
        followup: {
          title: 'Turn a limitation into a decision', type: 'Discussion',
          prompt: 'Write one limitation for the model in the case. Explain what action that limitation should lead to: a restriction on use, a request for evidence, or a further review.',
          instructions: 'Use the review notes as your reference. Make the link between the limitation and your proposed action explicit.'
        }
      }
    ]
  },
  probability: {
    enrolled: 18,
    submitted: 15,
    source: 'Conditional probability · classroom quick check',
    sourceDescription: 'Three short explanations after the workshop. Students could use the two-way table and their notes; no worked answer was supplied.',
    attention: 'Start with the reference group.',
    attentionText: 'In this example, the most useful next step is to pause before calculating: which group remains once the condition is known?',
    focus: 'conditioning',
    topics: [
      {
        id: 'conditioning', title: 'Choosing the conditional group', objectiveId: 'probability-condition', materialIds: ['probability-workshop', 'probability-notes'],
        meets: 7, developing: 5, revisit: 3,
        summary: 'Several responses keep the full sample as the denominator after a condition has narrowed the group.',
        criteria: ['Identify the group specified by the condition.', 'Count the desired outcome within that group.'],
        example: '“I divided the number with both properties by everyone in the table.”',
        note: 'That calculation describes a joint proportion. For a conditional probability, the reference group must match the information given in the question.',
        followup: {
          title: 'Name the group before the fraction', type: 'Quick check',
          prompt: 'Use the workshop table. Choose a conditional question and name its reference group in words before writing a fraction. Then explain why the full sample is, or is not, the correct denominator.',
          instructions: 'Show the count for the condition and the count for the desired outcome within it. Keep the labels on your fraction. Explain your choice in one sentence.'
        }
      },
      {
        id: 'base-rates', title: 'Using the group sizes', objectiveId: 'probability-base-rates', materialIds: ['probability-workshop', 'probability-notes'],
        meets: 10, developing: 3, revisit: 2,
        summary: 'Most responses retain the group counts; a few compare percentages without checking the denominators.',
        criteria: ['Keep the count or denominator attached to a percentage.', 'Explain why reversing a condition can produce a different probability.'],
        example: '“The conditions refer to different-sized groups, so I cannot assume the two conditional probabilities are equal.”',
        note: 'This is evidence of reasoning about the reference groups in this exercise. It is not evidence that every conditional-probability problem has been mastered.',
        followup: {
          title: 'Compare the two directions', type: 'Discussion',
          prompt: 'From the workshop table, compare a probability conditioned on one characteristic with the reverse condition. Write both reference groups and explain why the two fractions may differ.',
          instructions: 'Use counts from the same table. A correct numeric answer should be accompanied by a plain-language explanation of each denominator.'
        }
      },
      {
        id: 'explanation', title: 'Explaining the denominator', objectiveId: 'probability-explain', materialIds: ['probability-workshop', 'probability-notes'],
        meets: 11, developing: 3, revisit: 1,
        summary: 'Most responses can explain the denominator in words; some rely on the formula alone.',
        criteria: ['Describe what each part of the fraction counts.', 'Translate the result back into the context of the question.'],
        example: '“The denominator counts only the people for whom the condition is true. The numerator counts those people who also have the outcome.”',
        note: 'The response connects the notation to counts. Additional problems would be needed to understand how consistently the student can use that reasoning.',
        followup: {
          title: 'Explain your fraction to a partner', type: 'Discussion',
          prompt: 'Write a conditional probability from the workshop in symbols, as a fraction of counts, and as a sentence. Ask a partner whether all three refer to the same group.',
          instructions: 'Revise the explanation if the reference group is unclear. Keep your original attempt so you can explain what changed.'
        }
      }
    ]
  }
};

const courseFor = api => api.state.courses.find(c => c.id === api.state.selectedCourse);
const safe = api => api.escapeHTML;
const draftId = (courseId, topicId) => `insight-followup-${courseId}-${topicId}`;
const pct = (count, total) => ((count / total) * 100).toFixed(2);

function responseBar(topic, total) {
  return `<div class="insight-response-bar" aria-hidden="true"><span class="evidence-meets" style="width:${pct(topic.meets,total)}%"></span><span class="evidence-developing" style="width:${pct(topic.developing,total)}%"></span><span class="evidence-revisit" style="width:${pct(topic.revisit,total)}%"></span></div>`;
}

export function renderInsights(api) {
  const {icon, state} = api;
  const esc = safe(api), course = courseFor(api), fixture = FIXTURES[course?.id];
  if (!course || !fixture) return `<div class="page-intro"><div><div class="eyebrow">Class insights</div><h1>Notice what needs support.</h1><p>Evidence from the activities you choose to review.</p></div></div><section class="panel empty-state insight-empty">${icon('chart',38)}<h2>No class evidence yet.</h2><p>${course ? `Your course “${esc(course.title)}” does not have a class response set in this preview.` : 'Choose a course to explore its class evidence.'} Publishing an activity does not create responses or results.</p><button class="btn btn-primary" data-insight-action="studio">Open Activity Studio</button></section>`;
  const focus = fixture.topics.find(t => t.id === fixture.focus);
  const missing = fixture.enrolled-fixture.submitted;
  const existing = state.activities.some(a=>a.id===draftId(course.id,focus.id));
  return `<div class="insights-wrap">
    <div class="page-intro"><div><div class="eyebrow">Class insights · ${esc(course.code)}</div><h1>See where learning needs support.</h1><p>A clearer view of the questions to bring back to the classroom.</p></div><span class="badge outline">Illustrative class evidence</span></div>
    <div class="insight-source"><span class="insight-source-icon">${icon('file',20)}</span><div><strong>${esc(fixture.source)}</strong><span>Instructor-reviewed example · one response set</span></div><button class="text-link" data-insight-action="scope">How to read this</button></div>
    <section class="insight-coverage" aria-label="Evidence coverage">
      <div><span class="insight-stat-number">${fixture.enrolled}</span><span class="insight-stat-label">Students in the example class</span></div>
      <div><span class="insight-stat-number">${fixture.submitted}<small> / ${fixture.enrolled}</small></span><span class="insight-stat-label">Submitted this quick check</span></div>
      <div><span class="insight-stat-number">${missing}</span><span class="insight-stat-label">No response in this set</span></div>
      <p>Missing responses tell us nothing yet about understanding.</p>
    </section>
    <div class="insight-main-grid">
      <section class="panel insight-topic-panel">
        <div class="section-heading"><div><h2>The ideas behind the answers</h2><p>Response quality against the stated criteria.</p></div>${icon('leaf',21)}</div>
        <div class="insight-legend" aria-label="Evidence categories"><span><i class="evidence-meets"></i>Meets criteria</span><span><i class="evidence-developing"></i>Partially evidenced</span><span><i class="evidence-revisit"></i>Revisit reasoning</span></div>
        <div class="insight-topic-list">${fixture.topics.map(topic=>`<article class="insight-topic"><div class="insight-topic-heading"><h3>${esc(topic.title)}</h3><span class="insight-topic-count"><strong>${topic.meets}</strong> / ${fixture.submitted} meet criteria</span></div>${responseBar(topic,fixture.submitted)}<p>${esc(topic.summary)}</p><div class="insight-topic-bottom"><span class="insight-count-summary">${topic.meets} meet · ${topic.developing} partial · ${topic.revisit} revisit</span><button class="text-link" data-insight-action="evidence" data-topic="${topic.id}" aria-label="View evidence for ${esc(topic.title)}">View evidence</button></div></article>`).join('')}</div>
        <div class="insight-scope-note">${icon('file',16)}<span>All topic counts use the same ${fixture.submitted} submitted responses. These are example response reviews, not grades or a mastery score.</span></div>
      </section>
      <aside class="insight-aside">
        <section class="insight-action-card"><div class="eyebrow">A teaching opportunity</div><div class="insight-leaf">${icon('leaf',31)}</div><h2>${esc(fixture.attention)}</h2><p>${esc(fixture.attentionText)}</p><div class="insight-focus-stat"><strong>${focus.developing+focus.revisit} of ${fixture.submitted}</strong><span>responses could use a clearer explanation</span></div><button class="btn btn-gold" data-insight-action="followup" data-topic="${focus.id}">${existing?'Open follow-up draft':'Create follow-up activity'}</button><small>A prepared starting point. You review the activity before publishing.</small></section>
        <section class="panel insight-note"><span class="insight-note-icon">${icon('book',20)}</span><h3>Keep the context.</h3><p>${esc(fixture.sourceDescription)}</p><button class="text-link" data-insight-action="scope">View evidence boundaries</button></section>
      </aside>
    </div>
  </div>`;
}

function showScope(api, course, fixture) {
  const esc=safe(api);
  api.openModal(`<div class="eyebrow">Reading class evidence</div><h2>A response is a starting point.</h2><p>This view summarizes one illustrative quick check for ${esc(course.title)}.</p><div class="insight-modal-list"><div><h3>What was reviewed</h3><p>${esc(fixture.sourceDescription)} Every topic uses ${fixture.submitted} submitted responses from an example class of ${fixture.enrolled}.</p></div><div><h3>Where the categories come from</h3><p>“Meets criteria”, “Partially evidenced”, and “Revisit reasoning” are prepared examples of an instructor review. This preview does not grade student work or infer mastery.</p></div><div><h3>What remains unknown</h3><p>The ${fixture.enrolled-fixture.submitted} missing responses are marked as missing evidence. They are not counted as incorrect. A short response also cannot establish a learner’s overall ability.</p></div><div><h3>Which information is included</h3><p>Only the designated class quick check is represented. Private tutor conversations and personal Learning Identity profiles are not part of this view.</p></div></div><div class="insight-example-disclosure">All people, response counts, reviews, and excerpts in this prototype are fictional. Publishing a local draft does not change this evidence set.</div><div class="modal-actions"><button class="btn btn-primary" data-modal-close>Back to class insights</button></div>`);
}

function showTopic(api, course, fixture, topic) {
  const esc=safe(api), exists=api.state.activities.some(a=>a.id===draftId(course.id,topic.id));
  const objective = course.objectives.find(o=>o.id===topic.objectiveId);
  api.openModal(`<div class="eyebrow">Example response evidence</div><h2>${esc(topic.title)}</h2><p>${objective?esc(objective.label):'Review the reasoning against the activity’s criteria.'}</p><div class="insight-evidence-numbers"><span><strong>${topic.meets}</strong>Meet criteria</span><span><strong>${topic.developing}</strong>Partial evidence</span><span><strong>${topic.revisit}</strong>Revisit reasoning</span></div><p class="insight-denominator">${fixture.submitted} responses reviewed · ${fixture.enrolled-fixture.submitted} missing responses excluded</p><div class="insight-modal-section"><h3>What the response should show</h3><ul>${topic.criteria.map(c=>`<li>${esc(c)}</li>`).join('')}</ul></div><div class="insight-modal-section"><h3>A fictional response excerpt</h3><blockquote>${esc(topic.example)}</blockquote><p>${esc(topic.note)}</p></div><div class="insight-example-disclosure">Prepared instructor-review example. This is not a real student’s response or an automated assessment.</div><div class="modal-actions"><button class="btn btn-secondary" data-modal-close>Close</button><button class="btn btn-primary" data-insight-modal-followup>${exists?'Open follow-up draft':'Create follow-up activity'}</button></div>`,root=>root.querySelector('[data-insight-modal-followup]').addEventListener('click',()=>{api.closeModal();createFollowup(api,course,topic);}));
}

function createFollowup(api,course,topic) {
  const id=draftId(course.id,topic.id);
  const existing=api.state.activities.find(a=>a.id===id);
  if(existing) {
    api.state.studioFilter=existing.status;
    api.save();
    api.navigate('studio',id);
    api.toast('Your follow-up is already in Activity Studio.');
    return;
  }
  api.state.activities.push({
    id,courseId:course.id,title:topic.followup.title,type:topic.followup.type,
    objectiveId:topic.objectiveId,materialIds:topic.materialIds.filter(id=>api.state.materials.some(m=>m.id===id)),
    prompt:topic.followup.prompt,instructions:topic.followup.instructions,
    criteria:[...topic.criteria],assistance:course.policy||'guided',status:'draft',reviewed:false,
    updatedAt:new Date().toISOString()
  });
  api.state.studioFilter='draft';
  api.save();
  api.navigate('studio',id);
  api.toast('Follow-up draft created. Review its sources, criteria, and assistance settings.');
}

export function bindInsights(root,api) {
  const course=courseFor(api),fixture=FIXTURES[course?.id];
  root.querySelectorAll('[data-insight-action]').forEach(button=>button.addEventListener('click',()=>{
    const action=button.dataset.insightAction;
    if(action==='studio'){api.navigate('studio');return;}
    if(!course||!fixture)return;
    if(action==='scope'){showScope(api,course,fixture);return;}
    const topic=fixture.topics.find(t=>t.id===button.dataset.topic);
    if(!topic)return;
    if(action==='evidence')showTopic(api,course,fixture,topic);
    if(action==='followup')createFollowup(api,course,topic);
  }));
}
