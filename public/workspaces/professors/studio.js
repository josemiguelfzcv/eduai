const HELP = {
  guided: {label:'Guided practice', description:'Hints, questions, and analogous examples. The student develops the final response.', icon:'message'},
  independent: {label:'Independent attempt', description:'Task instructions and selected course sources remain available. No solution hints during this activity.', icon:'shield'},
  open: {label:'Open exploration', description:'Students may explore explanations and examples, then acknowledge assistance in their response.', icon:'book'}
};

const courseFor = api => api.state.courses.find(c=>c.id===api.state.selectedCourse) || api.state.courses[0];
const activityFor = (api,id) => api.state.activities.find(a=>a.id===id);
const objectiveFor = (api,a) => api.state.courses.find(c=>c.id===a.courseId)?.objectives.find(o=>o.id===a.objectiveId)?.label || 'Objective not yet selected';
const materialList = (api,a) => api.state.materials.filter(m=>(a.materialIds||[]).includes(m.id));
const helpFor = a => HELP[a.assistance] || HELP.guided;
const e = (api,text) => api.escapeHTML(String(text ?? ''));
const now = () => new Date().toISOString();

function activitySummary(api,a) {
  const sources=materialList(api,a),help=helpFor(a);
  return `<div class="studio-meta"><span>${api.icon('target',15)}${e(api,objectiveFor(api,a))}</span><span>${api.icon('file',15)}${sources.length} linked source${sources.length===1?'':'s'}</span><span>${api.icon('message',15)}${e(api,help.label)}</span></div>`;
}

export function renderStudio(api) {
  const course=courseFor(api),activities=api.state.activities.filter(a=>a.courseId===course?.id),filter=api.state.studioFilter||'all';
  const visible=activities.filter(a=>filter==='all'||a.status===filter),drafts=activities.filter(a=>a.status==='draft').length,published=activities.filter(a=>a.status==='published').length;
  return `<div class="page-intro studio-page-intro"><div><div class="eyebrow">Activity studio</div><h1>Make room for real thinking.</h1><p>Shape the question, set the boundaries, and review what students will see.</p></div><button class="btn btn-primary" data-studio-action="new">${api.icon('plus',18)}Create activity</button></div>
    <section class="studio-course-strip"><div class="studio-course-icon">${api.icon('book',23)}</div><div><strong>${e(api,course?.title||'Your course')}</strong><span>${e(api,course?.code||'')} · ${e(api,course?.term||'')}</span></div><div class="studio-strip-count"><strong>${drafts}</strong><span>Draft${drafts===1?'':'s'} to review</span></div><div class="studio-strip-count"><strong>${published}</strong><span>Published in preview</span></div></section>
    <div class="studio-layout"><section class="studio-main"><div class="section-heading"><h2>Your activities</h2><div class="studio-filters" role="group" aria-label="Filter activities">${[['all','All'],['draft','Drafts'],['published','Published']].map(([value,label])=>`<button class="${filter===value?'active':''}" data-studio-action="filter" data-value="${value}" aria-pressed="${filter===value}">${label}</button>`).join('')}</div></div>
    <div class="studio-activity-list">${visible.length?visible.map(a=>`<article class="panel studio-activity"><div class="studio-activity-top"><span class="badge ${a.status==='draft'?'gold':'green'}">${a.status==='draft'?'Awaiting your review':'Published in preview'}</span><span class="studio-type">${e(api,a.type)}</span></div><h3>${e(api,a.title)}</h3><p class="studio-prompt-excerpt">${e(api,a.prompt)}</p>${activitySummary(api,a)}<div class="studio-card-actions"><button class="btn ${a.status==='draft'?'btn-primary':'btn-secondary'} btn-small" data-studio-action="${a.status==='draft'?'review':'preview'}" data-id="${e(api,a.id)}">${api.icon(a.status==='draft'?'check':'eye',16)}${a.status==='draft'?'Review activity':'Student preview'}</button><button class="studio-text-action" data-studio-action="edit" data-id="${e(api,a.id)}">${a.status==='draft'?'Edit draft':'Create edited draft'}</button>${a.status==='draft'?`<button class="studio-text-action" data-studio-action="preview" data-id="${e(api,a.id)}">Preview</button>`:`<button class="studio-text-action studio-withdraw" data-studio-action="withdraw" data-id="${e(api,a.id)}">Unpublish</button>`}</div></article>`).join(''):`<section class="panel empty-state studio-empty">${api.icon('file',35)}<h3>${filter==='all'?'A good question is a good beginning.':'No '+(filter==='draft'?'draft':'published')+' activities yet.'}</h3><p>${filter==='published'?'Review a draft and publish it here when it meets your course standards.':'Create an activity connected to an objective and your course materials.'}</p><button class="btn btn-secondary" data-studio-action="new">Create an activity</button></section>`}</div></section>
    <aside class="studio-aside"><section class="panel studio-support-card"><div class="studio-support-icon">${api.icon('leaf',23)}</div><h2>Your judgment stays central.</h2><p>Every activity is a draft until you review its content, sources, and learning purpose.</p><ol class="studio-process"><li><span>Connect it to an objective</span><small>Give the task a clear learning purpose.</small></li><li><span>Choose the support allowed</span><small>Match assistance to the task.</small></li><li><span>Review before publishing</span><small>See exactly what the student will receive.</small></li></ol></section><section class="studio-help-card"><div class="eyebrow">Assistance by activity</div><h3>Support with intention.</h3>${Object.entries(HELP).map(([key,help])=>`<div class="studio-help-row"><span class="studio-help-dot ${key}"></span><div><strong>${help.label}</strong><p>${help.description}</p></div></div>`).join('')}<p class="studio-scope-note">This preview publishes locally. No real course or student is notified.</p></section></aside></div>`;
}

