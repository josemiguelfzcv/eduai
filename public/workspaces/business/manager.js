const PEOPLE = [
  { id: 'alex', name: 'Alex Rivera', initials: 'AR', role: 'Sales associate', group: 'New starters', color: 'sage' },
  { id: 'camila', name: 'Camila Torres', initials: 'CT', role: 'Sales associate', group: 'New starters', color: 'sand' },
  { id: 'sam', name: 'Sam Patel', initials: 'SP', role: 'Account executive', group: 'Sales team', color: 'rose' },
  { id: 'maya', name: 'Maya Chen', initials: 'MC', role: 'Account executive', group: 'Sales team', color: 'blue' },
  { id: 'noah', name: 'Noah Williams', initials: 'NW', role: 'Sales associate', group: 'New starters', color: 'sage' },
  { id: 'ines', name: 'Inés Costa', initials: 'IC', role: 'Account executive', group: 'Sales team', color: 'sand' },
];

const EVIDENCE = {
  'camila-foundations': {
    activity: 'A first conversation with a prospective customer',
    circumstance: 'Written scenario · product guide available · no coaching during the activity',
    summary: 'Camila explored the customer’s workflow before recommending a next step. Her explanation of the offer needs one clarification.',
    criteria: [
      { label: 'Understand the need', level: 'Demonstrated', quote: '“Where does the handoff between your teams usually get stuck?”', detail: 'Asked about the customer’s current process before recommending a feature.' },
      { label: 'Explain the offer accurately', level: 'Needs practice', quote: '“It should connect to everything you already use.”', detail: 'Integration support needs to be checked against the approved product guide; it should not be promised broadly.' },
      { label: 'Make a relevant recommendation', level: 'Demonstrated', quote: '“A shared view of ownership could help with the handoffs you described.”', detail: 'Connected the recommendation to a problem the customer had actually identified.' },
      { label: 'Clarify an objection', level: 'Demonstrated', quote: '“Is the concern the time to move, or uncertainty about what would improve?”', detail: 'Checked what was behind the hesitation before responding.' },
      { label: 'Agree a useful next step', level: 'Demonstrated', quote: '“Would it help to walk through one of your real handoffs together?”', detail: 'Suggested a focused demonstration linked to the customer’s workflow.' },
    ],
  },
  'maya-discovery': {
    activity: 'A customer who is comfortable with the current provider',
    circumstance: 'Written scenario · product guide available · no coaching during the activity',
    summary: 'Maya investigated the reason for the customer’s hesitation and tied her recommendation to the answers. She can make the next step more specific.',
    criteria: [
      { label: 'Understand the need', level: 'Demonstrated', quote: '“What works well today, and what still takes more effort than it should?”', detail: 'Explored both the strengths and the limitations of the current approach.' },
      { label: 'Explain the offer accurately', level: 'Demonstrated', quote: '“I can show the shared-workflow feature; we would need to confirm that integration separately.”', detail: 'Distinguished a supported capability from a detail that needed verification.' },
      { label: 'Make a relevant recommendation', level: 'Demonstrated', quote: '“Let’s look at the weekly handoff you said takes the most coordination.”', detail: 'Used the customer’s stated priority to focus the recommendation.' },
      { label: 'Clarify an objection', level: 'Demonstrated', quote: '“What would you need to see to judge whether a change was worthwhile?”', detail: 'Asked for the customer’s decision criteria.' },
      { label: 'Agree a useful next step', level: 'Needs practice', quote: '“I will send some more information.”', detail: 'A more useful next step would identify the information, its purpose, and when to discuss it.' },
    ],
  },
};

export function createManagerState() {
  return {
    assignments: [
      { id: 'alex-foundations', personId: 'alex', programId: 'foundations', completedModules: 2 },
      { id: 'camila-foundations', personId: 'camila', programId: 'foundations', completedModules: 6 },
      { id: 'sam-discovery', personId: 'sam', programId: 'discovery', completedModules: 2 },
      { id: 'maya-discovery', personId: 'maya', programId: 'discovery', completedModules: 4 },
      { id: 'noah-foundations', personId: 'noah', programId: 'foundations', completedModules: 0 },
      { id: 'ines-discovery', personId: 'ines', programId: 'discovery', completedModules: 3 },
      { id: 'alex-discovery', personId: 'alex', programId: 'discovery', completedModules: 0 },
    ],
    drafts: [],
    reviews: { 'maya-discovery': { reviewed: true, note: 'Good evidence of discovery. Practise agreeing a more specific next step.' } },
    filters: { query: '', group: 'all', result: 'all' },
    activity: [],
  };
}

