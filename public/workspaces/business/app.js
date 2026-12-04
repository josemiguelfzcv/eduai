import { COMPANY, PROGRAMS, RESOURCES, SCENARIO, SKILLS } from './data.js';
import { createManagerState, renderManager, bindManager } from './manager.js';

const STORAGE_KEY = 'lyceo-business-sales-demo-v1';
const app = document.getElementById('app');
const esc = (value = '') => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const paths = {
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  book:'<path d="M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1z"/><path d="M12 5v15"/>',
  chart:'<path d="M4 20h17M5 16V9h3v7M11 16V4h3v12M17 16v-6h3v6"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M21 20v-3a6 6 0 0 0-4-5"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  file:'<path d="M14 2H5v20h14V7zM14 2v5h5M8 12h8M8 16h6"/>',
  play:'<path d="m9 5 11 7-11 7z"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="currentColor" stroke="none"/><circle cx="16" cy="17" r="3" fill="currentColor" stroke="none"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  sparkles:'<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4zM20 2v4M18 4h4"/>',
  briefcase:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12c6 3 12 3 18 0M10 13h4v3h-4z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  message:'<path d="M21 15a3 3 0 0 1-3 3H9l-6 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3zM7 8h10M7 12h7"/>',
  leaf:'<path d="M20 3C9 2 2 7 5 15c8 6 16-2 15-12zM3 21 16 8M9 15v-5M12 12h5"/>',
  temple:'<path d="m3 8 9-5 9 5zM3 21h18M4 18h16M6 9v8M10 9v8M14 9v8M18 9v8"/>',
  mountain:'<path d="m2 20 8-16 4 8 3-5 5 13zM7 10l3 2 2-2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.1"/>',
  shield:'<path d="m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6zM8 12l3 3 5-6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18"/>',
  trophy:'<path d="M8 3h8v8a4 4 0 0 1-8 0zM8 5H4v3a4 4 0 0 0 4 4M16 5h4v3a4 4 0 0 1-4 4M12 15v5M8 21h8"/>',
};
function icon(name, size = 20) { return `<span class="icon" aria-hidden="true"><svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.book}</svg></span>`; }
function laurel() { return '<svg class="brand-mark" width="36" height="51" viewBox="0 0 36 51" fill="none" aria-hidden="true"><path d="M30 48C7 41 3 22 21 3" stroke="currentColor" stroke-width="1.2"/><g fill="currentColor"><ellipse cx="17" cy="8" rx="2.6" ry="6" transform="rotate(25 17 8)"/><ellipse cx="11" cy="16" rx="2.6" ry="6" transform="rotate(-10 11 16)"/><ellipse cx="8" cy="25" rx="2.8" ry="6" transform="rotate(-30 8 25)"/><ellipse cx="10" cy="34" rx="2.8" ry="6" transform="rotate(-45 10 34)"/><ellipse cx="17" cy="42" rx="2.8" ry="6" transform="rotate(-60 17 42)"/><ellipse cx="21" cy="14" rx="2.5" ry="6" transform="rotate(58 21 14)"/><ellipse cx="17" cy="23" rx="2.5" ry="6" transform="rotate(65 17 23)"/><ellipse cx="19" cy="32" rx="2.7" ry="6" transform="rotate(60 19 32)"/><ellipse cx="25" cy="39" rx="2.5" ry="5" transform="rotate(50 25 39)"/></g></svg>'; }
function freshState() { return {version:1, completedLessons:['foundation-1','foundation-2'], answers:{}, practice:{started:false,attempted:false,step:0,picks:[],context:null,saved:false}, history:[], manager:createManagerState()}; }
let state = freshState();
try { const cached = JSON.parse(localStorage.getItem(STORAGE_KEY)); if(cached?.version === 1 && Array.isArray(cached.completedLessons) && cached.manager) state = {...freshState(),...cached}; } catch {}
state.practice.attempted ??= state.practice.started || state.practice.picks.length > 0;
if(!state.manager.assignments.some(a=>a.personId==='alex'&&a.programId==='discovery'))state.manager.assignments.push({id:'alex-discovery',personId:'alex',programId:'discovery',completedModules:0});
let route = {role:'employee',view:'academy',params:[]};
let programFilter = 'All programs';
let lastFocus = null;
let toastTimer;
function save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { toast('Your browser could not save this demo. You can still explore this session.'); } }
function toast(message) { const node=document.getElementById('toast');node.textContent=message;node.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('show'),4000); }
function goHash(role, view, params=[]) { const parts=Array.isArray(params)?params:params ? [params] : []; return `#${role}/${view}${parts.length?'/'+parts.map(encodeURIComponent).join('/'):''}`; }
function navigate(view, params=[]) { const next=goHash(route.role,view,params);if(location.hash===next){readRoute();render();window.scrollTo({top:0});}else location.hash=next; }
function readRoute() {
  const parts=location.hash.replace(/^#\/?/,'').split('/').map(part=>{try{return decodeURIComponent(part)}catch{return part}});
  const role=parts[0]==='manager'?'manager':'employee';
  const allowed=role==='manager'?['overview','programs','people','results','knowledge']:['academy','programs','program','lesson','practice','result','progress'];
  route={role,view:allowed.includes(parts[1])?parts[1]:(role==='manager'?'overview':'academy'),params:parts.slice(2)};
}
function goButton(view,label,className='btn btn-primary',params=[],symbol='') { return `<a href="${goHash(route.role,view,params)}" class="${className}">${symbol?icon(symbol,16):''}${label}</a>`; }
function completed(program) { return program.modules.filter(m=>state.completedLessons.includes(m.id)).length; }
function nextModule(program) { return program.modules.find(m=>!state.completedLessons.includes(m.id)) || program.modules[0]; }
function progress(program) { const done=completed(program);return `<div class="progress-wrap"><div class="progress-track" role="progressbar" aria-label="${esc(program.title)} completion" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${program.modules.length}"><div class="progress-fill" style="width:${done/program.modules.length*100}%"></div></div><span class="progress-label">${done} of ${program.modules.length} modules</span></div>`; }
function skillName(id) { return SKILLS.find(s=>s.id===id)?.label || id; }
function assignedOutlines() { return (state.manager.drafts||[]).filter(p=>p.status==='published'&&state.manager.assignments.some(a=>a.personId==='alex'&&a.programId===p.id)); }
function outlineCard(p) { return `<article class="panel catalog-card"><div class="flex"><span class="badge green">${esc(p.type)}</span><span class="badge outline">Program outline</span></div><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p><p class="small muted">Assigned by your manager. Detailed learning material is being prepared.</p>${goButton('program','View your outline','btn btn-secondary',[p.id])}</article>`; }
function selectedOptions(picks = state.practice.picks) { return SCENARIO.steps.map((s,i)=>s.options.find(o=>o.id===picks[i])).filter(Boolean); }
function context() { return {state,programs:PROGRAMS,resources:RESOURCES,icon,escapeHTML:esc,navigate,toast,save,render,openModal,closeModal}; }

function shell(content) {
  const manager=route.role==='manager';
  const nav=manager?[['overview','Team overview','chart'],['programs','Programs','book'],['people','People & teams','users'],['results','Learning results','target'],['knowledge','Knowledge base','file']]:[['academy','My Academy','home'],['programs','My Programs','book'],['practice','Practice','message'],['progress','My Progress','chart']];
  const active=['program','lesson'].includes(route.view)?'programs':route.view==='result'?'practice':route.view;
  return `<aside class="sidebar" id="sidebar" aria-label="Main navigation">
    <a class="brand" href="${goHash(route.role,manager?'overview':'academy')}" aria-label="Lyceo Business home">${laurel()}<div><span class="brand-word">Lyceo</span><span class="brand-sub">BUSINESS</span></div></a>
    <button class="workspace-card" data-action="workspace"><span class="company-mark">A</span><span><strong>Aster</strong><small>Sales workspace</small></span><span class="spacer"></span>${icon('settings',15)}</button>
    <nav class="sidebar-nav"><a class="nav-item" href="/">Lyceo home</a>${nav.map(([view,label,symbol])=>`<a class="nav-item ${active===view?'active':''}" href="${goHash(route.role,view)}" ${active===view?'aria-current="page"':''}>${icon(symbol,19)}<span>${label}</span>${view==='programs'?`<span class="nav-count">${PROGRAMS.length+(manager?(state.manager.drafts||[]).length:assignedOutlines().length)}</span>`:''}</a>`).join('')}</nav>
    <div class="sidebar-rule"></div>
    <div class="sidebar-section"><div class="eyebrow">${manager?'Your team':'Your learning paths'}</div>${manager?`<a class="sidebar-program" href="#manager/people">${icon('users',16)}<span>Sales team<br><span class="tiny" style="color:#96b096">Growing together</span></span></a><a class="sidebar-program" href="#manager/programs">${icon('plus',16)}<span>Create your next program</span></a>`:PROGRAMS.map(p=>`<a class="sidebar-program" href="#employee/program/${p.id}">${icon(p.id==='foundations'?'temple':'mountain',16)}<span>${p.title}</span></a>`).join('')}</div>
    <div class="sidebar-art"><img src="/images/lyceo/identity/temple.webp" alt="" width="255" height="385"></div><div class="sidebar-bottom"><span>A place to grow.</span>${icon('leaf',13)}</div>
  </aside><div class="sidebar-mobile-backdrop" id="mobile-backdrop"></div>
  <div class="app-main"><header class="topbar"><button class="icon-button mobile-menu" data-action="menu" aria-label="Open navigation" aria-expanded="false">${icon('menu',22)}</button><div class="breadcrumb"><strong>Lyceo Business</strong><span>/</span><span>${manager?'Team workspace':'Sales Academy'}</span></div><div class="topbar-tools"><span class="demo-badge">Interactive preview</span><div class="role-switch" aria-label="Preview role"><button data-role="employee" class="${!manager?'active':''}" aria-pressed="${!manager}">Employee</button><button data-role="manager" class="${manager?'active':''}" aria-pressed="${manager}">Manager</button></div><button class="icon-button" data-action="search" aria-label="Search programs and resources">${icon('search',20)}</button><button class="avatar ${manager?'gold':''}" data-action="profile" aria-label="View example profile">${manager?'JL':'AR'}</button></div></header>
  <main class="page reveal-in" id="main-content" tabindex="-1">${content}<footer class="page-footer"><span>${icon('leaf',14)}Learning that grows with you.</span><span>Example company & learning records <button data-action="about">About this preview</button></span></footer></main></div>`;
}

function programCard(p) { return `<article class="panel program-card"><div class="program-symbol ${p.id==='foundations'?'gold':''}">${icon(p.id==='foundations'?'temple':'mountain',40)}</div><div class="program-card-content"><div class="program-card-top"><span class="badge ${p.id==='foundations'?'gold':'green'}">${p.type}</span><span class="tiny muted">${p.duration}</span></div><h3>${p.title}</h3><p>${p.id==='foundations'?'The foundations of a thoughtful first conversation.':'Go beyond the first answer. Find what matters.'}</p>${progress(p)}</div><span class="card-open">${icon('chevron',20)}</span><a class="card-hit" href="#employee/program/${p.id}" aria-label="Open ${esc(p.title)}"></a></article>`; }

function academy() {
  const p=PROGRAMS[0], next=nextModule(p), total=state.completedLessons.length;
  return `<div class="page-intro"><div><div class="eyebrow">Your Sales Academy</div><h1>Build confidence. Grow together.</h1><p>Welcome back, Alex. Every good conversation starts with understanding.</p></div><span class="page-note muted">${icon('calendar',15)} Your first learning path</span></div>
  <section class="academy-hero" aria-label="Continue your learning"><div class="hero-copy"><div class="eyebrow">${icon('leaf',15)} Your next step</div><h2>${completed(p)===p.modules.length?'Put your learning<br>into practice.':'Understand the customer.<br>Then make a difference.'}</h2><p>${esc(next.title)} — learn to ask better questions and listen for what matters.</p><div class="hero-actions">${goButton('lesson','Continue learning','btn btn-gold',[p.id,next.id],'play')}<span class="hero-meta">${icon('clock',14)} ${next.minutes} min · Sales Foundations</span></div></div><div class="hero-art" role="img" aria-label="Sunlit stone colonnade and olive trees"><div class="hero-art-label">${icon('temple',15)} A foundation for your next chapter</div></div></section>
  <section class="stats-row" aria-label="Your learning snapshot"><div class="stat"><div class="stat-icon">${icon('book',19)}</div><div><div class="stat-label">Active programs</div><div class="stat-number">${PROGRAMS.filter(p=>completed(p)<p.modules.length).length}<span class="stat-sub">learning paths</span></div></div></div><div class="stat"><div class="stat-icon">${icon('check',20)}</div><div><div class="stat-label">Modules completed</div><div class="stat-number">${total}<span class="stat-sub">of ${PROGRAMS.reduce((n,p)=>n+p.modules.length,0)}</span></div></div></div><div class="stat"><div class="stat-icon">${icon('message',19)}</div><div><div class="stat-label">Practice sessions</div><div class="stat-number">${state.history.length}<span class="stat-sub">guided conversations</span></div></div></div><div class="stat"><div class="stat-icon">${icon('target',20)}</div><div><div class="stat-label">Skills in your paths</div><div class="stat-number">${SKILLS.length}<span class="stat-sub">areas to develop</span></div></div></div></section>
  <div class="dashboard-grid"><section><div class="section-heading"><h2>Your learning paths <span class="pill-count">2</span></h2><a class="text-link" href="#employee/programs">View all programs</a></div><div class="program-list">${PROGRAMS.map(programCard).join('')}</div></section><section><div class="section-heading"><h2>A little practice, a big step.</h2></div><div class="panel practice-panel"><div class="eyebrow">${icon('message',15)} Conversation practice</div><h3>“We already have<br>a solution.”</h3><p>A familiar objection. A chance to understand what your customer really needs.</p><div class="client-mini"><span class="avatar gold">ME</span><p><strong>Morgan Ellis</strong>Operations lead · Cedar Studio</p></div>${goButton('practice','Try a conversation','btn btn-primary',[],'play')}<div class="practice-caption">5 min · Guided scenario · Feedback included</div></div></section></div>
  <div class="bottom-strip"><div class="panel resource-strip"><div class="resource-icon">${icon('file',23)}</div><div><h4>Know your product. Know your possibilities.</h4><p>The essentials, straight from your company’s materials.</p></div><button class="text-link" data-resource="product-guide">Open guide</button></div><div class="insight-strip">${icon('leaf',25)}<p><strong>Progress is more than completion.</strong><br>Your practice shows what you can put into action.</p></div></div>`;
}

function programs() {
  const filtered=PROGRAMS.filter(p=>programFilter==='All programs'||p.type===programFilter);
  return `<div class="page-intro"><div><div class="eyebrow">Your learning paths</div><h1>Make room for what’s next.</h1><p>A strong foundation today. New possibilities tomorrow.</p></div></div><div class="tabs" aria-label="Filter programs">${['All programs','Onboarding','Skill development'].map(label=>`<button class="tab ${programFilter===label?'active':''}" data-filter="${label}" aria-pressed="${programFilter===label}">${label}</button>`).join('')}</div><div class="catalog-grid">${filtered.map(p=>`<article class="panel catalog-card"><div class="flex"><div class="program-symbol ${p.id==='foundations'?'gold':''}">${icon(p.id==='foundations'?'temple':'mountain',33)}</div><span class="spacer"></span><span class="badge ${p.id==='foundations'?'gold':'green'}">${p.type}</span></div><h2>${p.title}</h2><p>${p.description}</p><div class="catalog-meta"><span class="flex">${icon('book',15)}${p.modules.length} modules</span><span class="flex">${icon('clock',15)}${p.duration}</span></div><div class="skill-chips">${p.skills.slice(0,3).map(s=>`<span class="skill-chip">${skillName(s)}</span>`).join('')}</div>${progress(p)}${goButton('program',completed(p)?'Continue program':'Explore program','btn btn-primary',[p.id])}</article>`).join('')}${assignedOutlines().filter(p=>programFilter==='All programs'||p.type===programFilter).map(outlineCard).join('')}</div>`;
}

function programPage() {
  const p=PROGRAMS.find(p=>p.id===route.params[0]);
  if(!p){const outline=assignedOutlines().find(p=>p.id===route.params[0]);return outline?`<a class="back-link" href="#employee/programs">${icon('chevron',14)} My Programs</a><div class="page-intro"><div><div class="eyebrow">Assigned by your manager · ${esc(outline.type)}</div><h1>${esc(outline.title)}</h1><p>${esc(outline.description)}</p></div></div><div class="program-body"><section class="panel panel-padding"><h2>Your program outline</h2><p class="muted" style="margin:14px 0 24px">The objective and outline are ready. Detailed learning activities are being prepared.</p><ul class="check-list">${outline.modules.map(m=>`<li>${icon('book',18)}<span>${esc(m.title)}<small class="muted" style="display:block">${esc(m.kind)}</small></span></li>`).join('')}</ul></section><aside class="panel panel-padding"><h3>Source guidance</h3><p class="source-text">${esc(outline.material)}</p></aside></div>`:notFound();}
  return `<a class="back-link" href="#employee/programs">${icon('chevron',14)} My Programs</a><section class="panel program-intro"><div><span class="badge ${p.id==='foundations'?'gold':'green'}">${p.type}</span><h1>${p.title}</h1><p>${p.description}</p><div class="skill-chips" style="margin-top:20px">${p.skills.map(s=>`<span class="skill-chip">${skillName(s)}</span>`).join('')}</div></div><div class="program-summary"><span class="eyebrow">Your progress</span><div class="stat-number">${completed(p)} / ${p.modules.length}<span class="stat-sub">modules</span></div><div class="progress-track" style="flex:initial"><div class="progress-fill" style="width:${completed(p)/p.modules.length*100}%"></div></div><span class="small muted">${p.duration} of guided learning</span></div></section><div class="program-body"><section><div class="section-heading"><h2>Your path, one step at a time.</h2></div><div class="module-list">${p.modules.map((m,i)=>{const done=state.completedLessons.includes(m.id);return `<article class="panel module-row ${done?'is-complete':''}"><span class="module-status">${done?icon('check',17):String(i+1).padStart(2,'0')}</span><div class="module-info"><h3>${m.title}</h3><p>${m.minutes} min · ${m.kind==='practice'?'Guided practice':'Lesson & quick check'}${done?' · Completed':''}</p></div>${goButton('lesson',done?'Review':'Open','btn btn-secondary btn-small',[p.id,m.id])}</article>`}).join('')}</div></section><aside class="aside-stack"><section class="panel panel-padding"><h3>What you’ll work on</h3><ul class="check-list">${p.skills.map(s=>`<li>${icon('check',15)}<span>${SKILLS.find(k=>k.id===s).description}</span></li>`).join('')}</ul></section><section class="panel panel-padding"><h3>Your source material</h3>${RESOURCES.map(r=>`<button class="source-button" data-resource="${r.id}">${icon('file',17)}<span>${r.title}<small>${r.type} · Example content</small></span></button>`).join('')}</section></aside></div>`;
}

function orderedOptions(options,seed=0) { const offset=seed%options.length;return options.map((option,index)=>({option,index})).slice(offset).concat(options.map((option,index)=>({option,index})).slice(0,offset)); }
function lesson() {
  const p=PROGRAMS.find(p=>p.id===route.params[0]),m=p?.modules.find(m=>m.id===route.params[1]);if(!m)return notFound();
  const answer=state.answers[m.id],correct=answer!==undefined&&m.question.options[answer]?.correct,done=state.completedLessons.includes(m.id);
  return `<a class="back-link" href="#employee/program/${p.id}">${icon('chevron',14)} ${p.title}</a><div class="lesson-layout"><article class="panel lesson-panel"><span class="badge ${p.id==='foundations'?'gold':'green'}">${p.type} · Module ${p.modules.indexOf(m)+1} of ${p.modules.length}</span><h1>${m.title}</h1><p class="lead">${m.summary}</p><div class="catalog-meta"><span class="flex">${icon('clock',15)}${m.minutes} min</span><span class="flex">${icon('file',15)}Company learning material</span></div>${m.sections.map(s=>`<section class="lesson-section"><h2>${s.title}</h2><p>${s.body}</p></section>`).join('')}<aside class="takeaway"><strong>Your takeaway</strong>${m.takeaway}</aside><section class="quick-check"><div class="eyebrow" style="margin-bottom:10px">A moment to put it into practice</div><h3>Check your understanding.</h3><p>${m.question.prompt}</p><div class="question-options">${orderedOptions(m.question.options,p.modules.indexOf(m)).map(({option,index},i)=>`<button class="question-option ${answer===index?'selected':''}" data-answer="${index}" data-module="${m.id}" aria-pressed="${answer===index}"><span class="option-letter">${String.fromCharCode(65+i)}</span><span>${option.text}</span></button>`).join('')}</div>${answer!==undefined?`<div class="question-feedback ${correct?'':'try-again'}" role="status">${icon(correct?'check':'info',15)} ${m.question.options[answer].feedback}</div>`:''}</section><div class="lesson-bottom"><button class="btn btn-secondary" data-resource="${m.source}">${icon('file',16)}View source</button><button class="btn btn-primary" data-complete="${m.id}" data-program="${p.id}" ${!correct&&!done?'disabled':''}>${m.kind==='practice'?'Start guided practice':done?'Continue to next module':'Complete & continue'}</button></div>${!correct&&!done?'<p class="lesson-status">Answer the quick check to continue.</p>':''}</article><aside class="panel tutor-card"><div class="tutor-title">${icon('sparkles',21)}<h3>A little more clarity.</h3></div><p>Explore the idea without losing your place in the lesson.</p><button class="prompt-button" data-tutor="example">Show me an example</button><button class="prompt-button" data-tutor="simple">Explain it more simply</button><button class="prompt-button" data-tutor="source">Where does this come from?</button><div id="tutor-reply" aria-live="polite"></div><p class="tutor-disclosure">Preview: these lesson prompts open prepared explanations.</p></aside></div>`;
}

function practiceIntro() {
  return `<div class="page-intro"><div><div class="eyebrow">The practice room</div><h1>Confidence comes from practice.</h1><p>A thoughtful conversation. A safe place to learn from it.</p></div></div><div class="practice-intro"><article class="panel practice-intro-main"><span class="badge gold">Guided conversation · 5 min</span><h2>${SCENARIO.title}</h2><p>${SCENARIO.brief}</p><div class="flex" style="margin:23px 0"><span class="avatar gold" style="width:49px;height:49px">ME</span><div><strong style="font-weight:550">${SCENARIO.client.name}</strong><div class="small muted">${SCENARIO.client.role}</div></div></div><div class="takeaway"><strong>Your customer says</strong>“${SCENARIO.opening}”</div><div class="flex" style="flex-wrap:wrap"><button class="btn btn-primary" data-action="start-practice">${icon('play',16)}${state.practice.attempted&&!state.practice.saved?'Continue conversation':'Start conversation'}</button>${state.history.length?goButton('result','View last feedback','btn btn-secondary'):''}</div><p class="small muted" style="margin-top:20px">Choose a response at three decision points. You’ll receive prepared feedback after each choice.</p></article><aside class="panel practice-brief"><h3>Before you begin</h3><dl><dt>Your objective</dt><dd>Understand the concern, connect one relevant capability, and agree on a useful next step.</dd><dt>Your product</dt><dd>Aster — a shared workspace for tasks, owners, and handoffs.</dd><dt>Available support</dt><dd>Review the product guide at any time. This is a guided practice, with feedback and source access.</dd><dt>What the result means</dt><dd>Feedback describes your choices in this scenario. It is separate from your program completion.</dd></dl><button class="btn btn-secondary" style="margin-top:24px" data-resource="product-guide">${icon('file',16)}Product essentials</button></aside></div>`;
}

function practiceConversation() {
  const stepIndex=state.practice.step,step=SCENARIO.steps[stepIndex];if(!step)return resultPage();
  const selections=selectedOptions(),chosen=selections[stepIndex];
  let messages=`<div class="message"><span class="message-label">Morgan</span><div class="message-bubble">${SCENARIO.opening}</div></div>`;
  selections.slice(0,stepIndex+1).forEach(o=>{messages+=`<div class="message user"><span class="message-label">You</span><div class="message-bubble">${o.text}</div></div><div class="message"><span class="message-label">Morgan</span><div class="message-bubble">${o.reply}</div></div>`;});
  return `<a class="back-link" href="#employee/practice" data-action="practice-brief">${icon('chevron',14)} Practice room</a><div class="page-intro"><div><div class="eyebrow">Guided conversation</div><h1 style="font-size:2.5rem">Find what matters.</h1><p>Listen to the concern. Choose your next response.</p></div><span class="badge outline">Decision ${stepIndex+1} of 3</span></div><div class="chat-layout"><section class="panel conversation-panel"><header class="conversation-header"><span class="avatar gold">ME</span><div><h3>Morgan Ellis</h3><p>Operations lead · Cedar Studio</p></div><span class="spacer"></span><span class="badge green">Simulated customer</span></header><div class="conversation" id="conversation" aria-live="polite">${messages}</div><div class="choice-area">${!chosen?`<div class="eyebrow">How would you respond?</div>${orderedOptions(step.options,stepIndex+1).map(({option})=>`<button class="choice-option" data-choice="${option.id}"><span class="option-dot"></span><span>${option.text}</span></button>`).join('')}`:`<div class="eyebrow">A moment to reflect</div><div class="choice-feedback">${chosen.feedback}</div><button class="btn btn-primary" style="margin-top:18px" data-action="practice-next">${stepIndex===2?'See my feedback':'Continue conversation'}</button>`}</div></section><aside class="aside-stack"><section class="panel panel-padding"><h3>Keep the purpose in view.</h3><p class="small muted" style="margin:12px 0 18px">Understand the situation before choosing a solution.</p><div class="practice-step">${SCENARIO.steps.map((s,i)=>`<i class="${i<selections.length?'done':''}"></i>`).join('')}</div><ul class="criteria-list">${['Understand the need','Make a relevant recommendation','Agree on a next step'].map((t,i)=>`<li>${icon(i<selections.length?'check':'target',16)}${t}</li>`).join('')}</ul></section><section class="panel panel-padding"><h3>Your reference</h3><button class="source-button" data-resource="product-guide">${icon('file',17)}Aster product essentials</button><p class="tutor-disclosure">Scripted practice. Responses and feedback are prepared for these choices.</p></section><button class="btn btn-secondary" data-action="restart-practice">Start over</button></aside></div>`;
}

function resultPage() {
  const picks=state.history.at(-1)?.picks||[],options=selectedOptions(picks);
  if(options.length<3)return `<div class="page-intro"><div><div class="eyebrow">Practice feedback</div><h1>Your next conversation starts here.</h1></div></div><section class="panel empty-state">${icon('message',42)}<h2>No completed practice yet.</h2><p>Complete the guided conversation to see feedback grounded in the responses you chose.</p>${goButton('practice','Try the conversation','btn btn-primary')}</section>`;
  const strong=options.filter(o=>o.level==='strong').length;
  return `<a class="back-link" href="#employee/practice" data-action="practice-brief">${icon('chevron',14)} Practice room</a><header class="panel result-banner"><span class="result-emblem">${icon('leaf',31)}</span><div><div class="eyebrow" style="margin-bottom:9px">Conversation completed</div><h1>A step forward, with something to build on.</h1><p>${strong} of 3 choices matched the practice criteria. Your feedback reflects this guided scenario.</p></div></header><div class="result-grid"><section class="panel">${options.map((o,i)=>`<article class="feedback-item"><h3>${['Understanding the need','A relevant recommendation','Agreeing a next step'][i]}<span class="badge ${o.level==='strong'?'green':'gold'}">${o.level==='strong'?'Demonstrated here':o.level==='partial'?'Developing':'Practice again'}</span></h3><p>${o.feedback}</p><blockquote>“${o.text}”</blockquote></article>`).join('')}</section><aside class="aside-stack"><section class="panel panel-padding"><div class="eyebrow" style="margin-bottom:13px">Your next step</div><h3>${strong===3?'Keep the conversation growing.':'Give the idea another try.'}</h3><p class="small muted" style="margin:13px 0 20px">${strong===3?'Continue with Discovery & Objection Handling to explore the concern behind a first answer.':'Review the lesson, then choose a different response in the guided conversation.'}</p>${goButton('lesson','Explore the lesson','btn btn-primary',['discovery','discovery-1'])}<button class="btn btn-secondary" style="margin-top:10px;width:100%" data-action="restart-practice">Practice again</button></section><section class="panel panel-padding"><h3>What this shows</h3><p class="small muted" style="margin-top:13px">This is evidence from a guided choice exercise with feedback and source access. Independent sales performance has not been assessed.</p></section></aside></div>`;
}

function progressPage() {
  const last=state.history.at(-1),options=last?selectedOptions(last.picks):[];
  return `<div class="page-intro"><div><div class="eyebrow">Your progress</div><h1>See how far you’ve come.</h1><p>The steps you’ve completed, and what you’ve put into practice.</p></div></div><div class="progress-grid"><section><div class="section-heading"><h2>Your learning paths</h2></div><div class="program-list" style="grid-template-columns:1fr">${PROGRAMS.map(programCard).join('')}</div><div class="panel panel-padding" style="margin-top:24px"><h3>Recent learning</h3><ul class="timeline">${[...state.completedLessons].reverse().slice(0,5).map(id=>{const m=PROGRAMS.flatMap(p=>p.modules).find(m=>m.id===id);return m?`<li><span class="module-status">${icon('check',15)}</span><div><h4>${m.title}</h4><p>${['foundation-1','foundation-2'].includes(id)?'Example starting record':'Completed in this preview'}</p></div></li>`:''}).join('')}${last?`<li><span class="module-status">${icon('message',15)}</span><div><h4>A customer conversation</h4><p>Guided practice completed in this preview</p></div></li>`:''}</ul></div></section><section class="panel panel-padding"><h3>Skills & practice evidence</h3><p class="small muted" style="margin-top:10px">Completion and demonstrated skills are shown separately.</p>${SKILLS.map(s=>{const evidence=options.find(o=>o.skill===s.id);return `<div class="skill-row"><div class="skill-row-head"><strong style="font-weight:550">${s.label}</strong><span class="badge ${evidence?.level==='strong'?'green':evidence?'gold':'muted'}">${evidence?(evidence.level==='strong'?'Demonstrated here':'Developing'):'Not yet assessed'}</span></div><p>${evidence?evidence.feedback:s.description}</p></div>`}).join('')}${last?goButton('result','View conversation feedback','btn btn-secondary'):goButton('practice','Create your first practice evidence','btn btn-primary')}</section></div>`;
}

function notFound() { return `<section class="panel empty-state"><h1>This page isn’t in the preview.</h1><p>Return to the academy to explore the available programs.</p>${goButton('academy','Back to My Academy')}</section>`; }

function render() {
  const position=window.scrollY;
  let content;
  if(route.role==='manager')content=renderManager(route.view,context());
  else content=({academy,programs,program:programPage,lesson,practice:()=>state.practice.started?practiceConversation():practiceIntro(),result:resultPage,progress:progressPage}[route.view]||academy)();
  app.innerHTML=shell(content);
  document.title=`${route.role==='manager'?'Team Learning':'Sales Academy'} · Lyceo Business`;
  bind();
  if(route.role==='manager')bindManager(app,context());
  window.scrollTo({top:position,behavior:'instant'});
  const conversation=document.getElementById('conversation');if(conversation)conversation.scrollTop=conversation.scrollHeight;
}

function resource(id) {
  const r=RESOURCES.find(r=>r.id===id);if(!r)return;
  openModal(`<div class="eyebrow">${esc(r.type)} · Example material</div><h2>${esc(r.title)}</h2><p class="small muted">${esc(r.updated)}</p><div class="source-text">${esc(r.content)}</div><div class="modal-actions"><button class="btn btn-primary" data-modal-close>Done</button></div>`);
}

function openModal(html,onMount) {
  lastFocus=document.activeElement;
  document.getElementById('modal-root').innerHTML=`<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-label="${esc(html.match(/<h2[^>]*>(.*?)<\/h2>/)?.[1]?.replace(/<[^>]+>/g,'')||'Preview dialog')}" tabindex="-1"><button class="icon-button modal-close" data-modal-close aria-label="Close dialog">${icon('close',19)}</button>${html}</section></div>`;
  document.body.style.overflow='hidden';
  const root=document.getElementById('modal-root');
  root.querySelectorAll('[data-modal-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('.modal-backdrop').addEventListener('click',e=>{if(e.target.classList.contains('modal-backdrop'))closeModal();});
  root.querySelector('.modal').focus();
  onMount?.(root);
}
function closeModal() { document.getElementById('modal-root').innerHTML='';document.body.style.overflow='';lastFocus?.focus?.(); }

function showAbout() {
  openModal(`<div class="eyebrow">Lyceo Business</div><h2>A working design preview.</h2><p>Explore sales onboarding and skill development as an employee or a learning manager.</p><div class="source-text">Aster, Cedar Studio, the people, and all starting learning records are fictional. Lessons and conversation feedback are prepared examples, with no live AI calls.

Changes stay in this browser. Assignments, drafts, review notes, and completed activities are saved locally; nothing is sent to employees or connected to the existing Lyceo application.</div><div class="modal-actions"><button class="btn btn-secondary" id="reset-demo">Reset example data</button><button class="btn btn-primary" data-modal-close>Continue exploring</button></div>`,root=>root.querySelector('#reset-demo').addEventListener('click',()=>{state=freshState();save();closeModal();navigate(route.role==='manager'?'overview':'academy');render();toast('The preview has been reset to its example data.');}));
}

function showSearch() {
  openModal(`<div class="eyebrow">Find your next step</div><h2>Search your academy.</h2><label for="academy-search">Programs and source material</label><input id="academy-search" type="search" placeholder="Try “discovery” or “product”…" autocomplete="off"><div id="search-results"></div>`,root=>{
    const input=root.querySelector('#academy-search'),results=root.querySelector('#search-results');
    function search(){const q=input.value.toLowerCase().trim();const items=[...PROGRAMS.map(p=>({title:p.title,type:p.type,kind:'program',id:p.id})),...RESOURCES.map(r=>({title:r.title,type:r.type,kind:'resource',id:r.id}))].filter(i=>`${i.title} ${i.type}`.toLowerCase().includes(q));results.innerHTML=items.length?items.map(i=>`<button class="source-button" data-search-kind="${i.kind}" data-search-id="${i.id}">${icon(i.kind==='program'?'book':'file',18)}<span>${i.title}<small>${i.type}</small></span></button>`).join(''):'<p>No matching programs or resources.</p>';results.querySelectorAll('[data-search-id]').forEach(b=>b.addEventListener('click',()=>{closeModal();if(b.dataset.searchKind==='resource')resource(b.dataset.searchId);else if(route.role==='manager')navigate('programs');else navigate('program',[b.dataset.searchId]);}));}input.addEventListener('input',search);search();input.focus();
  });
}

function startPractice(restart=false,contextModule=null) {
  const previous=state.practice;
  const retainedContext=contextModule ?? (restart||!previous.saved?previous.context:null);
  if(restart||previous.saved||!previous.attempted)state.practice={started:true,attempted:true,step:0,picks:[],context:retainedContext,saved:false};
  state.practice.started=true;save();if(route.view==='practice')render();else navigate('practice');
}
function advancePractice() {
  if(!state.practice.picks[state.practice.step])return;
  if(state.practice.step<2){state.practice.step++;save();render();return;}
  if(!state.practice.saved){state.history.push({id:Date.now(),picks:[...state.practice.picks],context:state.practice.context});state.history=state.history.slice(-20);state.practice.saved=true;if(state.practice.context&&!state.completedLessons.includes(state.practice.context))state.completedLessons.push(state.practice.context);}
  state.practice.started=false;save();navigate('result');
}

function bind() {
  syncMobileNavigation();
  app.querySelectorAll('[data-role]').forEach(b=>b.addEventListener('click',()=>{const role=b.dataset.role;location.hash=goHash(role,role==='manager'?'overview':'academy');}));
  app.querySelectorAll('[data-resource]').forEach(b=>b.addEventListener('click',()=>resource(b.dataset.resource)));
  app.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{programFilter=b.dataset.filter;render();}));
  app.querySelectorAll('[data-answer]').forEach(b=>b.addEventListener('click',()=>{state.answers[b.dataset.module]=Number(b.dataset.answer);save();render();app.querySelector(`[data-module="${b.dataset.module}"][data-answer="${b.dataset.answer}"]`)?.focus({preventScroll:true});}));
  app.querySelectorAll('[data-complete]').forEach(b=>b.addEventListener('click',()=>{
    const p=PROGRAMS.find(p=>p.id===b.dataset.program),m=p.modules.find(m=>m.id===b.dataset.complete),answer=state.answers[m.id];
    if(!m.question.options[answer]?.correct&&!state.completedLessons.includes(m.id))return;
    if(m.kind==='practice'){startPractice(true,m.id);return;}
    if(!state.completedLessons.includes(m.id)){state.completedLessons.push(m.id);save();toast('Module completed. Keep your momentum.');}
    const next=p.modules[p.modules.indexOf(m)+1];if(next)navigate('lesson',[p.id,next.id]);else navigate('program',[p.id]);
  }));
  app.querySelectorAll('[data-tutor]').forEach(b=>b.addEventListener('click',()=>{const p=PROGRAMS.find(p=>p.id===route.params[0]),m=p.modules.find(m=>m.id===route.params[1]);if(b.dataset.tutor==='source'){resource(m.source);return;}const text=b.dataset.tutor==='simple'?`The central idea: ${m.takeaway}`:`Try this: ${m.question.options.find(o=>o.correct).text} ${m.question.options.find(o=>o.correct).feedback}`;document.getElementById('tutor-reply').innerHTML=`<div class="tutor-reply">${esc(text)}</div>`;}));
  app.querySelectorAll('[data-choice]').forEach(b=>b.addEventListener('click',()=>{const i=state.practice.step;const option=SCENARIO.steps[i]?.options.find(o=>o.id===b.dataset.choice);if(!option||state.practice.picks[i])return;state.practice.picks[i]=option.id;save();render();}));
  app.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',event=>{
    const action=b.dataset.action;
    if(action==='about')showAbout();
    if(action==='search')showSearch();
    if(action==='menu'){const open=document.getElementById('sidebar').classList.toggle('open');document.getElementById('mobile-backdrop').classList.toggle('open',open);b.setAttribute('aria-expanded',String(open));syncMobileNavigation();}
    if(action==='workspace')openModal(`<div class="eyebrow">Example company</div><h2>Aster’s Sales Academy</h2><p>${COMPANY.description}</p><div class="source-text">This workspace contains two training programs: one for new sellers and one for developing discovery and objection-handling skills. Use the Employee / Manager switch to explore both perspectives.</div><div class="modal-actions"><button class="btn btn-primary" data-modal-close>Explore the academy</button></div>`);
    if(action==='profile')openModal(`<div class="eyebrow">Example profile</div><h2>${route.role==='manager'?'Jordan Lee':'Alex Rivera'}</h2><p>${route.role==='manager'?'Learning manager · Aster sales team':'Sales representative · Aster sales team'}</p><div class="source-text">A fictional profile for exploring the ${route.role==='manager'?'training and team management':'employee learning'} experience. You can switch roles at the top of the page.</div><div class="modal-actions"><button class="btn btn-primary" data-modal-close>Done</button></div>`);
    if(action==='start-practice')startPractice();
    if(action==='restart-practice')startPractice(true);
    if(action==='practice-next')advancePractice();
    if(action==='practice-brief'){event.preventDefault();state.practice.started=false;save();navigate('practice');}
  }));
  document.getElementById('mobile-backdrop').addEventListener('click',()=>{document.getElementById('sidebar').classList.remove('open');document.getElementById('mobile-backdrop').classList.remove('open');app.querySelector('[data-action="menu"]')?.setAttribute('aria-expanded','false');syncMobileNavigation();});
}