function editor(api,id) {
  const original=activityFor(api,id),course=original?api.state.courses.find(c=>c.id===original.courseId):courseFor(api);
  if(!course)return;
  const copying=original?.status==='published',activity=original||{title:'',type:'Discussion',objectiveId:course.objectives[0]?.id||'',materialIds:[],prompt:'',instructions:'',criteria:[],assistance:course.policy||'guided'};
  const materials=api.state.materials.filter(m=>m.courseId===course.id),hasSources=activity.materialIds?.length>0;
  api.openModal(`<div class="eyebrow">${e(api,course.code)} · ${copying?'New draft from published activity':'Activity studio'}</div><h2>${original?'Shape this activity.':'Start with a good question.'}</h2><p>${copying?'The published version stays available. Your changes will become a separate draft.':'Connect this activity to your course. You can review everything before publishing.'}</p><form id="studio-editor" class="studio-form"><label for="studio-title">Activity title</label><input id="studio-title" name="title" type="text" required maxlength="140" value="${e(api,activity.title)}" placeholder="e.g. Comparing two model decisions"><div class="studio-form-columns"><div><label for="studio-type">Activity type</label><select id="studio-type" name="type">${['Discussion','Quick check','Assignment'].map(t=>`<option ${activity.type===t?'selected':''}>${t}</option>`).join('')}</select></div><div><label for="studio-objective">Learning objective</label><select id="studio-objective" name="objective" required><option value="">Select an objective</option>${course.objectives.map(o=>`<option value="${e(api,o.id)}" ${activity.objectiveId===o.id?'selected':''}>${e(api,o.label)}</option>`).join('')}</select></div></div>
    <fieldset class="studio-source-field"><legend>Course sources</legend>${materials.length?materials.map(m=>`<label class="studio-check"><input type="checkbox" name="sources" value="${e(api,m.id)}" ${(activity.materialIds||[]).includes(m.id)?'checked':''}><span>${e(api,m.title)}<small>${e(api,m.type)}</small></span></label>`).join(''):'<p class="muted">No course materials have been added yet.</p>'}<label class="studio-check studio-no-source"><input type="checkbox" name="noSource" ${!hasSources&&!!original?'checked':''}><span>This activity does not require a course source.</span></label></fieldset>
    <div class="studio-form-heading"><label for="studio-prompt">Question or task</label><button class="studio-text-action" type="button" data-studio-template>Add a structured starter</button></div><textarea id="studio-prompt" name="prompt" required rows="4" maxlength="6000" placeholder="What should the student think through, explain, or make?">${e(api,activity.prompt)}</textarea><p class="studio-field-note">The starter is a reusable outline, ready for your editing.</p><label for="studio-instructions">Instructions</label><textarea id="studio-instructions" name="instructions" rows="3" maxlength="4000" placeholder="How should students approach and present their response?">${e(api,activity.instructions)}</textarea><label for="studio-criteria">What a thoughtful response should demonstrate</label><textarea id="studio-criteria" name="criteria" required rows="3" maxlength="4000" placeholder="One criterion per line">${e(api,(activity.criteria||[]).join('\n'))}</textarea>
    <fieldset class="studio-assistance-field"><legend>Assistance allowed</legend>${Object.entries(HELP).map(([key,help])=>`<label class="studio-radio"><input type="radio" name="assistance" value="${key}" ${(activity.assistance||'guided')===key?'checked':''}><span><strong>${help.label}</strong><small>${help.description}</small></span></label>`).join('')}</fieldset><p id="studio-editor-error" class="studio-error" role="alert" hidden></p><div class="modal-actions"><button class="btn btn-secondary" type="button" data-modal-close>Cancel</button><button class="btn btn-primary" type="submit">Save draft</button></div></form>`,root=>{
    const form=root.querySelector('#studio-editor');
    form.querySelector('[data-studio-template]').addEventListener('click',()=>{
      const selected=course.objectives.find(o=>o.id===form.elements.objective.value);
      if(!selected){form.elements.objective.focus();return;}
      if(form.elements.prompt.value.trim()){
        api.toast('Your question is already written. Clear it first to add the starter.');return;
      }
      form.elements.prompt.value=`Explore this learning objective: ${selected.label}\n\nExplain your reasoning with a concrete example. Identify one assumption, limitation, or unanswered question.`;
      if(!form.elements.instructions.value.trim())form.elements.instructions.value='Begin with your own explanation. Use the selected sources where relevant, show your reasoning, and identify the support you used.';
      if(!form.elements.criteria.value.trim())form.elements.criteria.value='Explains the central idea accurately\nSupports the explanation with relevant evidence or a worked example\nRecognizes an assumption or limitation';
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      const fd=new FormData(form),materialIds=fd.getAll('sources'),error=form.querySelector('#studio-editor-error');
      const title=String(fd.get('title')||'').trim(),prompt=String(fd.get('prompt')||'').trim(),criteria=String(fd.get('criteria')||'').split('\n').map(s=>s.trim()).filter(Boolean);
      if(!title||!prompt||!criteria.length){error.textContent='Add a title, a question, and at least one response criterion.';error.hidden=false;return;}
      if(!materialIds.length&&!fd.has('noSource')){error.textContent='Select a course source, or confirm that this activity does not require one.';error.hidden=false;return;}
      const updated={id:original&&!copying?original.id:crypto.randomUUID(),courseId:course.id,title,type:String(fd.get('type')),objectiveId:String(fd.get('objective')),materialIds,prompt,instructions:String(fd.get('instructions')||'').trim(),criteria,assistance:String(fd.get('assistance')||'guided'),status:'draft',reviewed:false,updatedAt:now()};
      if(original&&!copying)Object.assign(original,updated);else api.state.activities.unshift(updated);
      api.state.studioFilter='draft';api.save();api.closeModal();api.render();api.toast('Draft saved. Review it when you are ready.');
    });
  });
}