function state(ctx) {
  if (!ctx.state.manager) ctx.state.manager = createManagerState();
  const value = ctx.state.manager;
  value.drafts ||= [];
  value.reviews ||= {};
  value.filters ||= { query: '', group: 'all', result: 'all' };
  value.activity ||= [];
  return value;
}

function programs(ctx) { return [...ctx.programs, ...state(ctx).drafts]; }
function findProgram(ctx, id) { return programs(ctx).find(item => item.id === id); }
function person(id) { return PEOPLE.find(item => item.id === id); }
function esc(ctx, value) { return ctx.escapeHTML(String(value ?? '')); }
function ico(ctx, name, size = 20) { return ctx.icon(name, size); }
function completion(ctx, assignment) {
  const count = findProgram(ctx, assignment.programId)?.modules?.length || 0;
  const learnerProgram = assignment.personId === 'alex'
    ? ctx.programs.find(program => program.id === assignment.programId)
    : null;
  const recorded = learnerProgram
    ? learnerProgram.modules.filter(module => (ctx.state.completedLessons || []).includes(module.id)).length
    : assignment.completedModules || 0;
  const completed = Math.min(count, Math.max(0, recorded));
  return { completed, count, percentage: count ? Math.round(completed / count * 100) : 0 };
}
function reviewStatus(ctx, assignment) {
  if (!EVIDENCE[assignment.id]) return 'Not evaluated';
  return state(ctx).reviews[assignment.id]?.reviewed ? 'Reviewed' : 'Ready for review';
}
function statusBadge(ctx, label) {
  const color = label === 'Reviewed' || label === 'Demonstrated' ? 'green' : label === 'Ready for review' || label === 'Needs practice' ? 'gold' : 'muted';
  return `<span class="badge ${color}">${esc(ctx, label)}</span>`;
}
function avatar(ctx, p) { return `<span class="mgr-avatar ${p.color}" aria-hidden="true">${esc(ctx, p.initials)}</span>`; }
function personCell(ctx, p) { return `<div class="mgr-person">${avatar(ctx, p)}<span><strong>${esc(ctx, p.name)}</strong><small>${esc(ctx, p.role)}</small></span></div>`; }
function progress(ctx, assignment) {
  const result = completion(ctx, assignment);
  return `<div class="mgr-progress"><span><strong>${result.completed}</strong> of ${result.count} modules</span><div class="mgr-track" role="progressbar" aria-label="${esc(ctx, person(assignment.personId)?.name || 'Learner')} program completion" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${result.percentage}"><i style="width:${result.percentage}%"></i></div></div>`;
}
function intro(ctx, eyebrow, title, subtitle, action = '') {
  return `<div class="page-intro mgr-intro"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}
function panelTitle(ctx, title, subtitle = '', button = '') {
  return `<div class="mgr-panel-heading"><div><h2>${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${button}</div>`;
}
function assignmentRows(ctx, assignments, { review = false } = {}) {
  return assignments.map(assignment => {
    const p = person(assignment.personId);
    const program = findProgram(ctx, assignment.programId);
    if (!p || !program) return '';
    const label = reviewStatus(ctx, assignment);
    return `<tr data-person-row data-search="${esc(ctx, `${p.name} ${p.role} ${program.title}`.toLowerCase())}" data-group="${esc(ctx, p.group)}" data-review-status="${esc(ctx, label)}">
      <td>${personCell(ctx, p)}</td><td><span class="mgr-program-name">${esc(ctx, program.title)}</span><small class="mgr-cell-note">${esc(ctx, program.type)}</small></td>
      <td>${progress(ctx, assignment)}</td><td>${statusBadge(ctx, label)}</td>
      <td>${EVIDENCE[assignment.id] ? `<button class="btn btn-ghost mgr-small-btn" data-evidence="${esc(ctx, assignment.id)}">${review ? 'View evidence' : 'Review'}<span class="sr-only"> for ${esc(ctx, p.name)}</span></button>` : `<span class="mgr-cell-note">Awaiting activity</span>`}</td></tr>`;
  }).join('');
}
function assignmentTable(ctx, assignments, options = {}) {
  return `<div class="mgr-table-wrap"><table class="mgr-table"><thead><tr><th scope="col">Team member</th><th scope="col">Program</th><th scope="col">Completion</th><th scope="col">Evidence</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>${assignmentRows(ctx, assignments, options)}</tbody></table><p class="mgr-empty" data-filter-empty hidden>No team members match these filters.</p></div>`;
}

function overview(ctx) {
  const current = state(ctx);
  const assignments = current.assignments;
  const completed = assignments.filter(a => { const c = completion(ctx, a); return c.count && c.completed === c.count; }).length;
  const pending = assignments.filter(a => EVIDENCE[a.id] && !current.reviews[a.id]?.reviewed);
  const learners = new Set(assignments.map(a => a.personId)).size;
  const next = pending[0];
  return `<div class="manager-view">
    ${intro(ctx, 'TEAM WORKSPACE', 'A team that grows together.', 'Turn your company’s knowledge into skills your people can put into practice.', `<button class="btn btn-primary" data-create-program>${ico(ctx, 'plus')}Create program</button>`)}
    <section class="mgr-welcome" aria-label="Team learning overview"><div><span class="mgr-kicker">ASTER SALES ACADEMY</span><h2>Better conversations.<br>Stronger foundations.</h2><p>Guide new starters. Build the skills of your experienced team. See what each person has practised and demonstrated.</p><button class="btn mgr-cream-btn" data-assign-program>Assign a program</button></div>
      <div class="mgr-next-review"><span class="mgr-review-icon">${ico(ctx, 'file', 27)}</span><span class="mgr-kicker">${next ? 'READY FOR YOUR REVIEW' : 'YOUR NEXT STEP'}</span><h3>${next ? `${esc(ctx, person(next.personId).name.split(' ')[0])}’s first conversation` : 'Keep the learning moving'}</h3><p>${next ? 'An example activity with five observable criteria. Read the evidence and leave a useful next step.' : 'Explore your team’s progress and assign the next learning opportunity.'}</p><button class="btn btn-secondary" ${next ? `data-evidence="${esc(ctx, next.id)}"` : 'data-manager-nav="people"'}>${next ? 'Open review' : 'View team'}</button></div></section>
    <div class="mgr-stats" aria-label="Example team statistics"><article><span class="mgr-stat-icon">${ico(ctx, 'users', 23)}</span><div><strong>${learners}</strong><span>People learning</span><small>Across ${new Set(assignments.map(a => a.programId)).size} assigned programs</small></div></article><article><span class="mgr-stat-icon">${ico(ctx, 'book', 23)}</span><div><strong>${completed}<em> / ${assignments.length}</em></strong><span>Learning plans completed</span><small>Completion is tracked separately from evidence</small></div></article><article><span class="mgr-stat-icon">${ico(ctx, 'file', 23)}</span><div><strong>${pending.length}</strong><span>Practice awaiting review</span><small>Ready for a thoughtful next step</small></div></article></div>
    <div class="mgr-overview-grid"><section class="panel mgr-team-panel">${panelTitle(ctx, 'Your team’s learning', 'A clear view of participation and evidence.', '<button class="btn btn-ghost" data-manager-nav="people">View all people</button>')}${assignmentTable(ctx, assignments.slice(0, 4))}<p class="mgr-panel-footnote">${ico(ctx, 'file', 16)}Example people and practice evidence. Private tutor conversations are not shown here.</p></section>
    <section class="panel mgr-program-summary">${panelTitle(ctx, 'Two ways to grow', 'One academy, different starting points.')}<div class="mgr-path"><span class="mgr-path-icon">${ico(ctx, 'book', 25)}</span><span class="eyebrow">ONBOARDING</span><h3>Build the foundations</h3><p>Give every new starter a guided introduction to your offer and your customers.</p><div class="mgr-path-foot"><span>${assignments.filter(a => findProgram(ctx, a.programId)?.type === 'Onboarding').length} assignments</span><button class="btn btn-ghost" data-assign-program="foundations">Assign</button></div></div><div class="mgr-path"><span class="mgr-path-icon">${ico(ctx, 'target', 25)}</span><span class="eyebrow">SKILL DEVELOPMENT</span><h3>Go further, together</h3><p>Practise discovery, clarify objections, and make recommendations that fit.</p><div class="mgr-path-foot"><span>${assignments.filter(a => findProgram(ctx, a.programId)?.type === 'Skill development').length} assignments</span><button class="btn btn-ghost" data-assign-program="discovery">Assign</button></div></div></section></div>
  </div>`;
}

function programView(ctx) {
  const list = programs(ctx);
  return `<div class="manager-view">${intro(ctx, 'LEARNING PROGRAMS', 'Build a path to capability.', 'Create, review, and assign learning around the tasks your team needs to do.', `<button class="btn btn-primary" data-create-program>${ico(ctx, 'plus')}Create program</button>`)}<div class="mgr-program-grid">${list.map(program => {
    const isDraft = program.status === 'draft';
    const count = state(ctx).assignments.filter(a => a.programId === program.id).length;
    return `<article class="panel mgr-program-card"><div class="mgr-program-card-top ${program.type === 'Onboarding' ? 'onboarding' : 'development'}"><span class="mgr-program-mark">${ico(ctx, program.type === 'Onboarding' ? 'book' : 'target', 45)}</span><span class="badge ${isDraft ? 'gold' : 'green'}">${isDraft ? 'Draft' : 'Published'}</span></div><div class="mgr-program-card-body"><p class="eyebrow">${esc(ctx, program.type)}</p><h2>${esc(ctx, program.title)}</h2><p>${esc(ctx, program.description || program.skill)}</p><div class="mgr-program-meta"><span>${ico(ctx, 'book', 17)}${program.modules?.length || 0} modules</span><span>${ico(ctx, 'users', 17)}${count} assigned</span></div><div class="mgr-program-actions">${isDraft ? `<button class="btn btn-primary" data-review-draft="${esc(ctx, program.id)}">Review draft</button>` : `<button class="btn btn-primary" data-assign-program="${esc(ctx, program.id)}">Assign program</button>`}<button class="btn btn-ghost" data-program-details="${esc(ctx, program.id)}">View outline</button></div></div></article>`;
  }).join('')}</div><div class="mgr-inline-note">${ico(ctx, 'file', 20)}<p><strong>Review before publishing.</strong> New programs start as local drafts. Check the objective, outline, and source material before making them available in this demo.</p></div></div>`;
}

function peopleView(ctx) {
  return `<div class="manager-view">${intro(ctx, 'PEOPLE & TEAMS', 'Make room for everyone to grow.', 'Assign the right program and follow each person’s next step.', '<button class="btn btn-primary" data-assign-program>Assign a program</button>')}<section class="panel"><div class="mgr-toolbar"><label class="mgr-search">${ico(ctx, 'search', 20)}<span class="sr-only">Search people or programs</span><input type="search" data-people-search placeholder="Search people or programs" value="${esc(ctx, state(ctx).filters.query)}"></label><label class="mgr-filter-label"><span>Team</span><select data-people-group><option value="all">All people</option><option value="New starters" ${state(ctx).filters.group === 'New starters' ? 'selected' : ''}>New starters</option><option value="Sales team" ${state(ctx).filters.group === 'Sales team' ? 'selected' : ''}>Sales team</option></select></label></div>${assignmentTable(ctx, state(ctx).assignments)}<p class="mgr-panel-footnote">${ico(ctx, 'users', 17)}${PEOPLE.length} example team members · assignments stay in this browser.</p></section></div>`;
}

function resultsView(ctx) {
  const count = state(ctx).assignments.filter(a => EVIDENCE[a.id]).length;
  return `<div class="manager-view">${intro(ctx, 'LEARNING RESULTS', 'Look at the evidence.', 'Understand what someone completed, what they demonstrated, and what to practise next.')}<div class="mgr-results-explainer"><div>${ico(ctx, 'book', 24)}<span><strong>Completion</strong><p>Which learning activities have been finished.</p></span></div><div>${ico(ctx, 'file', 24)}<span><strong>Evidence</strong><p>What a person demonstrated in a specific activity.</p></span></div></div><section class="panel">${panelTitle(ctx, 'Practice and review', `${count} example activities with evidence available.`, `<label class="mgr-filter-label"><span class="sr-only">Filter results</span><select data-results-filter><option value="all">All results</option><option value="Ready for review" ${state(ctx).filters.result === 'Ready for review' ? 'selected' : ''}>Ready for review</option><option value="Reviewed" ${state(ctx).filters.result === 'Reviewed' ? 'selected' : ''}>Reviewed</option><option value="Not evaluated" ${state(ctx).filters.result === 'Not evaluated' ? 'selected' : ''}>Not evaluated</option></select></label>`)}${assignmentTable(ctx, state(ctx).assignments, { review: true })}<p class="mgr-panel-footnote">A missing evaluation means “Not evaluated.” It is not a negative assessment of someone’s ability.</p></section></div>`;
}

function knowledgeView(ctx) {
  return `<div class="manager-view">${intro(ctx, 'KNOWLEDGE BASE', 'The knowledge behind the learning.', 'A small, reviewed collection of example materials for the Aster sales academy.')}<section class="panel mgr-resource-panel">${panelTitle(ctx, 'Approved example materials', 'These sources define what the demonstration teaches.')}<div class="mgr-resource-list">${ctx.resources.map(resource => `<article><span class="mgr-resource-icon">${ico(ctx, 'file', 26)}</span><div><span class="eyebrow">${esc(ctx, resource.type || 'Reference')}</span><h3>${esc(ctx, resource.title)}</h3><p>${esc(ctx, resource.updated || 'Example content · reviewed for this demo')}</p></div><button class="btn btn-secondary" data-open-resource="${esc(ctx, resource.id)}">Open material</button></article>`).join('')}</div></section><div class="mgr-inline-note">${ico(ctx, 'book', 20)}<p><strong>Materials are part of the program.</strong> Each activity should teach from approved information. These documents describe a fictional company and are supplied as demo content.</p></div></div>`;
}

export function renderManager(view, ctx) {
  state(ctx);
  return ({ overview, programs: programView, people: peopleView, results: resultsView, knowledge: knowledgeView }[view] || overview)(ctx);
}

function modal(ctx, html, callback) {
  ctx.openModal(`<div class="mgr-modal-content">${html}</div>`, root => callback?.(root?.querySelector ? root : document));
}
function addActivity(ctx, message) {
  state(ctx).activity.unshift({ message, at: new Date().toISOString() });
  state(ctx).activity = state(ctx).activity.slice(0, 12);
}
function uniqueId(prefix) { return `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`; }

function assignDialog(ctx, initialProgram = 'foundations', initialPerson = '') {
  const available = programs(ctx).filter(program => program.status !== 'draft');
  const defaultId = available.some(program => program.id === initialProgram) ? initialProgram : available[0]?.id;
  modal(ctx, `<p class="eyebrow">PEOPLE & TEAMS</p><h2>Assign a program</h2><p>Choose a learning path and the people who should take it. This changes the example academy in this browser.</p><form id="mgr-assign-form"><label class="mgr-field"><span>Program</span><select name="program">${available.map(program => `<option value="${esc(ctx, program.id)}" ${program.id === defaultId ? 'selected' : ''}>${esc(ctx, program.title)}</option>`).join('')}</select></label><fieldset class="mgr-people-picker"><legend>Team members</legend>${PEOPLE.map(p => `<label><input type="checkbox" name="people" value="${p.id}" ${p.id === initialPerson ? 'checked' : ''}>${avatar(ctx, p)}<span><strong>${esc(ctx, p.name)}</strong><small>${esc(ctx, p.group)}</small></span><span class="mgr-assigned-note" data-assigned-note="${p.id}" hidden>Assigned</span></label>`).join('')}</fieldset><p class="mgr-form-error" role="alert" hidden></p><div class="mgr-modal-actions"><button type="button" class="btn btn-secondary" data-cancel>Cancel</button><button class="btn btn-primary" type="submit">Assign program</button></div></form>`, root => {
    const form = root.querySelector('#mgr-assign-form');
    const updateAvailability = () => {
      const programId = form.elements.program.value;
      form.querySelectorAll('input[name="people"]').forEach(input => {
        const assigned = state(ctx).assignments.some(a => a.personId === input.value && a.programId === programId);
        input.disabled = assigned;
        if (assigned) input.checked = false;
        form.querySelector(`[data-assigned-note="${input.value}"]`).hidden = !assigned;
      });
    };
    updateAvailability();
    form.elements.program.addEventListener('change', updateAvailability);
    form.querySelector('[data-cancel]').addEventListener('click', ctx.closeModal);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const chosen = [...form.querySelectorAll('input[name="people"]:checked:not(:disabled)')].map(input => input.value);
      const error = form.querySelector('.mgr-form-error');
      if (!chosen.length) { error.textContent = 'Select at least one person who has not already been assigned this program.'; error.hidden = false; return; }
      const programId = form.elements.program.value;
      for (const personId of chosen) {
        if (!state(ctx).assignments.some(a => a.personId === personId && a.programId === programId)) state(ctx).assignments.push({ id: uniqueId('assignment'), personId, programId, completedModules: 0 });
      }
      addActivity(ctx, `${findProgram(ctx, programId).title} assigned to ${chosen.length} ${chosen.length === 1 ? 'person' : 'people'}.`);
      ctx.save(); ctx.closeModal(); ctx.render(); ctx.toast(`Program assigned to ${chosen.length} ${chosen.length === 1 ? 'person' : 'people'} in this demo.`);
    });
  });
}

function createProgramDialog(ctx) {
  modal(ctx, `<p class="eyebrow">PROGRAM BUILDER</p><h2>Create a learning program</h2><p>Start with the task your team should be able to do. Save an outline, then review it before publishing.</p><form id="mgr-create-form"><label class="mgr-field"><span>Program title</span><input name="title" required maxlength="80" placeholder="For example, A better follow-up conversation"></label><label class="mgr-field"><span>Purpose</span><select name="type"><option>Skill development</option><option>Onboarding</option></select></label><label class="mgr-field"><span>Learning objective</span><textarea name="skill" required maxlength="500" rows="2" placeholder="What should someone be able to do after this program?"></textarea></label><label class="mgr-field"><span>Source material or approved guidance</span><textarea name="material" required maxlength="2000" rows="4" placeholder="Add the guidance the program should teach. Use fictional information for this demo."></textarea></label><p class="mgr-form-note">This creates a local program outline. No documents are uploaded and no AI service is called.</p><p class="mgr-form-error" role="alert" hidden></p><div class="mgr-modal-actions"><button type="button" class="btn btn-secondary" data-cancel>Cancel</button><button class="btn btn-primary" type="submit">Save draft</button></div></form>`, root => {
    const form = root.querySelector('#mgr-create-form');
    form.querySelector('[data-cancel]').addEventListener('click', ctx.closeModal);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const title = form.elements.title.value.trim();
      const skill = form.elements.skill.value.trim();
      const material = form.elements.material.value.trim();
      if (!title || !skill || !material) { const error = form.querySelector('.mgr-form-error'); error.textContent = 'Add a title, objective, and source guidance to save the draft.'; error.hidden = false; return; }
      const id = uniqueId('program');
      state(ctx).drafts.push({ id, title, type: form.elements.type.value, skill, description: skill, material, status: 'draft', modules: [
        { id: `${id}-learn`, title: 'Understand the approach', kind: 'Lesson' },
        { id: `${id}-practise`, title: 'Practise with a guided case', kind: 'Practice' },
        { id: `${id}-demonstrate`, title: 'Demonstrate in a new situation', kind: 'Assessment' },
      ] });
      addActivity(ctx, `Created the draft “${title}”.`); ctx.save(); ctx.closeModal(); ctx.navigate('programs'); ctx.toast('Draft saved. Review its outline before publishing.');
    });
  });
}

function programDetails(ctx, id, review = false) {
  const program = findProgram(ctx, id);
  if (!program) return;
  const isDraft = program.status === 'draft';
  modal(ctx, `<p class="eyebrow">${esc(ctx, program.type)}${isDraft ? ' · DRAFT' : ''}</p><h2>${esc(ctx, program.title)}</h2><p>${esc(ctx, program.description || program.skill)}</p><h3>Learning outline</h3><ol class="mgr-outline">${program.modules.map(module => `<li><span class="mgr-outline-icon">${ico(ctx, module.kind?.toLowerCase() === 'practice' ? 'target' : 'book', 20)}</span><span><strong>${esc(ctx, module.title)}</strong><small>${esc(ctx, module.kind || 'Learning activity')}</small></span></li>`).join('')}</ol>${program.material ? `<h3>Source guidance</h3><div class="mgr-source-copy">${esc(ctx, program.material).replace(/\n/g, '<br>')}</div>` : '<p class="mgr-form-note">The published example program uses the materials in Knowledge Base.</p>'}${isDraft && review ? `<form id="mgr-publish-form"><label class="mgr-review-check"><input type="checkbox" name="approved" required><span>I reviewed this example program’s objective, outline, and source guidance.</span></label><p class="mgr-form-note">Publishing makes this outline assignable in the demonstration. Detailed teaching content is not generated by this builder.</p><div class="mgr-modal-actions"><button type="button" class="btn btn-secondary" data-cancel>Keep as draft</button><button type="submit" class="btn btn-primary">Publish example program</button></div></form>` : `<div class="mgr-modal-actions"><button class="btn btn-secondary" data-cancel>Close</button>${isDraft ? `<button class="btn btn-primary" data-review-next>Review draft</button>` : `<button class="btn btn-primary" data-assign-next>Assign program</button>`}</div>`}`, root => {
    root.querySelector('[data-cancel]')?.addEventListener('click', ctx.closeModal);
    root.querySelector('[data-review-next]')?.addEventListener('click', () => programDetails(ctx, id, true));
    root.querySelector('[data-assign-next]')?.addEventListener('click', () => assignDialog(ctx, id));
    root.querySelector('#mgr-publish-form')?.addEventListener('submit', event => {
      event.preventDefault();
      if (!event.target.elements.approved.checked) return;
      program.status = 'published'; addActivity(ctx, `Published the example program “${program.title}”.`); ctx.save(); ctx.closeModal(); ctx.render(); ctx.toast('Example program published and available to assign.');
    });
  });
}

function evidenceDialog(ctx, assignmentId) {
  const assignment = state(ctx).assignments.find(a => a.id === assignmentId);
  const evidence = EVIDENCE[assignmentId];
  if (!assignment || !evidence) return;
  const p = person(assignment.personId);
  const prior = state(ctx).reviews[assignmentId];
  modal(ctx, `<p class="eyebrow">EXAMPLE PRACTICE EVIDENCE</p><div class="mgr-evidence-person">${personCell(ctx, p)}${statusBadge(ctx, reviewStatus(ctx, assignment))}</div><h2>${esc(ctx, evidence.activity)}</h2><p class="mgr-evidence-context">${esc(ctx, evidence.circumstance)}</p><p>${esc(ctx, evidence.summary)}</p><div class="mgr-evidence-criteria">${evidence.criteria.map(criterion => `<article><div><h3>${esc(ctx, criterion.label)}</h3>${statusBadge(ctx, criterion.level)}</div><blockquote>${esc(ctx, criterion.quote)}</blockquote><p>${esc(ctx, criterion.detail)}</p></article>`).join('')}</div><form id="mgr-review-form"><label class="mgr-field"><span>Your review and suggested next step</span><textarea name="note" rows="3" maxlength="1500" placeholder="Add a useful next step for this example learner.">${esc(ctx, prior?.note || '')}</textarea></label><p class="mgr-form-note">This is scripted example evidence. Saving records your review locally; it sends no message to an employee.</p><div class="mgr-modal-actions"><button class="btn btn-secondary" type="button" data-follow-up>Assign follow-up</button><button class="btn btn-primary" type="submit">Save review</button></div></form>`, root => {
    root.querySelector('[data-follow-up]').addEventListener('click', () => assignDialog(ctx, assignment.programId === 'foundations' ? 'discovery' : 'foundations', p.id));
    const form = root.querySelector('#mgr-review-form');
    form.addEventListener('submit', event => {
      event.preventDefault(); state(ctx).reviews[assignmentId] = { reviewed: true, note: form.elements.note.value.trim() }; addActivity(ctx, `Reviewed ${p.name}’s example activity.`); ctx.save(); ctx.closeModal(); ctx.render(); ctx.toast('Review saved in this demo.');
    });
  });
}

function resourceDialog(ctx, id) {
  const resource = ctx.resources.find(item => item.id === id);
  if (!resource) return;
  const renderContent = value => {
    if (typeof value === 'string') return `<p>${esc(ctx, value).replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
    if (Array.isArray(value)) return value.map(item => typeof item === 'string' ? `<p>${esc(ctx, item)}</p>` : `<h3>${esc(ctx, item.title || item.heading || '')}</h3>${renderContent(item.body || item.content || item.text || '')}`).join('');
    if (value && typeof value === 'object') return Object.entries(value).map(([key, content]) => `<h3>${esc(ctx, key)}</h3>${renderContent(content)}`).join('');
    return '';
  };
  modal(ctx, `<p class="eyebrow">APPROVED EXAMPLE MATERIAL</p><h2>${esc(ctx, resource.title)}</h2><div class="mgr-resource-copy">${renderContent(resource.content)}</div><div class="mgr-modal-actions"><button class="btn btn-secondary" data-cancel>Close material</button></div>`, root => root.querySelector('[data-cancel]').addEventListener('click', ctx.closeModal));
}

export function bindManager(root, ctx) {
  root.querySelectorAll('[data-manager-nav]').forEach(button => button.addEventListener('click', () => ctx.navigate(button.dataset.managerNav)));
  root.querySelectorAll('[data-assign-program]').forEach(button => button.addEventListener('click', () => assignDialog(ctx, button.dataset.assignProgram || 'foundations')));
  root.querySelectorAll('[data-create-program]').forEach(button => button.addEventListener('click', () => createProgramDialog(ctx)));
  root.querySelectorAll('[data-program-details]').forEach(button => button.addEventListener('click', () => programDetails(ctx, button.dataset.programDetails)));
  root.querySelectorAll('[data-review-draft]').forEach(button => button.addEventListener('click', () => programDetails(ctx, button.dataset.reviewDraft, true)));
  root.querySelectorAll('[data-evidence]').forEach(button => button.addEventListener('click', () => evidenceDialog(ctx, button.dataset.evidence)));
  root.querySelectorAll('[data-open-resource]').forEach(button => button.addEventListener('click', () => resourceDialog(ctx, button.dataset.openResource)));
  const search = root.querySelector('[data-people-search]');
  const group = root.querySelector('[data-people-group]');
  const result = root.querySelector('[data-results-filter]');
  const applyFilters = () => {
    const query = search?.value.trim().toLowerCase() || '';
    const groupValue = group?.value || 'all';
    const resultValue = result?.value || 'all';
    let visible = 0;
    root.querySelectorAll('[data-person-row]').forEach(row => {
      row.hidden = !row.dataset.search.includes(query) || (groupValue !== 'all' && row.dataset.group !== groupValue) || (resultValue !== 'all' && row.dataset.reviewStatus !== resultValue);
      if (!row.hidden) visible++;
    });
    const empty = root.querySelector('[data-filter-empty]');
    if (empty) empty.hidden = visible > 0;
    if (search) state(ctx).filters.query = search.value;
    if (group) state(ctx).filters.group = group.value;
    if (result) state(ctx).filters.result = result.value;
    ctx.save();
  };
  search?.addEventListener('input', applyFilters);
  group?.addEventListener('change', applyFilters);
  result?.addEventListener('change', applyFilters);
  if (search || group || result) applyFilters();
}