function syncMobileNavigation(){const sidebar=document.getElementById('sidebar');if(sidebar)sidebar.inert=window.matchMedia('(max-width:800px)').matches&&!sidebar.classList.contains('open');}
window.addEventListener('resize',syncMobileNavigation);

document.addEventListener('keydown',event=>{
  const modal=document.querySelector('.modal');
  if(event.key==='Escape'){if(modal)closeModal();else{document.getElementById('sidebar')?.classList.remove('open');document.getElementById('mobile-backdrop')?.classList.remove('open');app.querySelector('[data-action="menu"]')?.setAttribute('aria-expanded','false');syncMobileNavigation();}}
  if(event.key==='Tab'&&modal){const focusable=[...modal.querySelectorAll('button,a,input,select,textarea,[tabindex="0"]')].filter(e=>!e.disabled&&e.offsetParent!==null);const first=focusable[0],last=focusable.at(-1);if(!first){event.preventDefault();modal.focus();return;}if(event.shiftKey&&(document.activeElement===first||document.activeElement===modal)){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
});
document.querySelector('.skip-link').addEventListener('click',event=>{event.preventDefault();document.getElementById('main-content')?.focus();document.getElementById('main-content')?.scrollIntoView({block:'start'});});
window.addEventListener('hashchange',()=>{closeModal();readRoute();render();window.scrollTo({top:0,behavior:'instant'});document.getElementById('main-content')?.focus({preventScroll:true});});
readRoute();render();