function contentBlock(api,a) {
  const sources=materialList(api,a),help=helpFor(a);
  return `<div class="studio-review-body"><div class="studio-review-objective"><div class="eyebrow">Learning objective</div><p>${e(api,objectiveFor(api,a))}</p></div><section><h3>The task</h3><p class="studio-preserve">${e(api,a.prompt)}</p></section>${a.instructions?`<section><h3>Instructions</h3><p class="studio-preserve">${e(api,a.instructions)}</p></section>`:''}<section><h3>Response criteria</h3><ul class="studio-criteria">${(a.criteria||[]).map(c=>`<li>${api.icon('check',16)}<span>${e(api,c)}</span></li>`).join('')}</ul></section><section><h3>Course sources</h3>${sources.length?`<ul class="studio-source-list">${sources.map(m=>`<li>${api.icon('file',16)}${e(api,m.title)}</li>`).join('')}</ul>`:'<p>No course source required.</p>'}</section><section class="studio-assistance-summary"><strong>${help.label}</strong><p>${help.description}</p></section></div>`;
}

function review(api,id) {
  const a=activityFor(api,id);if(!a)return;
  api.openModal(`<div class="eyebrow">Instructor review · ${e(api,a.type)}</div><h2>${e(api,a.title)}</h2><p>Check the task against your objectives and the evidence students will use.</p>${contentBlock(api,a)}<form id="studio-review-form"><label class="studio-review-check"><input type="checkbox" name="reviewed" required><span>I have reviewed the prompt, sources, criteria, and assistance rules.</span></label><p class="studio-scope-note">Publishing makes this activity available in the student preview only.</p><div class="modal-actions"><button type="button" class="btn btn-secondary" data-modal-close>Keep as draft</button><button type="submit" class="btn btn-primary" id="studio-publish" disabled>Publish in preview</button></div></form>`,root=>{
    const form=root.querySelector('#studio-review-form'),check=form.elements.reviewed,button=root.querySelector('#studio-publish');
    check.addEventListener('change',()=>{button.disabled=!check.checked;});
    form.addEventListener('submit',event=>{event.preventDefault();if(!check.checked)return;a.reviewed=true;a.status='published';a.updatedAt=now();api.state.studioFilter='all';api.save();api.closeModal();api.render();api.toast('Activity published in this preview.');});
  });
}

