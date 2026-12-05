// Group Study, as the founder approved it in the Maya Rivera demonstration: the gallery of four ways to study
// together, and a round of each. This file is that demonstration's own code, as it was written (plain DOM, two
// custom elements, each drawn in its own shadow root so nothing here styles the page around it, and nothing there
// styles this). It was recovered from the demonstration's file because its source was not delivered; if the
// source turns up, it replaces this.
//
// What it is: a practice round with two simulated partners, Ana and Luis. Nobody else is in it, nothing is sent
// anywhere, and the only thing it keeps is the notes pinned to the Open Table, in the tab's storage. It says so on
// its own pages. It is not a session between classmates: that does not exist yet.
//
// Changed from the demonstration, and nothing else: the two layouts are strings here (they were <template>s of its
// page); a way of studying opens at its own address (/group-study/<mode>, where the demonstration used the part of
// the address after a #); Guided Session opens the class activity as a page of Lyceo Professors' classroom; and
// the student at the table is called by the name the page gives (the `student` attribute), where the demonstration
// always wrote Maya.
(() => {
'use strict';
if (customElements.get('lyceo-group-study')) return;
const BOARD_LAYOUT = "<div id=\"lyceo-relevo-presentacion\" lang=\"es\">\n<style>#lyceo-relevo-presentacion{color-scheme:light dark;--sur:light-dark(#f8f7ef,#202a23);--sheet:light-dark(#fffef8,#29342b);--rule:light-dark(#d8ddcd,#465748);--grid:light-dark(#e2e5d6,#3c493f);--ink:light-dark(#203e30,#edf2dd);--soft:light-dark(#536855,#c0cbb9);--plant:light-dark(#23553e,#c0e1b7);--blue:light-dark(#315774,#a7cef0);--ochre:light-dark(#89572e,#ecc497);--tint:light-dark(#e9eedf,#374a3a);--header:#183f2f;--white:#fbf6e6;font:15px/1.4 Inter,Arial,sans-serif;color:var(--ink);width:100%;text-align:left}\n#lyceo-relevo-presentacion *{box-sizing:border-box}#lyceo-relevo-presentacion [hidden]{display:none!important}\n#lyceo-relevo-presentacion .window{overflow:hidden;border:1px solid var(--rule);border-radius:15px;background:var(--sur)}\n#lyceo-relevo-presentacion .top{background:var(--header);color:var(--white);padding:10px 18px;display:flex;align-items:center;gap:13px}\n#lyceo-relevo-presentacion .top strong{font:24px/1.2 Georgia,serif;letter-spacing:-1px}#lyceo-relevo-presentacion .top span{color:#e2e9d8;font-size:13px}\n#lyceo-relevo-presentacion .inside{padding:15px 18px 12px}\n#lyceo-relevo-presentacion h1,#lyceo-relevo-presentacion p{margin:0}#lyceo-relevo-presentacion h1{font:30px/1.16 Georgia,serif;letter-spacing:-.8px;color:var(--ink)}\n#lyceo-relevo-presentacion .brief{display:flex;align-items:center;gap:12px;margin:8px 0 12px}\n#lyceo-relevo-presentacion .ramp{width:78px;height:49px;flex:none;color:var(--plant)}\n#lyceo-relevo-presentacion .brief strong{font-weight:600}#lyceo-relevo-presentacion .brief small{display:block;color:var(--soft);font-size:13px;margin-top:1px}\n#lyceo-relevo-presentacion .roles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:0 0 10px}\n#lyceo-relevo-presentacion .person{display:flex;align-items:center;gap:7px;padding:7px 4px 5px;border-top:2px solid var(--rule);color:var(--soft)}\n#lyceo-relevo-presentacion .person.current{border-color:var(--plant);color:var(--ink)}#lyceo-relevo-presentacion .person.complete{border-color:var(--soft)}\n#lyceo-relevo-presentacion .avatar{width:26px;height:26px;display:grid;place-items:center;flex:none;color:var(--ink);background:var(--tint);border-radius:50%;font:16px Georgia,serif}\n#lyceo-relevo-presentacion .current .avatar{background:var(--header);color:var(--white)}\n#lyceo-relevo-presentacion .person b,#lyceo-relevo-presentacion .person small{display:block}#lyceo-relevo-presentacion .person b{font-weight:600;font-size:14px}#lyceo-relevo-presentacion .person small{font-size:12px}\n#lyceo-relevo-presentacion .paper{padding:12px 16px;border:1px solid var(--rule);border-radius:9px;background-color:var(--sheet);background-image:radial-gradient(var(--grid) .7px,transparent .8px);background-size:15px 15px}\n#lyceo-relevo-presentacion .paperhead{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--rule);padding-bottom:7px}\n#lyceo-relevo-presentacion .paperhead strong{font:20px Georgia,serif}#lyceo-relevo-presentacion .paperhead small{font-size:12px;color:var(--soft);text-align:right}\n#lyceo-relevo-presentacion .work{min-height:185px;display:flex;flex-direction:column;justify-content:flex-start}\n#lyceo-relevo-presentacion .part{display:grid;grid-template-columns:90px minmax(0,1fr);align-items:center;gap:10px;padding:7px 0 4px}\n#lyceo-relevo-presentacion .part+.part{border-top:1px solid var(--grid)}#lyceo-relevo-presentacion .part strong{font:16px Georgia,serif}#lyceo-relevo-presentacion .part small{display:block;font:11px/1.4 Inter,Arial,sans-serif;color:var(--soft)}\n#lyceo-relevo-presentacion .hand{display:block;max-width:100%;height:30px;width:auto;overflow:visible}\n#lyceo-relevo-presentacion .part:nth-child(1){color:var(--plant)}#lyceo-relevo-presentacion .part:nth-child(2){color:var(--blue)}#lyceo-relevo-presentacion .part:nth-child(3){color:var(--ochre)}\n#lyceo-relevo-presentacion .quote{font:italic 14px/1.35 Georgia,serif;color:var(--soft);margin-top:1px}\n#lyceo-relevo-presentacion .blank{margin:auto;max-width:31em;padding:19px 5px;text-align:center;color:var(--soft);font:italic 18px/1.4 Georgia,serif}\n#lyceo-relevo-presentacion .controls{display:flex;justify-content:space-between;gap:7px;align-items:center;margin-top:12px}\n#lyceo-relevo-presentacion .arrows{display:flex;gap:7px}\n#lyceo-relevo-presentacion button{border:1px solid var(--rule);background:var(--sheet);color:var(--ink);border-radius:7px;padding:8px 12px;font:500 14px/1.25 Inter,Arial,sans-serif}\n#lyceo-relevo-presentacion .mainbtn{background:var(--header);color:var(--white);border-color:var(--header);min-width:92px}#lyceo-relevo-presentacion button:disabled{opacity:.43}\n#lyceo-relevo-presentacion .track{display:flex;gap:4px;margin:10px 0 0}#lyceo-relevo-presentacion .track i{display:block;flex:1;height:3px;background:var(--rule);border-radius:3px}#lyceo-relevo-presentacion .track i.seen{background:var(--plant)}\n#lyceo-relevo-presentacion .hiddenvoice{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}\n@media(max-width:485px){#lyceo-relevo-presentacion .inside{padding:12px 11px}#lyceo-relevo-presentacion .top{padding:9px 12px}#lyceo-relevo-presentacion .ramp{width:48px}#lyceo-relevo-presentacion .paper{padding:10px}#lyceo-relevo-presentacion .part{grid-template-columns:minmax(0,1fr);gap:1px;padding:5px 0}#lyceo-relevo-presentacion .part small{display:inline;margin-left:6px}#lyceo-relevo-presentacion .hand{height:auto;max-height:28px}#lyceo-relevo-presentacion .work{min-height:260px}#lyceo-relevo-presentacion .person{gap:5px}#lyceo-relevo-presentacion .avatar{width:20px;height:20px}#lyceo-relevo-presentacion button{padding:8px 10px;min-height:44px}#lyceo-relevo-presentacion .mainbtn{min-width:76px}#lyceo-relevo-presentacion h1{font-size:26px}}\n\n:host{display:block;width:100%;max-width:1000px;min-width:0}\n#lyceo-relevo-presentacion{color-scheme:light}\n#lyceo-relevo-presentacion button,#lyceo-relevo-presentacion select{cursor:pointer}\n#lyceo-relevo-presentacion button:disabled{cursor:default}\n#lyceo-relevo-presentacion .language{margin-left:auto}\n#lyceo-relevo-presentacion .language select{border:1px solid #63806e;border-radius:6px;background:#183f2f;color:#fff9e8;font:inherit;font-size:13px;padding:6px 7px}\n#lyceo-relevo-presentacion .sr-label{position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden}\n@media(max-width:485px){#lyceo-relevo-presentacion .top{flex-wrap:wrap}}</style>\n<div class=\"window\">\n<header class=\"top\"><strong>Lyceo</strong><span>Mesa de estudio · Demostración</span><label class=\"language\"><span class=\"sr-label\">Idioma / Language</span><select aria-label=\"Idioma / Language\"><option value=\"en\">English</option><option value=\"es\">Español</option></select></label></header>\n<section class=\"inside\">\n<h1>Relevo de pizarras</h1>\n<div class=\"brief\">\n<svg class=\"ramp\" viewBox=\"0 0 94 53\" aria-hidden=\"true\"><path d=\"M5 15L88 46H5Z\" fill=\"currentColor\" opacity=\".12\"/><path d=\"M5 15L88 46M3 46H92\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"/><g transform=\"translate(20 17) rotate(20)\"><rect x=\"-8\" y=\"-10\" width=\"19\" height=\"7\" rx=\"1.5\" fill=\"currentColor\"/><circle cx=\"-5\" cy=\"-1\" r=\"2.6\" fill=\"currentColor\"/><circle cx=\"7\" cy=\"-1\" r=\"2.6\" fill=\"currentColor\"/></g></svg>\n<p><strong>¿Con qué rapidez llega el carrito al pie de la rampa?</strong><small>Parte del reposo a 1,8 m de altura. Masa de 2 kg, sin rozamiento. Usa g = 10 m/s².</small></p></div>\n<div class=\"roles\" aria-label=\"Orden del relevo\"><div class=\"person\"><span class=\"avatar\">T</span><div><b>Tú</b><small>Planteas</small></div></div><div class=\"person\"><span class=\"avatar\">A</span><div><b>Ana</b><small>Calcula</small></div></div><div class=\"person\"><span class=\"avatar\">L</span><div><b>Luis</b><small>Comprueba</small></div></div></div>\n<div class=\"paper\">\n<div class=\"paperhead\"><strong data-title>Tu turno</strong><small data-state>Planteamiento</small></div>\n<div class=\"work\"><p class=\"blank\" data-blank>¿Qué idea le dejarías a Ana para que pueda empezar?</p></div>\n</div>\n<div class=\"controls\"><button type=\"button\" class=\"mainbtn cursor-interaction\" data-play>Play</button><div class=\"arrows\"><button type=\"button\" class=\"cursor-interaction\" data-prev disabled>Anterior</button><button type=\"button\" class=\"cursor-interaction\" data-next>Siguiente</button></div></div>\n<div class=\"track\" aria-hidden=\"true\"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>\n<div class=\"hiddenvoice\" role=\"status\" aria-live=\"polite\"></div>\n</section></div></div>\n";
const GROUP_LAYOUT = "<style>:host{display:block;max-width:1080px;color:#243f32;font:15px/1.5 \"Inter Variable\",Inter,Arial,sans-serif;color-scheme:light}\n*{box-sizing:border-box}\n:focus-visible{outline:3px solid #647d43;outline-offset:4px}\n[hidden]{display:none!important}\nh1,h2,h3,p{margin:0}\nh1,h2,h3{font-family:\"Newsreader Variable\",Georgia,serif;font-weight:480;letter-spacing:-.032em;line-height:1.1}\nh1{font-size:clamp(38px,4.4vw,58px)}\nh2{font-size:30px} h3{font-size:24px}\nheader{margin:9px 0 23px} header p{font-size:16px;max-width:640px;color:#52645a;margin-top:5px}\n.gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}\n.card{--ink:#264b39;padding:0;min-width:0;display:flex;flex-flow:column nowrap;position:relative;text-decoration:none;color:var(--ink);overflow:hidden;background:#fffdf8;border:1px solid #d3d8c9;border-radius:12px;transition:border-color .18s,box-shadow .18s}\n.card:hover,.card:focus-visible{border-color:#7c947a;box-shadow:0 6px 17px #223e3012}\n.card:hover .jump,.card:focus-visible .jump{background:#244c37;color:white}\n.copy{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px 16px;flex:1}\n.jump:before{content:\"\";width:10px;height:1.5px;background:currentColor}.jump:after{content:\"\";width:5px;height:5px;border:solid currentColor;border-width:1.5px 1.5px 0 0;transform:rotate(45deg);position:absolute;left:50%;top:calc(50% - 2.5px)}\n.copy p{font-size:13px;line-height:1.45;color:#536158;max-width:380px;margin-top:4px}\n.jump{position:relative;flex:none;display:grid;place-items:center;width:31px;height:31px;color:#32583f;border:1px solid #c7d0c3;border-radius:50%;font-size:18px;transition:background .16s}\n.scene{position:relative;display:flex;align-items:center;justify-content:center;height:112px;overflow:hidden;isolation:isolate;user-select:none;container-type:inline-size}\n.scene:before{position:absolute;content:\"\";inset:0;z-index:-1;pointer-events:none}\n.relay-art{background:#1e453a;color:#f5f1d7}\n.relay-art:before{opacity:.34;background-image:linear-gradient(90deg,#dde8cc30 1px,transparent 1px),linear-gradient(#dde8cc30 1px,transparent 1px);background-size:17px 17px}\n.equation{font:italic clamp(20px,7cqw,36px)/1 Georgia,serif;letter-spacing:-.05em;position:relative}\n.equation:after{content:\"\";position:absolute;height:2px;background:#d9b265;bottom:-8px;left:5%;right:2%;border-radius:50%;transform:rotate(-3deg)}\n.pass{position:relative;margin:0 5%;width:11%;border-top:1px dashed #dbddb6;transform:rotate(-8deg)}\n.pass:after{content:\"\";position:absolute;right:0;top:-4px;width:6px;height:6px;border:solid #dbddb6;border-width:1px 1px 0 0;transform:rotate(45deg)}\n.open-art{background:#e5e7dd;color:#3f5c4c}\n.open-art:before{background:repeating-linear-gradient(0deg,transparent 0 18px,#a3b19e40 19px 20px)}\n.slip{border:1px solid #b8bda8;background:#fbf7df;box-shadow:2px 5px 8px #28392120;padding:12px 14px;width:30%;max-width:126px;height:71px;display:flex;flex-flow:column;justify-content:center;gap:5px;font:italic clamp(14px,4.5cqw,23px)/1 Georgia,serif;transform:rotate(-7deg)}\n.slip i{width:78%;height:1px;background:currentColor;opacity:.28} .slip i:last-child{width:56%}\n.slip:nth-child(2){transform:rotate(6deg) translateY(4px);background:#fdf9ee;margin-left:-3%;color:#41586e}\n.slip:last-child{position:relative;margin-left:-3%;transform:rotate(-3deg) translateY(-3px);background:#f3d9ac;color:#885c32}\n.guided-art{background:#e5d9c5}.guided-art:before{background:repeating-linear-gradient(55deg,transparent 0 12px,#b4a48a29 12px 13px)}\n.sheet{width:57%;height:108px;display:grid;grid-template-columns:1fr 58px;align-content:center;gap:5px 12px;background:#faf5e9;border:1px solid #c8bda4;transform:translateY(12px) rotate(-5deg);box-shadow:7px 6px 0 #b4aa933b;padding:12px 16px}\n.sheet b{font:italic 19px Georgia,serif;white-space:nowrap}.sheet .inkline{height:2px;width:84%;margin:5px 0;background:#87917e}.sheet .inkline.short{width:63%}\n.matrix{grid-column:2;grid-row:1 / span 3;align-self:center;height:42px;display:grid;grid-template-columns:1fr 1fr;gap:2px;transform:rotate(2deg)}.matrix i{background:#678171}.matrix i:nth-child(2){background:#d4b886}.matrix i:nth-child(3){background:#aab7a4}.matrix i:nth-child(4){background:#e2d4ad}\n.duel-art{background:#dbe5e6;color:#2f5358}.duel-art:before{background:radial-gradient(#72929960 .9px,transparent 1px);background-size:9px 9px}\n.trackset{width:66%;max-width:280px;display:grid;grid-template-columns:22px 1fr;gap:8px 10px;align-items:center}\n.trackset b{font:italic bold 14px Georgia,serif}.lane{height:5px;background:#fcfcf077;border-radius:6px}\n.lane i{display:block;background:#496e65;height:100%;border-radius:6px;position:relative}.lane i:after{content:\"\";position:absolute;right:-3px;top:-2px;width:9px;height:9px;border-radius:50%;background:inherit}\n.trackset .lane:nth-child(4) i{background:#8d6339}.trackset .lane:nth-child(6) i{background:#506b89}\n.panel{border:1px solid #d0d8cb;border-radius:12px;background:#fffdf8;padding:clamp(16px,3vw,29px);margin-bottom:14px}\n.panel p{margin-top:8px}.panel h2{font-size:29px}\n.meta,.foot,.status{font-size:13px;color:#53665a}.meta{display:block;margin:0 0 8px;font-weight:650}\n.actions,.switches{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-top:14px}\nbutton,select,textarea,input{font:inherit}\nbutton,select{cursor:pointer}\nbutton{border:1px solid #abbdac;background:#f5f7ee;color:#274731;border-radius:7px;padding:8px 14px;font-size:14px;font-weight:550}\nbutton.primary,button[aria-pressed=true]{background:#244b37;border-color:#244b37;color:#fffdf3}\nbutton:disabled{opacity:.6;cursor:default}button:hover:not(:disabled){filter:brightness(.95)}\nlabel.field{display:block;font-weight:600;margin:12px 0 5px}\ntextarea,input,select{border:1px solid #9fab9d;color:#203c2b;background:white;border-radius:6px;padding:9px 11px;font-size:15px}\ntextarea{width:100%;min-height:87px;resize:vertical;display:block}input[type=number]{width:100px}\n.board{background-color:#f2f5ec;background-image:linear-gradient(#d7dfcd70 1px,transparent 1px),linear-gradient(90deg,#d7dfcd70 1px,transparent 1px);background-size:20px 20px}\n.notes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:15px 0}\n.note{border:1px solid #d8ceae;background:#f8efd3;border-radius:2px 2px 9px 2px;padding:12px 14px;min-width:0}.note:nth-child(3n+2){background:#e7ecdd;border-color:#c9d2be}.note:nth-child(3n){background:#e0e9eb;border-color:#c3d0d1}\n.note b{font-size:13px}.note p{font:17px/1.4 \"Newsreader Variable\",Georgia,serif;white-space:pre-wrap;overflow-wrap:anywhere}.status{min-height:1.45em;margin-top:6px}\n.guideline{border-left:3px solid #bba06d;padding:0 0 0 15px;margin:16px 0;color:#455446}\n.givens{margin:12px 0 4px;font:24px/1.25 \"Newsreader Variable\",Georgia,serif}\n.result{padding:13px 15px;margin-top:15px;background:#edf2e7;border-radius:7px}.result strong{color:#254a36}\nli{margin:4px 0}\n@media(min-width:1450px){.scene{height:130px}}\n@media(max-width:720px){.notes{grid-template-columns:1fr}.gallery{gap:12px}.copy{padding:12px}.copy h2{font-size:24px}.sheet{width:75%}}\n@media(max-width:580px){.gallery{grid-template-columns:1fr}.scene{height:92px}.copy{padding:12px 14px}.copy p{max-width:350px}.copy h2{font-size:26px}header{margin:4px 0 16px}.panel{padding:15px}.notes{gap:6px}.note{padding:8px 12px}.slip{height:58px}.sheet{width:57%}}\n@media(prefers-reduced-motion:reduce){*{transition:none!important}}</style><section></section>";
/** A layout's markup as nodes, each time it is asked for. */
function layout(html) { const t = document.createElement('template'); t.innerHTML = html; return t.content.cloneNode(true); }

// ---- Whiteboard Relay ----
(()=>{
const COPY={"Mesa de estudio · Demostración": "Study table · Demo round", "Relevo de pizarras": "Whiteboard Relay", "¿Con qué rapidez llega el carrito al pie de la rampa?": "How fast is the cart moving at the bottom of the ramp?", "Parte del reposo a 1,8 m de altura. Masa de 2 kg, sin rozamiento. Usa g = 10 m/s².": "A 2 kg cart starts from rest at a height of 1.8 m. Ignore friction and use g = 10 m/s².", "Orden del relevo": "Relay order", "T": "Y", "Tú": "You", "Planteas": "Set it up", "Calcula": "Calculate", "Comprueba": "Check", "Tu turno": "Your turn", "Planteamiento": "Setup", "¿Qué idea le dejarías a Ana para que pueda empezar?": "What would you write so Ana can take the next step?", "Anterior": "Previous", "Siguiente": "Next", "Cálculo": "Calculation", "Comprobación": "Check", "m por g por h es igual a un medio de m por v al cuadrado.": "Mass times gravity times height equals one half of mass times speed squared.", "Sale del reposo. Si no hay rozamiento, puedo seguir la energía.": "It starts from rest. With no friction, I can follow the energy.", "La rapidez es la raíz cuadrada de dos por diez por uno coma ocho, igual a seis metros por segundo.": "The square root of two times ten times one point eight gives a speed of six meters per second.", "Se cancela la masa. Despejo v y tomo la raíz de 36.": "The mass cancels. I solve for speed and take the square root of 36.", "La energía cinética final es treinta y seis julios, igual a la energía potencial inicial.": "The final kinetic energy is 36 joules, equal to the initial gravitational potential energy.", "Al salir tenía 2 × 10 × 1,8 = 36 J. Al llegar, conserva los mismos 36 J.": "It started with 2 × 10 × 1.8 = 36 J. At the bottom, it still has 36 J.", "Tu planteamiento": "Your setup", "Ana recibe tu pizarra": "Ana receives your board", "De ti a Ana": "From you to Ana", "Turno de Ana": "Ana’s turn", "Luis recibe la pizarra": "Luis receives the board", "De Ana a Luis": "From Ana to Luis", "Turno de Luis": "Luis’s turn", "Solución del equipo": "Team solution", "Ronda completada · 100 puntos": "Round complete · 100 team points", "Volver a ver": "Replay", "Pausa": "Pause", "Continuar": "Resume"};
function playRelay(root,language,snapshot,onLanguageChange){
 const text=s=>language==='en'?(COPY[s]??s):s;
 root.lang=language;
 if(language==='en'){
  const nodes=document.createTreeWalker(root.querySelector('.window'),NodeFilter.SHOW_TEXT);
  while(nodes.nextNode()){const n=nodes.currentNode,raw=n.textContent.trim();if(Object.hasOwn(COPY,raw))n.textContent=n.textContent.replace(raw,COPY[raw])}
  root.querySelector('.roles').setAttribute('aria-label','Relay order');
 }
 const locale=root.querySelector('.language select');
 locale.value=language;
 locale.addEventListener('change',()=>onLanguageChange(locale.value,{index,elapsed}));

const get=q=>root.querySelector(q);
const ns='http://www.w3.org/2000/svg';
const glyph={
'm':[15,'M1 13 Q2 6 3 5 L2 12 Q7 0 7 8 L7 12 Q13 0 13 8 Q12 14 15 12'],
'g':[10,'M8 5 C3 2 -2 12 3 12 Q6 12 9 5 Q7 20 2 19 Q-2 18 5 15'],
'h':[10,'M1 13 Q3 5 5 0 Q6 -1 4 5 L2 12 Q10 1 9 8 Q7 15 11 12'],
'v':[10,'M1 5 Q2 9 3 13 Q6 11 10 4'],
's':[9,'M8 5 Q4 2 2 6 Q1 8 5 9 Q10 11 4 13 Q1 14 0 12'],
'J':[10,'M9 1 Q9 7 7 12 C6 17 1 16 0 12'],
'0':[11,'M7 1 C2 0 -1 12 3 14 C8 17 14 0 7 1'],
'1':[8,'M1 5 L6 1 L3 14 M0 14 L7 14'],
'2':[10,'M1 4 C6 -2 12 1 8 6 Q6 9 1 14 L10 14'],
'3':[10,'M1 3 Q13 -2 8 5 L5 8 Q13 6 8 12 Q5 16 0 13'],
'6':[11,'M10 1 Q4 2 2 8 C-1 16 8 17 9 10 C10 5 5 5 2 10'],
'8':[10,'M6 7 C14 1 6 -1 3 3 Q1 6 5 8 C13 13 6 17 2 14 Q-1 10 6 7'],
'½':[16,'M1 2 L4 0 L2 7 M1 7 L5 7 M3 15 L14 0 M9 10 Q13 6 15 9 Q16 11 9 15 L15 15'],
'²':[7,'M1 0 Q5 -4 6 -1 Q7 1 1 5 L7 5'],
'=':[12,'M1 6 L11 6 M0 10 L10 10'],
'×':[10,'M2 5 L9 13 M9 5 L1 13'],
'√':[13,'M0 9 L3 8 L5 14 L10 0 L14 0'],
'(':[6,'M6 -1 Q-1 6 2 15'],')':[6,'M2 -1 Q7 5 0 15'],
'/':[8,'M0 15 L9 0'],',':[4,'M2 12 Q4 13 0 17'],
'.':[4,'M2 13 L2.3 13.3'], ' ':[3,'']
};
const writers=[
 {name:'Tú',role:'Planteamiento',eq:'mgh = ½mv²',alt:'m por g por h es igual a un medio de m por v al cuadrado.',note:'Sale del reposo. Si no hay rozamiento, puedo seguir la energía.'},
 {name:'Ana',role:'Cálculo',eq:'v = √(2 × 10 × 1,8) = 6 m/s',alt:'La rapidez es la raíz cuadrada de dos por diez por uno coma ocho, igual a seis metros por segundo.',note:'Se cancela la masa. Despejo v y tomo la raíz de 36.'},
 {name:'Luis',role:'Comprobación',eq:'½ × 2 × 6² = 36 J = mgh',alt:'La energía cinética final es treinta y seis julios, igual a la energía potencial inicial.',note:'Al salir tenía 2 × 10 × 1,8 = 36 J. Al llegar, conserva los mismos 36 J.'}
];
const stages=[
 {title:'Tu turno',label:'Planteamiento',active:0,count:0,span:850},
 {title:'Tu turno',label:'Tu planteamiento',active:0,count:1,span:4200,write:true},
 {title:'Ana recibe tu pizarra',label:'De ti a Ana',active:1,count:1,span:1900},
 {title:'Turno de Ana',label:'Cálculo',active:1,count:2,span:4900,write:true},
 {title:'Luis recibe la pizarra',label:'De Ana a Luis',active:2,count:2,span:1900},
 {title:'Turno de Luis',label:'Comprobación',active:2,count:3,span:4750,write:true},
 {title:'Solución del equipo',label:'Ronda completada · 100 puntos',active:3,count:3,span:0}];
const reduce=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function svgNode(name){return document.createElementNS(ns,name)}
function addInk(source,index){
 const person={name:text(source.name),role:text(source.role),alt:text(source.alt),note:text(source.note),eq:language==='en'?source.eq.replace(',','.'):source.eq};
 const row=document.createElement('section');row.className='part';row.hidden=true;
 const author=document.createElement('div');const name=document.createElement('strong');name.textContent=person.name;
 const role=document.createElement('small');role.textContent=person.role;author.append(name,role);
 const entry=document.createElement('div');const svg=svgNode('svg');svg.setAttribute('class','hand');svg.setAttribute('role','img');svg.setAttribute('aria-label',person.alt);
 const group=svgNode('g');group.setAttribute('fill','none');group.setAttribute('stroke','currentColor');group.setAttribute('stroke-linecap','round');group.setAttribute('stroke-linejoin','round');group.setAttribute('stroke-width',index===0?'1.18':index===1?'1.07':'1.22');svg.append(group);
 let x=3,total=0;const strokes=[];
 Array.from(person.eq).forEach((char,i)=>{
  const [width,d]=glyph[char];if(d){const path=svgNode('path');path.setAttribute('d',d);const y=5+Math.sin(i*1.6+index)*.32;path.setAttribute('transform','translate('+x+' '+y+') skewX('+[-4,2,-7][index]+')');group.append(path);strokes.push(path)}
  x+=width+1.4;
 });
 const wide=x+3;svg.setAttribute('viewBox','0 0 '+wide+' 26');svg.setAttribute('width',String(wide*1.2));svg.setAttribute('height','31');svg.setAttribute('preserveAspectRatio','xMinYMid meet');
 const quote=document.createElement('p');quote.className='quote';quote.textContent=person.note;entry.append(svg,quote);row.append(author,entry);get('.work').append(row);
 // Measure once so the pen travels the same distance for every second of drawing.
 row.hidden=false;const measured=strokes.map(path=>{const len=path.getTotalLength();const start=total;total+=len;path.style.strokeDasharray=len+' '+(len+2);return {path,len,start}});row.hidden=true;
 let prior=-1;return {row,draw(percent){
   if(percent===prior)return;prior=percent;
   for(const item of measured){const visible=Math.max(0,Math.min(item.len,percent*total-item.start));item.path.style.strokeDashoffset=item.len-visible;item.path.style.opacity=visible>0?'1':'0'}
   quote.style.visibility=percent>.45?'visible':'hidden';
 }};
}
const rows=writers.map(addInk),people=[...root.querySelectorAll('.person')],stops=[...root.querySelectorAll('.track i')];
const play=get('[data-play]'),previous=get('[data-prev]'),next=get('[data-next]');
let index=snapshot?.index??0,elapsed=snapshot?.elapsed??0,playing=false,manualWriting=false,lastTime=null,handle=0;
const writeMs=s=>s.span*.56;
function picture(){
 const s=stages[index];
 rows.forEach((r,i)=>{r.row.hidden=i>=s.count;if(i<s.count){const progress=s.write&&i===s.count-1&&!reduce()?Math.min(1,elapsed/writeMs(s)):1;r.draw(progress)}});
}
function buttons(){play.textContent=text(index===stages.length-1?'Volver a ver':playing?'Pausa':(index===0?'Play':'Continuar'));previous.disabled=index===0;next.disabled=index===stages.length-1}
function scene(animate=false){
 const s=stages[index];get('[data-title]').textContent=text(s.title);get('[data-state]').textContent=text(s.label);
 people.forEach((p,i)=>{p.classList.toggle('current',s.active===i);p.classList.toggle('complete',s.active>i)});
 stops.forEach((p,i)=>p.classList.toggle('seen',i<=index));get('[data-blank]').hidden=s.count>0;
 picture();buttons();get('.hiddenvoice').textContent=text(s.title)+'. '+text(s.write?writers[s.count-1].alt:s.label);
 if(animate&&(index===2||index===4)&&!reduce()&&get('.paper').animate){get('.paper').animate([{transform:'translateX(-8px)'},{transform:'translateX(0)'}],{duration:300,easing:'ease-out'})}
}
function stopFrames(){if(handle)cancelAnimationFrame(handle);handle=0;lastTime=null}
function schedule(){if(!handle&&(playing||manualWriting))handle=requestAnimationFrame(frame)}
function frame(now){handle=0;if(!playing&&!manualWriting)return;const step=lastTime===null?0:Math.max(0,now-lastTime);lastTime=now;elapsed+=step;const s=stages[index];
 if(playing&&elapsed>=s.span&&index<stages.length-1){index++;elapsed=0;if(index===stages.length-1)playing=false;scene(true)}
 else{picture();if(!playing&&manualWriting&&elapsed>=writeMs(s))manualWriting=false}
 schedule();
}
function move(delta){
 stopFrames();playing=false;index=Math.max(0,Math.min(stages.length-1,index+delta));manualWriting=delta>0&&stages[index].write&&!reduce();elapsed=manualWriting?0:writeMs(stages[index]);scene(delta>0);schedule();
}
next.addEventListener('click',()=>move(1));previous.addEventListener('click',()=>move(-1));
play.addEventListener('click',()=>{
 if(playing){playing=false;manualWriting=false;stopFrames();buttons();return}
 stopFrames();manualWriting=false;playing=true;
 if(index===0||index===stages.length-1){index=1;elapsed=0;scene()}else{buttons()}
 schedule();
});
function tabVisibility(){if(document.hidden&&(playing||manualWriting)){playing=false;manualWriting=false;stopFrames();buttons()}}
 document.addEventListener('visibilitychange',tabVisibility);

scene();
return ()=>{playing=false;manualWriting=false;stopFrames();document.removeEventListener('visibilitychange',tabVisibility)};
}
class LyceoBoardRelay extends HTMLElement{
 constructor(){super();this.attachShadow({mode:'open'})}
 connectedCallback(){
  let lang='en';
  try{lang=localStorage.getItem('lyceo.relay.language')==='es'?'es':'en'}catch{}
  this.mountRound(lang,null)
 }
 mountRound(language,snapshot){
  this.release?.();
  this.shadowRoot.replaceChildren(layout(BOARD_LAYOUT));
  const root=this.shadowRoot.querySelector('#lyceo-relevo-presentacion');
  this.release=playRelay(root,language,snapshot,(next,state)=>{
   try{localStorage.setItem('lyceo.relay.language',next)}catch{}
   this.mountRound(next,state);
   this.shadowRoot.querySelector('.language select').focus()
  });
 }
 disconnectedCallback(){this.release?.();this.release=null}
}
customElements.define("lyceo-board-relay",LyceoBoardRelay);
})();

// ---- The gallery, Open Table, Guided Session, Parallel Challenge ----
(() => {
  const modes = [{"id":"whiteboard-relay","name":"Whiteboard Relay","description":"Start a solution, pass the board, and let the next person build on your work."},{"id":"open-table","name":"Open Table","description":"Bring a question. Compare notes with friends and decide together what to tackle next."},{"id":"guided-session","name":"Guided Session","description":"Work through an activity your instructor prepared. Make a prediction, discuss the evidence, and revise your answer."},{"id":"parallel-challenge","name":"Parallel Challenge","description":"Try different versions of the same problem, ask for a hint, then compare your results."}];
  const art = {
    'whiteboard-relay': '<div class="scene relay-art"><span class="equation">mgh</span><i class="pass"></i><span class="equation">½mv²</span></div>',
    'open-table': '<div class="scene open-art"><span class="slip">h = 1.8<i></i><i></i></span><span class="slip">v = ?<i></i><i></i></span><span class="slip">ΔE<i></i><i></i></span></div>',
    'guided-session': '<div class="scene guided-art"><span class="sheet"><b>P(A | B)</b><span class="matrix"><i></i><i></i><i></i><i></i></span><i class="inkline"></i><i class="inkline short"></i></span></div>',
    'parallel-challenge': '<div class="scene duel-art"><span class="trackset"><b>M</b><span class="lane"><i style="width:67%"></i></span><b>A</b><span class="lane"><i style="width:84%"></i></span><b>L</b><span class="lane"><i style="width:54%"></i></span></span></div>'
  };
  const peers = [
    { by: 'Ana', text: 'Where does the height show up in the speed calculation? I keep losing it when I cancel the mass.' },
    { by: 'Luis', text: 'I drew the start and finish of the ramp. If we set the bottom to h = 0, the starting height is just the vertical drop.' }
  ];
  const noteKey = 'lyceo.student-showcase.group-study.open-table';
  function readNotes() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(noteKey));
      return Array.isArray(saved) ? saved.filter(n => typeof n === 'string' && n.trim()) : [];
    } catch { return []; }
  }
  // For each level, the three boards use different numbers and the same physical model.
  const levels = {
    warmup: {
      label: 'Warm-up', prompt: 'A cart starts from rest and rolls down a frictionless ramp. Find its speed at the bottom. Use g = 10 m/s².',
      cases: [0.8, 1.8, 3.2, 5, 7.2, 9.8], given: h => 'Starting height · ' + h + ' m',
      answer: h => Math.sqrt(20 * h), unit: 'm/s',
      hints: ['At the top, all of the cart’s mechanical energy is gravitational.', 'Set mgh equal to ½mv². Cancel m before solving for v.']
    },
    standard: {
      label: 'Standard', prompt: 'A cart enters a frictionless ramp with some speed. How high above its entry point does it rise before stopping? Use g = 10 m/s².',
      cases: [6, 8, 10, 12, 14, 4], given: v => 'Entry speed · ' + v + ' m/s',
      answer: v => v * v / 20, unit: 'm',
      hints: ['Compare the energy at entry with the energy at the instant the cart stops.', 'At maximum height, mgh = ½mv². Solve for h.']
    },
    advanced: {
      label: 'Advanced', prompt: 'A 2 kg cart starts from rest. Friction transfers 4 J of energy to heat before the cart reaches the bottom. Find its final speed. Use g = 10 m/s².',
      cases: [1, 2, 3.4, 5.2, 7.4, 10], given: h => 'Vertical drop · ' + h + ' m',
      answer: h => Math.sqrt(20 * h - 4), unit: 'm/s',
      hints: ['Start with gravitational potential energy. Subtract the energy transferred to heat.', 'The kinetic energy at the bottom is mgh − 4 J. Set it equal to ½mv².']
    }
  };
  const title = (name, sub) => '<header><h1>' + name + '</h1><p>' + sub + '</p></header>';
  // Who is at the table: the student's first name, given by the page (the demonstration's student where it gives none).
  let me = 'Maya';
  // "Maya (you)"; just "You" for a student whose name the page does not know.
  const mine = suffix => me === 'You' ? 'You' : me + suffix;
  const plain = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function gallery() {
    const cards = modes.map(m => '<a class="card" href="/group-study/' + m.id + '" aria-labelledby="t-' + m.id + '"><div aria-hidden="true">' + art[m.id] + '</div><div class="copy"><div><h2 id="t-' + m.id + '">' + m.name + '</h2><p>' + m.description + '</p></div><span class="jump" aria-hidden="true"></span></div></a>');
    return title('Group Study', 'Choose how you want to study together.') + '<nav class="gallery" aria-label="Study modes">' + cards.join('') + '</nav>';
  }
  function renderOpenTable(main) {
    const notes = readNotes();
    main.innerHTML = title('Open Table', 'Use this table to ask a question, sketch out an idea in words, or pick up a classmate’s thought.') +
      '<section class="panel board"><span class="meta">Mechanics and Motion · Demo table</span><h2>The energy of a rolling cart</h2><div class="notes" aria-label="Table notes"></div>' +
      '<form><label class="field" for="new-note">Add your question or idea</label><textarea id="new-note" required maxlength="1200" placeholder="I think the mass cancels because…"></textarea><div class="actions"><button class="primary">Pin to the table</button></div><div class="status" role="status"></div></form></section>' +
      '<p class="foot">Ana and Luis left sample notes. Your additions stay in this demo tab.</p>';
    const list = main.querySelector('.notes');
    function pin(by, text) {
      const card = document.createElement('article');
      card.className = 'note';
      const author = document.createElement('b'), body = document.createElement('p');
      author.textContent = by; body.textContent = text;
      card.append(author, body); list.append(card);
    }
    peers.forEach(n => pin(n.by, n.text));
    notes.forEach(text => pin(mine(' · You'), text));
    const draft = main.querySelector('textarea');
    const status = main.querySelector('.status');
    main.querySelector('form').onsubmit = event => {
      event.preventDefault();
      const value = draft.value.trim();
      if (!value) {status.textContent = 'Write a question or idea first.'; draft.focus(); return;}
      notes.push(value); pin(mine(' · You'), value); draft.value = '';
      try {sessionStorage.setItem(noteKey, JSON.stringify(notes)); status.textContent = 'Your note is on the table.';}
      catch {status.textContent = 'Your note will stay here until you leave this page.';}
      draft.focus();
    };
  }
  function renderGuided(main) {
    main.innerHTML = title('Guided Session', 'Work through the same question with your group, using the activity your instructor prepared.') +
      '<section class="panel"><span class="meta">Instructor-led practice</span><h2>Join a class activity</h2><p>Start with your own answer. Compare it with a classmate’s reasoning, then use the evidence to decide whether to change it.</p>' +
      '<p class="guideline">Open the published activity for the selected class, or try a sample if the class has yet to publish one.</p><div class="actions"><button class="primary" data-student>Open student activity</button><button data-planner>Open lesson planner</button></div></section>';
    // The classroom is a page of Lyceo Professors, kept beside the application: it is opened, not routed to.
    const classroom = view => { window.location.assign(['/professors/classroom?view=', view, '&from=group-study'].join('')); };
    main.querySelector('[data-student]').onclick = () => classroom('group');
    main.querySelector('[data-planner]').onclick = () => classroom('plan');
  }
  function renderChallenge(main) {
    main.innerHTML = title('Parallel Challenge', 'You, Ana, and Luis each get a different board. Solve yours, then compare all three.') +
      '<section class="panel"><label for="level">Difficulty </label><select id="level">' +
      Object.entries(levels).map(([id, l]) => '<option value="' + id + '">' + l.label + '</option>').join('') +
      '</select><div data-round></div></section><p class="foot">Ana and Luis are simulated partners. You earn 3 points for a correct answer, or 1 fewer for each hint you use.</p>';
    const select = main.querySelector('#level'), host = main.querySelector('[data-round]');
    let offset = 0;
    function start() {
      const level = levels[select.value];
      const board = i => level.cases[(offset + i) % level.cases.length];
      const val = board(0);
      let hints = 0;
      host.innerHTML = '<h2 style="margin:16px 0 6px">Your board</h2><p>' + level.prompt + '</p><p class="givens">' + level.given(val) + '</p>' +
        '<form><label class="field" for="answer">Your answer in ' + level.unit + '</label><input type="number" id="answer" step="any" required> <span>' + level.unit + '</span>' +
        '<div class="actions"><button class="primary">Check answer</button><button type="button" data-hint>Get a hint</button></div><div class="status" role="status"></div></form><div data-result></div>';
      const status = host.querySelector('.status'), hint = host.querySelector('[data-hint]');
      hint.onclick = () => {status.textContent = level.hints[hints++]; hint.disabled = hints >= level.hints.length;};
      host.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const value = host.querySelector('input').valueAsNumber;
        if (!Number.isFinite(value) || Math.abs(value - level.answer(val)) > 0.005) {
          status.textContent = 'Try another value. Check your units or ask for a hint.'; return;
        }
        const points = 3 - hints;
        host.querySelector('form').hidden = true;
        const results = host.querySelector('[data-result]');
        results.innerHTML = '<div class="result" tabindex="-1"><strong>Correct · ' + points + (points === 1 ? ' point' : ' points') + '</strong><p>Compare the three boards</p><ul>' +
          [plain(mine(' (you)')), 'Ana', 'Luis'].map((n,i) => '<li><b>' + n + '</b> · ' + level.given(board(i)) + ' → ' + Number(level.answer(board(i)).toFixed(2)) + ' ' + level.unit + '</li>').join('') +
          '</ul><button data-again>Next round</button></div>';
        results.firstElementChild.focus();
        results.querySelector('[data-again]').onclick = () => {offset = (offset + 3) % level.cases.length; start(); host.querySelector('input').focus();};
      };
    }
    select.onchange = () => {offset = 0; start();}; start();
  }
  class GroupStudy extends HTMLElement {
    connectedCallback() {
      const shadow = this.shadowRoot || this.attachShadow({mode:'open'});
      shadow.replaceChildren(layout(GROUP_LAYOUT));
      const main = shadow.querySelector('section');
      me = (this.getAttribute('student') || '').trim() || 'Maya';
      switch (this.getAttribute('mode')) {
        case 'open-table': renderOpenTable(main); break;
        case 'guided-session': renderGuided(main); break;
        case 'parallel-challenge': renderChallenge(main); break;
        default: main.innerHTML = gallery();
      }
    }
  }
  customElements.define('lyceo-group-study', GroupStudy);
})();
})();