function withdraw(api,id){
  const a=activityFor(api,id);if(!a)return;
  api.openModal(`<div class="eyebrow">Activity studio</div><h2>Return this activity to draft?</h2><p>“${e(api,a.title)}” will stay in your studio and need another review before it is published again.</p><div class="modal-actions"><button class="btn btn-secondary" data-modal-close>Keep published</button><button class="btn btn-primary" id="studio-confirm-withdraw">Move to draft</button></div>`,root=>root.querySelector('#studio-confirm-withdraw').addEventListener('click',()=>{a.status='draft';a.reviewed=false;a.updatedAt=now();api.save();api.closeModal();api.render();api.toast('Activity returned to draft.');}));
}

export function bindStudio(root,api) {
  root.querySelectorAll('[data-studio-action]').forEach(button=>button.addEventListener('click',()=>{
    const {studioAction:action,id,value}=button.dataset;
    if(action==='new')editor(api);
    else if(action==='edit')editor(api,id);
    else if(action==='review')review(api,id);
    else if(action==='withdraw')withdraw(api,id);
    else if(action==='filter'){api.state.studioFilter=value;api.save();api.render();}
    else if(action==='preview'){api.state.previewActivityId=id;api.save();api.navigate('preview',id);}
  }));
}

export function renderStudentPreview(api) {
  const a=activityFor(api,api.state.previewActivityId),course=a&&api.state.courses.find(c=>c.id===a.courseId);
  if(!a)return `<section class="panel empty-state studio-empty"><h1>Choose an activity to preview.</h1><p>Open an activity in your studio to see its instructions, sources, and assistance rules.</p><button class="btn btn-primary" data-studio-action="back">Open Activity Studio</button></section>`;
  const help=helpFor(a),sources=materialList(api,a),response=api.state.previewResponses?.[a.id]||'';
  return `<div class="studio-preview-banner"><span>${api.icon('eye',18)}Student view · ${a.status==='draft'?'Unpublished draft':'Published in this preview'}</span><button class="studio-text-action" data-studio-action="back">Back to Activity Studio</button></div><div class="page-intro"><div><div class="eyebrow">${e(api,course?.code)} · ${e(api,a.type)}</div><h1>${e(api,a.title)}</h1><p>${e(api,course?.title)}</p></div></div><div class="studio-preview-layout"><section class="panel studio-student-task"><div class="studio-student-objective">${api.icon('target',20)}<span>${e(api,objectiveFor(api,a))}</span></div><h2>A question to think through.</h2><p class="studio-preserve studio-task-question">${e(api,a.prompt)}</p>${a.instructions?`<section class="studio-student-instructions"><h3>How to approach it</h3><p class="studio-preserve">${e(api,a.instructions)}</p></section>`:''}<section class="studio-student-instructions"><h3>What your response should show</h3><ul class="studio-criteria">${(a.criteria||[]).map(c=>`<li>${api.icon('check',16)}<span>${e(api,c)}</span></li>`).join('')}</ul></section><form id="studio-response-form"><label for="studio-response">Your response</label><textarea id="studio-response" name="response" required rows="6" maxlength="10000" placeholder="Start with your own reasoning…">${e(api,response)}</textarea><div class="studio-response-actions"><span id="studio-response-status" class="studio-field-note">${response?'A draft is saved in this browser.':'A space to try the student experience.'}</span><button type="submit" class="btn btn-primary">Save response draft</button></div></form><p class="studio-scope-note">Your test response stays in this browser. It is not submitted or graded.</p></section><aside class="studio-aside"><section class="panel studio-preview-support"><span class="studio-support-icon">${api.icon('message',23)}</span><div class="eyebrow">Support for this activity</div><h2>${help.label}</h2><p>${help.description}</p>${a.assistance==='independent'?`<div class="studio-independent-note">Use the task and its selected course sources to develop your own reasoning.</div>`:`<button class="btn btn-secondary" data-studio-action="hint">${a.assistance==='open'?'Explore a response strategy':'Show a thinking prompt'}</button><div id="studio-hint" class="studio-hint" hidden><strong>Start with the evidence.</strong><p>Identify the claims or quantities in the question. Explain how the source supports your first step, then state one assumption before drawing a conclusion.</p><small>Prepared guidance for this prototype.</small></div>`}</section><section class="panel studio-preview-sources"><h3>Your course sources</h3>${sources.length?sources.map(m=>`<button class="studio-source-button" data-studio-action="source" data-id="${e(api,m.id)}">${api.icon('file',19)}<span>${e(api,m.title)}<small>${e(api,m.type)}</small></span></button>`).join(''):'<p class="muted">No source is required for this activity.</p>'}</section></aside></div>`;
}

export function bindStudentPreview(root,api) {
  root.querySelectorAll('[data-studio-action]').forEach(button=>button.addEventListener('click',()=>{
    const action=button.dataset.studioAction;
    if(action==='back')api.navigate('studio');
    else if(action==='hint'){const hint=root.querySelector('#studio-hint');hint.hidden=false;button.hidden=true;}
    else if(action==='source'){
      const material=api.state.materials.find(m=>m.id===button.dataset.id);if(!material)return;
      api.openModal(`<div class="eyebrow">${e(api,material.type)} · ${e(api,material.origin||'Course material')}</div><h2>${e(api,material.title)}</h2><p class="studio-preserve studio-source-content">${e(api,material.content)}</p><div class="modal-actions"><button class="btn btn-primary" data-modal-close>Back to activity</button></div>`);
    }
  }));
  root.querySelector('#studio-response-form')?.addEventListener('submit',event=>{
    event.preventDefault();const a=activityFor(api,api.state.previewActivityId);if(!a)return;
    const response=event.currentTarget.elements.response.value.trim();if(!response)return;
    api.state.previewResponses||={};api.state.previewResponses[a.id]=response;api.save();root.querySelector('#studio-response-status').textContent='Draft saved in this browser.';api.toast('Response draft saved locally.');
  });
}
