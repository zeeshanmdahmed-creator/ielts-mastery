"use strict";
const D = window.IELTS_DATA;
const $ = (s, el=document) => el.querySelector(s);
const $$ = (s, el=document) => [...el.querySelectorAll(s)];
const safe = id => String(id).replace(/\./g,"_");

/* ---------- themes (PTE design system, replicated 2026-12-05) ---------- */
/* Per-module accents follow the PTE skill mapping (Stage 8 themes prompt):
   Listening amber/orange · Reading teal/blue · Writing violet · Speaking coral/red
   + book colours: PTE Blue #1d4ed8/#173a8f, Leaf Green #2f7d4f/#14532d,
   Deep Navy #1e3a8a, Slate #5b6472/#1f2430. See pte-theme-analysis.md */
const THEMES = [
  {name:"PTE Blue",        a:"#1d4ed8", b:"#173a8f"},
  {name:"Listening Amber", a:"#d97706", b:"#f59e0b"},
  {name:"Reading Teal",    a:"#0d9488", b:"#0284c7"},
  {name:"Writing Violet",  a:"#7c3aed", b:"#a855f7"},
  {name:"Speaking Coral",  a:"#dc2626", b:"#f97316"},
  {name:"Leaf Green",      a:"#2f7d4f", b:"#14532d"},
  {name:"Deep Navy",       a:"#1e3a8a", b:"#173a8f"},
  {name:"Slate",           a:"#5b6472", b:"#1f2430"},
];
const DEFAULT_THEMES = {"0":0,"0.5":5,"1":1,"2":2,"3":3,"4":4,"5":6};
/* App global themes (header switcher): Bright (default) / Vibrant / Vibrant Dark / Light / Calm */
const APP_THEMES = [
  {id:"bright",       name:"Bright"},
  {id:"vibrant",      name:"Vibrant"},
  {id:"vibrant-dark", name:"Vibrant Dark"},
  {id:"light",        name:"Light"},
  {id:"calm",         name:"Calm"},
];

/* ---------- state ---------- */
const LS = "ielts_mastery_v1";
let S = JSON.parse(localStorage.getItem(LS) || "{}");
S.target = S.target || "7.0";
S.done = S.done || {};            // lessonId -> true
S.themes = S.themes || {};        // moduleId -> theme index
S.quiz = S.quiz || {};            // moduleId -> {score,total}
S.courseChecks = S.courseChecks || {};
S.examChecks = S.examChecks || {};
S.habits = S.habits || {};        // "week-day-habit" -> true
S.stages = S.stages || {};        // skill -> stage 1-4
S.mockScores = S.mockScores || {}; // "w1-L" -> value
S.notes = S.notes || [];          // mistake notebook entries
S.lessonChecks = S.lessonChecks || {}; // lessonId -> {idx:true} homework checklist
S.pads = S.pads || {};            // lessonId -> practice pad text
S.diagnostic = S.diagnostic || null; // {date, scores:{mid:correct}, total:5, weakest:mid} — 5-min diagnostic
S.predictor = S.predictor || {L:30, R:30, rkind:"RA", W:6.5, S:7.0}; // score predictor inputs
S.readingMocks = S.readingMocks || {}; // mockId -> {score,total,band,date} best original Reading mock result
S.appTheme = S.appTheme || "bright"; // global theme; saved choices kept, first visit = Bright
if (!APP_THEMES.some(t => t.id === S.appTheme)) S.appTheme = "bright";
/* One-time theme migration (2026-12-05): owner asked for Bright as the default,
   but earlier saved choices (e.g. "vibrant") kept the dark look. Force Bright
   ONCE via a version marker; afterwards switcher choices persist normally. */
if (!S.themeV || S.themeV < 2) {
  S.appTheme = "bright";
  S.themeV = 2;
  localStorage.setItem(LS, JSON.stringify(S));
}
const save = () => localStorage.setItem(LS, JSON.stringify(S));

/* Per-module colour identity is FIXED (owner removed the swatch picker
   2026-12-05 — the top Bright/Vibrant/... switcher is the only theme
   control). Saved S.themes values are ignored. */
const themeOf = mid => THEMES[DEFAULT_THEMES[mid] ?? 0];
function applyTheme(el, mid){
  const t = themeOf(mid);
  el.style.setProperty("--m-accent", t.a);
  el.style.setProperty("--m-accent2", t.b);
}
/* PTE global theme switcher (header) — applies instantly, saved in localStorage */
function applyAppTheme(){
  document.body.dataset.apptheme = S.appTheme;
  const sw = $("#appThemeSwitch");
  if (!sw) return;
  sw.innerHTML = APP_THEMES.map(t =>
    `<button class="apptheme-btn ${t.id===S.appTheme?"active":""}" data-apptheme="${t.id}">${t.name}</button>`).join("");
  $$(".apptheme-btn", sw).forEach(b => b.onclick = () => {
    S.appTheme = b.dataset.apptheme; save(); applyAppTheme();
  });
}

/* ---------- band maths ---------- */
function overallBand(a,b,c,d){
  const avg = (a+b+c+d)/4;
  const frac = avg - Math.floor(avg);
  let r;
  if (frac >= 0.75) r = Math.floor(avg) + 1;
  else if (frac >= 0.25) r = Math.floor(avg) + 0.5;
  else r = Math.floor(avg);
  return {avg: avg.toFixed(3).replace(/0+$/,"").replace(/\.$/,""), band: r.toFixed(1)};
}
const RAW_TABLE = { // raw -> band (Listening & Reading Academic estimates)
  L:[[39,9],[37,8.5],[35,8],[32,7.5],[30,7],[26,6.5],[23,6],[18,5.5],[16,5],[13,4.5],[10,4],[0,3.5]],
  RA:[[39,9],[37,8.5],[35,8],[32,7.5],[30,7],[27,6.5],[23,6],[19,5.5],[15,5],[13,4.5],[10,4],[0,3.5]],
  RG:[[39,9],[38,8.5],[36,8],[34,7.5],[32,7],[30,6.5],[26,6],[22,5.5],[18,5],[15,4.5],[12,4],[0,3.5]],
};
function rawToBand(kind, raw){
  for (const [min, band] of RAW_TABLE[kind]) if (raw >= min) return band.toFixed(1);
  return "3.5";
}
const bandOptions = sel => {
  let h = "";
  for (let b = 3; b <= 9; b += 0.5) h += `<option value="${b}" ${b==sel?"selected":""}>${b.toFixed(1)}</option>`;
  return h;
};

/* ---------- navigation ---------- */
const TABS = [{id:"dash", name:"Dashboard"}, ...D.modules.map(m => ({id:"m"+safe(m.id), name:m.name, mid:m.id})), {id:"risky", name:"Risky Techniques"}];
let currentTab = "dash";
function renderNav(){
  $("#tabNav").innerHTML = TABS.map(t =>
    `<button class="tab-btn ${(t.id===currentTab || (currentTab==="diag" && t.id==="dash"))?"active":""}" data-tab="${t.id}">${t.name}</button>`).join("");
  $$(".tab-btn").forEach(b => b.onclick = () => showTab(b.dataset.tab));
}
function showTab(id){
  if (window.ScoreCraftListeningAutosave) ScoreCraftListeningAutosave.pauseAndSave();
  clearLessonTimer();
  clearDiagTimer();
  clearReadingTimers();
  currentTab = id; renderNav();
  $$(".page").forEach(p => p.classList.toggle("show", p.id === "page-"+id));
  try{window.scrollTo({top:0, behavior:"smooth"});}catch(e){}
}

/* ---------- dashboard ---------- */
function moduleProgress(m){
  const total = m.lessons.length;
  const done = m.lessons.filter(l => S.done[l.id]).length;
  return {done, total, pct: total ? Math.round(done/total*100) : 0};
}
/* ---------- orientation helpers (2026-12-05 restructure) ---------- */
function firstIncomplete(m){ return m.lessons.find(l => !S.done[l.id]) || null; }
function nextUp(){
  for (const m of D.modules){ const l = firstIncomplete(m); if (l) return {m, l}; }
  return null;
}
function continueCardHTML(){
  const nx = nextUp();
  if (!nx) return `
  <div class="card continue-card">
    <div class="continue-main">
      <div class="pte-card-kicker">🎉 Course complete</div>
      <h2>All lessons complete</h2>
      <p class="small">Every lesson in every module is done. Keep your edge with mock tests and the mistake notebook.</p>
    </div>
    <button class="btn" data-continue-mock>Go to Mock Tests →</button>
  </div>`;
  const p = moduleProgress(nx.m);
  const started = Object.keys(S.done).some(k => S.done[k]);
  return `
  <div class="card continue-card">
    <div class="continue-main">
      <div class="pte-card-kicker">${started ? "▶ Continue where you left off" : "▶ Start here"}</div>
      <h2>Lesson ${nx.l.id} — ${nx.l.title}</h2>
      <p class="small">${nx.m.name} · ${p.done}/${p.total} lessons done in this module</p>
    </div>
    <button class="btn" data-continue-mid="${nx.m.id}" data-continue-lid="${nx.l.id}">Continue →</button>
  </div>`;
}
function ringSVG(pct, color){
  const r = 32, c = 2*Math.PI*r, off = c - (pct/100)*c;
  return `<svg class="ring" viewBox="0 0 80 80">
    <circle class="track" cx="40" cy="40" r="${r}" fill="none" stroke-width="8"/>
    <circle class="prog" cx="40" cy="40" r="${r}" fill="none" stroke-width="8" stroke="${color}"
      stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 40 40)"/>
    <text class="ring-num" x="40" y="46" text-anchor="middle">${pct}%</text></svg>`;
}
const TARGETS = [
  ["6.0","Competent user — many diploma / pathway programmes"],
  ["6.5","Common university & migration threshold"],
  ["7.0","Strong — most universities, professional registration"],
  ["7.5+","Very good — top universities, competitive visas"],
];
const COURSE_WEEKS = [
  "Week 1 — Foundation + Learn How to Learn (Modules 0 & 0.5) + diagnostic test",
  "Week 2 — Listening 1.1–1.6 + daily prediction & spelling drills",
  "Week 3 — Reading 2.1–2.7 + TFNG & paraphrase drills",
  "Week 4 — Writing 3.1–3.7 + one Task 1 & one Task 2 daily",
  "Week 5 — Speaking 4.1–4.6 + timer drills, record & review",
  "Week 6 — Mixed practice + first full mock test + error log",
  "Week 7 — Weakness targeting from mistake notebook + 2 mocks",
  "Week 8 — Final mocks, exam-day rehearsal, light review",
];
const EXAM_CHECKS = [
  "Passport / ID (same document used at booking)",
  "Test confirmation / booking reference",
  "Pencils, eraser, sharpener (paper test) — check centre rules",
  "Water bottle (label removed if required)",
  "Arrive 30–45 minutes early",
  "Phone switched OFF and stored as instructed",
  "Know your test centre address & route",
  "Sleep well the night before — no cramming",
  "Eat a proper breakfast; arrive calm",
  "Speaking test time/venue confirmed (may differ from written)",
];
const HABITS = ["Retrieval practice (close book, write)","Spaced reviews due today","Practice > theory (1:5)","Vocabulary flashcards","Error log updated"];
const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const SKILLS = ["Listening","Reading","Writing","Speaking"];
const STAGES = ["1 · Unconscious incompetence","2 · Conscious incompetence","3 · Conscious competence","4 · Unconscious competence"];

/* ---------- diagnostic test (2026-12-05, professional features) ---------- */
/* 20 questions = 5 per skill, drawn from the existing module quiz banks
   (representative picks, easy→hard spread). No new facts invented. */
const DIAG_PICKS = {"1":[0,4,6,10,14], "2":[0,3,6,9,13], "3":[0,2,9,12,14], "4":[0,4,6,9,13]};
const DIAG_SKILLS = ["1","2","3","4"]; // Listening, Reading, Writing, Speaking
const DIAG_FOCUS = {
  "1":{lesson:"1.2", text:"Predict every gap before the audio, wait for the correction, and protect spelling in the 2-minute check. One spelling can be one band."},
  "2":{lesson:"2.3", text:"Match meaning, not words — True/False/Not Given is the #1 mark-loser. Work to the 20-minute-per-passage system with alarms at 20/40/57."},
  "3":{lesson:"3.1", text:"Task 2 is 2/3 of your Writing band. Clear overview in Task 1, clear position in Task 2 — no overview caps Task 1 at Band 5. Accurate beats fancy."},
  "4":{lesson:"4.1", text:"Band 7 lives in Part 3: extend then stop (Part 1), keyword trail (Part 2), society not you (Part 3). One criterion at Band 6 holds the whole score down."},
};
function diagQuestions(){
  const qs = [];
  for (const mid of DIAG_SKILLS){
    const m = D.modules.find(x => x.id === mid);
    for (const qi of DIAG_PICKS[mid]){
      const q = m.quiz[qi];
      if (q) qs.push({mid, skill:m.name, q:q.q, options:q.options, answer:q.answer, why:q.why});
    }
  }
  return qs;
}
let diagTimerInt = null;
function clearDiagTimer(){ if (diagTimerInt) { clearInterval(diagTimerInt); diagTimerInt = null; } }
let diagState = null;
function startDiagnostic(){
  clearDiagTimer();
  diagState = {qs: diagQuestions(), idx: 0, picks: {}, startedAt: Date.now()};
  showTab("diag");
  renderDiagQuestion();
  diagTimerInt = setInterval(() => {
    const el = $("#diagElapsed");
    if (!el || !diagState) { clearDiagTimer(); return; }
    const s = Math.floor((Date.now() - diagState.startedAt) / 1000);
    el.textContent = `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`;
  }, 1000);
}
function renderDiagQuestion(){
  const page = $("#page-diag");
  const {qs, idx, picks} = diagState;
  const q = qs[idx];
  const pct = Math.round(idx / qs.length * 100);
  const last = idx === qs.length - 1;
  page.innerHTML = `
  <div class="card diag-card">
    <div class="diag-top">
      <div>
        <div class="pte-card-kicker">🧪 5-Minute Diagnostic</div>
        <h2>Question ${idx+1} of ${qs.length} · ${q.skill}</h2>
      </div>
      <div class="diag-elapsed">⏱ <span id="diagElapsed">0:00</span></div>
    </div>
    <div class="diag-progress"><i style="width:${pct}%"></i></div>
    <div class="quiz-q diag-q">
      <div class="qtext">${q.q}</div>
      ${q.options.map((o,oi)=>`<button class="opt ${picks[idx]===oi?"sel":""}" data-diag-opt="${oi}">${"ABCD"[oi]}) ${o}</button>`).join("")}
    </div>
    <div class="diag-nav">
      <button class="btn ghost small-btn" data-diag-quit>Quit diagnostic</button>
      <button class="btn" data-diag-next ${picks[idx]===undefined?"disabled":""}>${last ? "See my results →" : "Next →"}</button>
    </div>
  </div>`;
  $$("[data-diag-opt]", page).forEach(b => b.onclick = () => {
    diagState.picks[idx] = parseInt(b.dataset.diagOpt, 10);
    renderDiagQuestion();
  });
  $("[data-diag-quit]", page).onclick = () => { clearDiagTimer(); diagState = null; showTab("dash"); };
  $("[data-diag-next]", page).onclick = () => {
    if (diagState.picks[idx] === undefined) return;
    if (last) finishDiagnostic();
    else { diagState.idx++; renderDiagQuestion(); }
  };
}
function skillBarHTML(name, score, total, weakest){
  const pct = total ? Math.round(score/total*100) : 0;
  return `<div class="score-bar-row ${weakest?"weakest":""}">
    <span class="score-bar-name">${name}${weakest?' <span class="badge badge-critical">Focus</span>':""}</span>
    <span class="score-bar"><i style="width:${pct}%"></i></span>
    <span class="score-bar-val">${score}/${total}</span></div>`;
}
function finishDiagnostic(){
  clearDiagTimer();
  const scores = {};
  for (const mid of DIAG_SKILLS) scores[mid] = 0;
  diagState.qs.forEach((q, i) => { if (diagState.picks[i] === q.answer) scores[q.mid]++; });
  let weakest = DIAG_SKILLS[0];
  for (const mid of DIAG_SKILLS) if (scores[mid] < scores[weakest]) weakest = mid;
  S.diagnostic = {date: new Date().toISOString().slice(0,10), scores, total: 5, weakest};
  save();
  diagState = null;
  renderDashboard();
  renderDiagResults();
}
function diagFocusHTML(weakest){
  const m = D.modules.find(x => x.id === weakest);
  const f = DIAG_FOCUS[weakest];
  const lesson = m.lessons.find(l => l.id === f.lesson) || m.lessons[0];
  return `
  <div class="diag-focus">
    <div class="pte-card-kicker">🎯 Diagnostic focus</div>
    <h3>Your focus: ${m.name}</h3>
    <p>${f.text}</p>
    <button class="btn" data-diag-goto="${m.id}" data-diag-lesson="${lesson.id}">Start with Lesson ${lesson.id} — ${lesson.title} →</button>
  </div>`;
}
function renderDiagResults(){
  const d = S.diagnostic;
  const bars = DIAG_SKILLS.map(mid => {
    const m = D.modules.find(x => x.id === mid);
    return skillBarHTML(m.name, d.scores[mid], d.total, mid === d.weakest);
  }).join("");
  const totalScore = DIAG_SKILLS.reduce((a,mid) => a + d.scores[mid], 0);
  $("#page-diag").innerHTML = `
  <div class="card diag-card">
    <div class="pte-card-kicker">🧪 Diagnostic results · ${d.date}</div>
    <h2>You scored ${totalScore}/20 across the four skills</h2>
    <p class="small">Strategy knowledge check — it shows where your technique is strong and where marks are leaking. It is not a band score.</p>
    <div class="score-bars">${bars}</div>
    ${diagFocusHTML(d.weakest)}
    <div class="diag-nav">
      <button class="btn ghost small-btn" data-diag-retake>↻ Retake diagnostic</button>
      <button class="btn" data-diag-dash>Back to dashboard</button>
    </div>
  </div>`;
  wireDiagFocusButtons($("#page-diag"));
  $("[data-diag-retake]", $("#page-diag")).onclick = () => startDiagnostic();
  $("[data-diag-dash]", $("#page-diag")).onclick = () => showTab("dash");
}
function wireDiagFocusButtons(root){
  $$("[data-diag-goto]", root).forEach(b => b.onclick = () => {
    const m = D.modules.find(x => x.id === b.dataset.diagGoto);
    showTab("m"+safe(m.id));
    openLesson(m, b.dataset.diagLesson);
  });
}
function diagnosticCardHTML(){
  const d = S.diagnostic;
  if (!d) return `
  <div class="card diag-dash-card">
    <div class="pte-card-kicker">🧪 Diagnostic test</div>
    <h2>Take the 5-minute Diagnostic</h2>
    <p class="small">20 quick strategy questions — 5 each for Listening, Reading, Writing and Speaking. Find your weakest skill and get a personalised starting point.</p>
    <button class="btn" data-diag-start>▶ Start diagnostic (20 questions)</button>
  </div>`;
  const bars = DIAG_SKILLS.map(mid => {
    const m = D.modules.find(x => x.id === mid);
    return skillBarHTML(m.name, d.scores[mid], d.total, mid === d.weakest);
  }).join("");
  return `
  <div class="card diag-dash-card">
    <div class="pte-card-kicker">🧪 Diagnostic test · last taken ${d.date}</div>
    <h2>Your diagnostic result</h2>
    <div class="score-bars">${bars}</div>
    ${diagFocusHTML(d.weakest)}
    <div style="margin-top:14px"><button class="btn ghost small-btn" data-diag-retake>↻ Retake diagnostic</button></div>
  </div>`;
}

/* ---------- score predictor (2026-12-05) ---------- */
function predictorCalc(){
  const p = S.predictor;
  const L = parseFloat(rawToBand("L", Math.max(0, Math.min(40, p.L))));
  const R = parseFloat(rawToBand(p.rkind, Math.max(0, Math.min(40, p.R))));
  const W = parseFloat(p.W), Sp = parseFloat(p.S);
  const overall = overallBand(L, R, W, Sp);
  const bands = {Listening:L, Reading:R, Writing:W, Speaking:Sp};
  let lowest = "Listening";
  for (const k of Object.keys(bands)) if (bands[k] < bands[lowest]) lowest = k;
  const targetNum = parseFloat(S.target) || 7.0;
  const gap = Math.round((targetNum - parseFloat(overall.band)) * 10) / 10;
  return {bands, overall, lowest, targetNum, gap};
}
const FIX_TIPS = {
  Listening:"Predict every gap before the audio, wait for corrections, and protect spelling in the 2-minute check (Lessons 1.2 & 1.6).",
  Reading:"Match meaning, not words. TFNG is the #1 mark-loser — use the 20-minute-per-passage system (Lessons 2.3 & 2.6).",
  Writing:"Task 2 is 2/3 of the band: clear position, plan 5 / write 30 / check 5, accurate beats fancy (Lessons 3.5 & 3.6).",
  Speaking:"Band 7 lives in Part 3: extend then stop, keyword trail, society not you (Lessons 4.2–4.4).",
};
function predictorCardHTML(){
  const p = S.predictor;
  const bandSlider = (id, label, val) => `
    <div class="field"><label>${label}: <span id="${id}Val">${parseFloat(val).toFixed(1)}</span></label>
      <input id="${id}" type="range" min="4" max="9" step="0.5" value="${val}"></div>`;
  return `
  <div class="card predictor-card">
    <h2>🎯 Score Predictor</h2>
    <p class="small">Enter your latest mock/practice scores. Listening &amp; Reading use the same conversion tables as the calculator above (±1 mark estimate).</p>
    <div class="calc-row">
      <div class="field"><label>Listening raw /40</label><input id="predL" type="number" min="0" max="40" value="${p.L}"></div>
      <div class="field"><label>Reading raw /40</label><input id="predR" type="number" min="0" max="40" value="${p.R}"></div>
      <div class="field"><label>Reading type</label><select id="predRKind">
        <option value="RA" ${p.rkind==="RA"?"selected":""}>Academic</option>
        <option value="RG" ${p.rkind==="RG"?"selected":""}>General Training</option></select></div>
    </div>
    <div class="calc-row">
      ${bandSlider("predW", "Writing band", p.W)}
      ${bandSlider("predS", "Speaking band", p.S)}
    </div>
    <div class="result-box"><div class="big" id="predOverall">—</div><div class="note" id="predGap"></div></div>
    <div class="score-bars" id="predBars"></div>
    <div class="pred-fix" id="predFix"></div>
  </div>`;
}
function wirePredictor(){
  const upd = () => {
    S.predictor = {
      L: Math.max(0, Math.min(40, parseInt($("#predL").value || "0", 10))),
      R: Math.max(0, Math.min(40, parseInt($("#predR").value || "0", 10))),
      rkind: $("#predRKind").value,
      W: parseFloat($("#predW").value),
      S: parseFloat($("#predS").value),
    };
    save();
    $("#predWVal").textContent = S.predictor.W.toFixed(1);
    $("#predSVal").textContent = S.predictor.S.toFixed(1);
    const r = predictorCalc();
    $("#predOverall").textContent = "Predicted Band " + r.overall.band;
    $("#predGap").textContent = r.gap > 0
      ? `Average ${r.overall.avg} → ${r.overall.band} · ${r.gap.toFixed(1)} below your Band ${S.target} target`
      : r.gap < 0
        ? `Average ${r.overall.avg} → ${r.overall.band} · ${Math.abs(r.gap).toFixed(1)} above your Band ${S.target} target 🎉`
        : `Average ${r.overall.avg} → ${r.overall.band} · exactly on your Band ${S.target} target ✓`;
    $("#predBars").innerHTML = Object.entries(r.bands).map(([k,v]) => `
      <div class="score-bar-row ${k===r.lowest?"weakest":""}">
        <span class="score-bar-name">${k}${k===r.lowest?' <span class="badge badge-critical">Fix first</span>':""}</span>
        <span class="score-bar"><i style="width:${Math.round(v/9*100)}%"></i></span>
        <span class="score-bar-val">${v.toFixed(1)}</span></div>`).join("");
    $("#predFix").innerHTML = `<strong>Fix first: ${r.lowest} (${r.bands[r.lowest].toFixed(1)}).</strong> ${FIX_TIPS[r.lowest]}`;
  };
  ["predL","predR","predRKind","predW","predS"].forEach(id => {
    const el = $("#"+id); el.oninput = upd; el.onchange = upd;
  });
  upd();
}

/* ---------- printable progress report (2026-12-05) ---------- */
function buildReportHTML(){
  const today = new Date().toISOString().slice(0,10);
  const d = S.diagnostic;
  const diagSection = d ? `
    <h2>Diagnostic test (${d.date})</h2>
    <table><tr><th>Skill</th><th>Score</th></tr>
    ${DIAG_SKILLS.map(mid => { const m = D.modules.find(x => x.id === mid);
      return `<tr><td>${m.name}${mid===d.weakest?" — focus":""}</td><td>${d.scores[mid]}/${d.total}</td></tr>`; }).join("")}
    </table>
    <p><strong>Focus:</strong> ${D.modules.find(x => x.id === d.weakest).name} — ${DIAG_FOCUS[d.weakest].text}</p>`
    : `<h2>Diagnostic test</h2><p>Not taken yet.</p>`;
  const modRows = D.modules.map(m => {
    const p = moduleProgress(m);
    const q = S.quiz[m.id];
    return `<tr><td>${m.name}</td><td>${p.done}/${p.total}</td><td>${p.pct}%</td><td>${q ? q.score+"/"+q.total : "—"}</td></tr>`;
  }).join("");
  const mockRows = [];
  for (let w = 1; w <= 8; w++){
    const vals = ["L","R","W","S"].map(s => S.mockScores[`w${w}-${s}`]);
    if (vals.some(v => v !== undefined && v !== "")){
      const nums = vals.map(v => parseFloat(v));
      const ov = nums.every(v => !isNaN(v)) ? overallBand(...nums).band : "—";
      mockRows.push(`<tr><td>Week ${w}</td>${vals.map(v => `<td>${v || "—"}</td>`).join("")}<td>${ov}</td></tr>`);
    }
  }
  const mockSection = mockRows.length ? `
    <h2>Mock test tracker</h2>
    <table><tr><th>Week</th><th>Listening</th><th>Reading</th><th>Writing</th><th>Speaking</th><th>Overall</th></tr>${mockRows.join("")}</table>`
    : `<h2>Mock test tracker</h2><p>No mock scores recorded yet.</p>`;
  const codeCounts = {};
  for (const n of S.notes){ const c = (n.code || "—").toUpperCase(); codeCounts[c] = (codeCounts[c] || 0) + 1; }
  const codeRows = Object.entries(codeCounts).sort((a,b) => b[1]-a[1])
    .map(([c,n]) => `<tr><td>${c}</td><td>${n}</td></tr>`).join("");
  const notesSection = S.notes.length ? `
    <h2>Mistake notebook (${S.notes.length} entries)</h2>
    <table><tr><th>Error code</th><th>Count</th></tr>${codeRows}</table>`
    : `<h2>Mistake notebook</h2><p>No entries yet.</p>`;
  const r = predictorCalc();
  const predSection = `
    <h2>Predicted band (Score Predictor)</h2>
    <table><tr><th>Skill</th><th>Input</th><th>Band</th></tr>
      <tr><td>Listening</td><td>${S.predictor.L}/40</td><td>${r.bands.Listening.toFixed(1)}</td></tr>
      <tr><td>Reading (${S.predictor.rkind==="RA"?"Academic":"General"})</td><td>${S.predictor.R}/40</td><td>${r.bands.Reading.toFixed(1)}</td></tr>
      <tr><td>Writing</td><td>—</td><td>${r.bands.Writing.toFixed(1)}</td></tr>
      <tr><td>Speaking</td><td>—</td><td>${r.bands.Speaking.toFixed(1)}</td></tr>
      <tr><td><strong>Overall (predicted)</strong></td><td></td><td><strong>${r.overall.band}</strong></td></tr>
    </table>
    <p>Fix first: ${r.lowest}. ${FIX_TIPS[r.lowest]}</p>`;
  return `
  <div class="report-sheet-inner">
    <h1>IELTS Mastery — Progress Report</h1>
    <p class="report-meta">Date: ${today} · Target: Band ${S.target} · Course by Zeeshan Ahmed (B.E. Civil, MSc UK)</p>
    ${diagSection}
    <h2>Module progress</h2>
    <table><tr><th>Module</th><th>Lessons</th><th>Progress</th><th>Quiz best</th></tr>${modRows}</table>
    ${mockSection}
    ${notesSection}
    ${predSection}
    <p class="report-foot">Band conversions are estimates from practice-test tables (±1 mark), not official IELTS results.</p>
  </div>`;
}
function openReport(){
  const sheet = $("#reportSheet");
  sheet.innerHTML = `
    <div class="report-actions no-print">
      <button class="btn" data-report-print>🖨 Print / Save as PDF</button>
      <button class="btn ghost" data-report-close>Close report</button>
    </div>
    ${buildReportHTML()}`;
  sheet.classList.add("open");
  $("[data-report-print]", sheet).onclick = () => window.print();
  $("[data-report-close]", sheet).onclick = () => sheet.classList.remove("open");
  sheet.scrollIntoView && sheet.scrollIntoView({behavior:"smooth"});
}

function renderDashboard(){
  const rings = D.modules.map(m => {
    const p = moduleProgress(m);
    return `<div class="ring-card" data-goto="m${safe(m.id)}">${ringSVG(p.pct, themeOf(m.id).a)}
      <div class="ring-name">${m.name}</div><div class="ring-sub">${p.done}/${p.total} lessons</div></div>`;
  }).join("");
  const targets = TARGETS.map(([b,u]) =>
    `<div class="target-card ${S.target===b?"sel":""}" data-target="${b}"><div class="band">Band ${b}</div><div class="unlock">${u}</div></div>`).join("");
  const course = COURSE_WEEKS.map((w,i) =>
    `<label class="check-item"><input type="checkbox" data-course="${i}" ${S.courseChecks[i]?"checked":""}><span>${w}</span></label>`).join("");
  const exam = EXAM_CHECKS.map((w,i) =>
    `<label class="check-item"><input type="checkbox" data-exam="${i}" ${S.examChecks[i]?"checked":""}><span>${w}</span></label>`).join("");
  const habitRows = HABITS.map((h,hi) => `<tr><td style="text-align:left">${h}</td>${DAYS.map((d,di)=>{
      const k = `${hi}-${di}`; return `<td><input type="checkbox" data-habit="${k}" ${S.habits[k]?"checked":""}></td>`;}).join("")}</tr>`).join("");
  const stageRows = SKILLS.map(sk => `<div class="field" style="margin-top:8px"><label>${sk} — which stage am I at?</label>
      <select data-stage="${sk}">${STAGES.map((s,i)=>`<option value="${i+1}" ${S.stages[sk]==i+1?"selected":""}>${s}</option>`).join("")}</select></div>`).join("");

  $("#page-dash").innerHTML = `
  <div class="hero">
    <h1>Your complete IELTS course, in one app.</h1>
    <p>Structured lessons, flashcards, quizzes and practice tools for IELTS Academic &amp; General Training — built on test technique, retrieval practice and spaced repetition.</p>
    <div class="facts-strip">
      <span class="fact">4 sections</span><span class="fact">~2h 45m total</span>
      <span class="fact">Band 0–9 · no pass/fail</span><span class="fact">Overall = average, rounded</span>
      <span class="fact">Academic vs General Training</span>
    </div>
  </div>
  ${continueCardHTML()}

  ${diagnosticCardHTML()}

  <div class="grid">
    <div class="card"><h2>🎯 Target band</h2><p class="small">Pick your goal — it stays saved and shows in the top bar.</p>
      <div class="target-grid">${targets}</div></div>
    <div class="card"><h2>📊 Module progress</h2><p class="small">Tap a ring to jump to that module. Rings fill as you complete lessons.</p>
      <div class="rings">${rings}</div></div>
  </div>

  <div class="grid">
    <div class="card"><h2>🧮 Band rounding calculator</h2><p class="small">Enter 4 section bands → overall (.25 rounds up to .5 · .75 rounds up to whole · .125/.625 round down).</p>
      <div class="calc-row">${SKILLS.map((s,i)=>`<div class="field"><label>${s}</label><select id="rb${i}">${bandOptions([7,6.5,6,5.5][i])}</select></div>`).join("")}</div>
      <div class="result-box"><div class="big" id="rbOut">—</div><div class="note" id="rbNote"></div></div></div>
    <div class="card"><h2>📈 Raw score → band (estimate)</h2><p class="small">Practice-test conversion. Official tables vary by ±1 mark — treat as an estimate.</p>
      <div class="calc-row">
        <div class="field"><label>Section</label><select id="rawKind"><option value="L">Listening</option><option value="RA">Reading Academic</option><option value="RG">Reading General</option></select></div>
        <div class="field"><label>Raw score /40</label><input id="rawScore" type="number" min="0" max="40" value="30"></div>
      </div>
      <div class="result-box"><div class="big" id="rawOut">—</div><div class="note">Estimated band</div></div></div>
  </div>

  <div class="grid">
    ${predictorCardHTML()}
    <div class="card report-dash-card">
      <h2>🖨 Progress Report</h2>
      <p class="small">A clean one-page summary — diagnostic result, module progress, quiz bests, mock tracker, mistake notebook and predicted band. Print it or save as PDF to share with your teacher or family.</p>
      <button class="btn" data-report-open>Print progress report</button>
    </div>
  </div>

  <div class="grid">
    <div class="card"><h2>🗂️ Exam structure</h2>
      <ul>
        <li><strong>Listening</strong> — 4 parts, 40 questions, ~30 min (audio once; +10 min transfer on paper / +2 min review on computer)</li>
        <li><strong>Reading</strong> — 3 passages, 40 questions, 60 min, no transfer time</li>
        <li><strong>Writing</strong> — Task 1 (150+ words, ~20 min) + Task 2 (250+ words, ~40 min), 60 min total</li>
        <li><strong>Speaking</strong> — 3 parts, 11–14 min, live human examiner</li>
      </ul></div>
    <div class="card"><h2>📅 30-day course map</h2><p class="small">Tick weeks off as you finish them.</p>${course}</div>
  </div>

  <div class="grid">
    <div class="card"><h2>✅ Exam-day checklist</h2>${exam}</div>
    <div class="card"><h2>🌱 Daily habits grid</h2><p class="small">One row per habit, one column per day. Retrieval + spaced review beat re-reading.</p>
      <table class="data"><tr><th>Habit</th>${DAYS.map(d=>`<th>${d}</th>`).join("")}</tr>${habitRows}</table>
      <h3>Four-stage self-check</h3>${stageRows}</div>
  </div>`;

  // wire up
  const contBtn = $("[data-continue-mid]");
  if (contBtn) contBtn.onclick = () => {
    const m = D.modules.find(x => x.id === contBtn.dataset.continueMid);
    showTab("m"+safe(m.id));
    openLesson(m, contBtn.dataset.continueLid);
  };
  const mockBtn = $("[data-continue-mock]");
  if (mockBtn) mockBtn.onclick = () => showTab("m5");
  // diagnostic card + predictor + report (2026-12-05)
  const diagStart = $("[data-diag-start]");
  if (diagStart) diagStart.onclick = () => startDiagnostic();
  const diagRetake = $("[data-diag-retake]");
  if (diagRetake) diagRetake.onclick = () => startDiagnostic();
  wireDiagFocusButtons($("#page-dash"));
  wirePredictor();
  const reportBtn = $("[data-report-open]");
  if (reportBtn) reportBtn.onclick = () => openReport();
  $$(".ring-card").forEach(c => c.onclick = () => showTab(c.dataset.goto));
  $$(".target-card").forEach(c => c.onclick = () => { S.target = c.dataset.target; save(); $("#targetChip").textContent = "Target: Band " + S.target; renderDashboard(); });
  $$("[data-course]").forEach(cb => cb.onchange = () => { S.courseChecks[cb.dataset.course] = cb.checked; save(); });
  $$("[data-exam]").forEach(cb => cb.onchange = () => { S.examChecks[cb.dataset.exam] = cb.checked; save(); });
  $$("[data-habit]").forEach(cb => cb.onchange = () => { S.habits[cb.dataset.habit] = cb.checked; save(); });
  $$("[data-stage]").forEach(sel => sel.onchange = () => { S.stages[sel.dataset.stage] = sel.value; save(); });
  const calcRB = () => {
    const v = [0,1,2,3].map(i => parseFloat($("#rb"+i).value));
    const r = overallBand(...v);
    $("#rbOut").textContent = "Band " + r.band;
    $("#rbNote").textContent = `Average ${r.avg} → rounded to ${r.band}`;
  };
  [0,1,2,3].forEach(i => $("#rb"+i).onchange = calcRB); calcRB();
  const calcRaw = () => {
    const raw = Math.max(0, Math.min(40, parseInt($("#rawScore").value || "0", 10)));
    $("#rawOut").textContent = "Band " + rawToBand($("#rawKind").value, raw);
  };
  $("#rawKind").onchange = calcRaw; $("#rawScore").oninput = calcRaw; calcRaw();
}

/* ---------- module pages ---------- */
const MODULE_BLURBS = {
  "0":"Test format, band maths, how examiners mark, diagnostic & target setting, and the Band Score Calculator.",
  "0.5":"Justin Sung's learn-how-to-learn system: the four stages, 3 Pillars, retrieval, spaced repetition, vocabulary builder and trackers.",
  "1":"Prediction, completion types, distractor defence, map labelling, spelling & the 2-minute check.",
  "2":"Three reading speeds, TFNG/YNNG, matching, completion, the 20-minute system and the Paraphrasing Trainer.",
  "3":"The four criteria, Task 1 (charts, process, maps, letters), Task 2 essay structure, planning & checking.",
  "4":"Parts 1–3, the cue card, idiomatic language, pronunciation and the Speaking Timer Trainer.",
  "5":"Mock schedule, error-log method, Mock Test Mode, Mistake Notebook and the Exam-Day Guide.",
};

/* ---------- module structure content (inside Reference accordion) ---------- */
function structureInnerHTML(m){
  const st = m.structure;
  if (!st) return "";
  const tables = (st.tables || []).map(t => `
    <h4>${t.title}</h4>
    <table><thead><tr>${t.headers.map(h => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${t.rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>
    ${t.note ? `<p class="small struct-note">${t.note}</p>` : ""}`).join("");
  const lists = (st.lists || []).map(l => `
    <h4>${l.title}</h4>
    <ul>${l.items.map(i => `<li>${i}</li>`).join("")}</ul>`).join("");
  return `
    <div class="pte-card-kicker">Module Structure</div>
    <h3>Exam format, question types &amp; marks</h3>
    <div class="struct-body" id="struct-${safe(m.id)}">
      <div class="lesson-body">
        ${st.intro ? `<p>${st.intro}</p>` : ""}
        ${tables}${lists}
        ${st.marks ? `<blockquote><strong>Marks:</strong> ${st.marks}</blockquote>` : ""}
      </div>
    </div>`;
}

/* ---------- PTE-style module layout (2026-12-05) ---------- */
const stripTags = html => { const d = document.createElement("div"); d.innerHTML = html; return d.textContent.replace(/\s+/g," ").trim(); };
function objectiveOf(l){
  const match = l.html.match(/<strong>Objective:<\/strong>([\s\S]*?)<\/p>/);
  return match ? stripTags(match[1]) : "";
}
function lessonParts(l){
  const parts = ["Teach"];
  if (/Practice task/i.test(l.html)) parts.push("Practice task");
  if (/Homework/i.test(l.html)) parts.push("Homework");
  return parts.join(" · ");
}
const PRIO_BADGE = {top:["Top","badge-critical"], high:["High","badge-high"], med:["Medium","badge-medhigh"], low:["Low","badge-low"]};

function pteBandHTML(m){
  const p = moduleProgress(m);
  const tools = m.tasks.length + (m.id==="4" ? 1 : 0) + ((m.id==="2"||m.id==="5") ? (D.readingMocks||[]).length : 0);
  return `
  <div class="pte-band">
    <div class="pte-band-main">
      <div class="pte-kicker">${m.pte.kicker}</div>
      <h1>${m.pte.title}</h1>
      <p class="pte-summary">${m.pte.summary}</p>
      <div class="pte-focus"><strong>Focus:</strong> ${m.pte.focus}</div>
    </div>
    <div class="pte-band-side">
      <div class="pte-progress-box">
        ${ringSVG(p.pct, themeOf(m.id).a)}
        <div><div class="pte-progress-title">${m.name} Progress</div>
        <div class="pte-progress-sub">${p.done} / ${p.total} lessons · ${m.flashcards.length} cards · ${m.quiz.length} quiz · ${tools} tools</div></div>
      </div>
    </div>
    <div class="subnav pte-subnav">
      <button class="sub-btn active" data-sub="lessons">📖 Lessons (${String(m.lessons.length).padStart(2,"0")})</button>
      <button class="sub-btn" data-sub="tasks">✍️ Practice Tasks (${m.tasks.length})</button>
      <button class="sub-btn" data-sub="cards">🃏 Flashcards (${m.flashcards.length})</button>
      <button class="sub-btn" data-sub="quiz">❓ Module Quiz (${m.quiz.length})</button>
      ${(m.id==="2"||m.id==="5") ? `<button class="sub-btn" data-sub="readingmocks">📚 Reading Mocks (${(D.readingMocks||[]).length})</button>` : ""}
      ${m.id==="4" ? '<button class="sub-btn" data-sub="timer">⏱️ Speaking Timer</button>' : ""}
      ${m.id==="5" ? '<button class="sub-btn" data-sub="tools">🛠️ Score Tracker & Notebook</button>' : ""}
    </div>
  </div>`;
}

/* ---------- "Start here" strip: 3 quick facts + next lesson ---------- */
function startHereHTML(m){
  const p = moduleProgress(m);
  const next = firstIncomplete(m);
  const facts = m.pte.kicker.split("·").map(s => s.trim()).filter(Boolean);
  const fallback = [`${m.lessons.length} lessons`, `${m.flashcards.length} flashcards`, `${m.quiz.length} quiz questions`];
  while (facts.length < 3) facts.push(fallback[facts.length]);
  const factChips = facts.slice(0,3).map(f => `<span class="sh-fact">${f}</span>`).join("");
  const nextBlock = next
    ? `<button class="btn" data-next-lesson="${next.id}">▶ Next lesson: ${next.id} — ${next.title}</button>`
    : `<span class="done-badge">✓ All lessons complete</span> <button class="btn" data-goto-quiz>Take the module quiz →</button>`;
  return `
  <div class="card start-here">
    <div class="sh-main">
      <div class="pte-card-kicker">🚀 Start here</div>
      <div class="sh-facts">${factChips}</div>
      <div class="small">${p.done}/${p.total} lessons done · ${m.flashcards.length} flashcards · ${m.quiz.length} quiz questions</div>
    </div>
    <div class="sh-action">${nextBlock}</div>
  </div>`;
}

function marksMapHTML(m){
  const cards = m.pte.marks.map(c => `
    <div class="mm-card">
      <div class="mm-top"><span class="mm-name">${c.name}</span><span class="mm-badge">${c.badge}</span></div>
      <div class="mm-tag">${c.tag}</div>
      <div class="mm-bar"><i style="width:${c.pct}%"></i></div>
      <p class="mm-strategy">${c.strategy}</p>
    </div>`).join("");
  return `
  <div class="card pte-card">
    <div class="pte-card-kicker">Module Strategy · Marks Map</div>
    <h2>${m.pte.marksTitle}</h2>
    <p class="pte-card-intro">${m.pte.marksIntro}</p>
    <div class="mm-grid">${cards}</div>
    <h3>${m.pte.timecaps.title}</h3>
    <div class="lesson-body"><table>
      <thead><tr>${m.pte.timecaps.headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead>
      <tbody>${m.pte.timecaps.rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div>
  </div>`;
}

function goldenRulesHTML(m){
  return `
  <div class="card pte-card">
    <h2>⭐ ${m.name} Golden Rules</h2>
    <div class="rules-grid">${m.pte.rules.map((r,i)=>`
      <div class="rule-card"><div class="rule-num">Rule 0${i+1}</div><div class="rule-title">${r.title}</div><p>${r.text}</p></div>`).join("")}
    </div>
  </div>`;
}

function glanceInnerHTML(m){
  const rows = m.pte.glance.rows.map(r => {
    const [label, cls] = PRIO_BADGE[r.prio] || PRIO_BADGE.med;
    return `<tr class="glance-row" data-glance-lesson="${r.lesson}" title="Open Lesson ${r.lesson}">
      <td class="glance-task">${r.task} <span class="glance-arrow">↗</span></td><td>${r.qs}</td>
      <td><span class="badge ${cls}">${label}</span></td><td>${r.note}</td></tr>`;
  }).join("");
  return `
    <div class="pte-card-kicker">Quick Reference</div>
    <h3>All Tasks at a Glance</h3>
    <p class="pte-card-intro">Select any row to open its lesson.</p>
    <div class="lesson-body"><table>
      <thead><tr>${m.pte.glance.headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}

/* ---------- Reference accordion: glance + structure, tucked away ---------- */
function referenceHTML(m){
  return `
  <div class="card ref-card">
    <button class="ref-head" data-ref-toggle="${safe(m.id)}" aria-expanded="false">
      <span class="ref-title">📚 Reference — structure, marks &amp; tables</span>
      <span class="ref-chev" aria-hidden="true">▸</span>
    </button>
    <div class="ref-body" id="ref-${safe(m.id)}" style="display:none">
      <div class="ref-block">${glanceInnerHTML(m)}</div>
      <div class="ref-block">${structureInnerHTML(m)}</div>
    </div>
  </div>`;
}

function lessonCardsHTML(m){
  return m.lessons.map(l => `
    <div class="pte-lesson-card" data-lesson="${l.id}" data-done="${S.done[l.id] ? "1" : "0"}">
      <div class="plc-top"><span class="plc-title">${l.title}</span>
        ${S.done[l.id] ? '<span class="done-badge">✓ Done</span>' : '<span class="badge badge-low">To do</span>'}</div>
      <div class="plc-meta">Lesson ${l.id} · ${m.name}</div>
      <p class="plc-obj">${objectiveOf(l)}</p>
      <div class="plc-foot"><span class="plc-parts">${lessonParts(l)}</span><span class="plc-start">Start Lesson →</span></div>
    </div>`).join("");
}

function renderModule(m){
  clearLessonTimer();
  const page = $("#page-m"+safe(m.id));
  applyTheme(page, m.id);
  page.innerHTML = `
    ${pteBandHTML(m)}
    <div class="subpage show" data-page="lessons">
      <div class="pte-sections">
        ${startHereHTML(m)}
        ${m.id==="1" ? listeningHubHTML() : ""}
        ${marksMapHTML(m)}
        ${goldenRulesHTML(m)}
        <h2 class="section-title">${m.name} Lessons (${m.lessons.length})</h2>
        <p class="section-sub">Select any lesson card to open its full method, practice task and homework.</p>
        <div class="lesson-filters">
          <button class="filter-pill active" data-filter="all">All (${m.lessons.length})</button>
          <button class="filter-pill" data-filter="todo">To do</button>
          <button class="filter-pill" data-filter="done">Done</button>
        </div>
        <div class="lesson-grid">${lessonCardsHTML(m)}</div>
        ${referenceHTML(m)}
      </div>
      <div class="lesson-view" id="lv-${safe(m.id)}"></div>
    </div>
    <div class="subpage" data-page="cards">${flashcardsHTML(m)}</div>
    <div class="subpage" data-page="quiz">${quizHTML(m)}</div>
    <div class="subpage" data-page="tasks">${m.tasks.map(t=>`<div class="task-card"><h3>${t.title}</h3><div class="lesson-body">${t.html}</div></div>`).join("") || '<p class="small">Practice tasks for this module live inside the lessons.</p>'}</div>
    ${(m.id==="2"||m.id==="5") ? `<div class="subpage" data-page="readingmocks">${readingMocksHTML()}</div>` : ""}
    ${m.id==="4" ? `<div class="subpage" data-page="timer">${timerHTML()}</div>` : ""}
    ${m.id==="5" ? `<div class="subpage" data-page="tools">${toolsHTML()}</div>` : ""}
  `;
  // "Start here" next-lesson button → open first incomplete lesson
  const nextBtn = $("[data-next-lesson]", page);
  if (nextBtn) nextBtn.onclick = () => openLesson(m, nextBtn.dataset.nextLesson);
  // module complete → jump to quiz subpage
  const quizBtn = $("[data-goto-quiz]", page);
  if (quizBtn) quizBtn.onclick = () => {
    $$(".sub-btn", page).forEach(x => x.classList.toggle("active", x.dataset.sub === "quiz"));
    $$(".subpage", page).forEach(pg => pg.classList.toggle("show", pg.dataset.page === "quiz"));
  };
  // Reference accordion toggle (closed by default)
  const refBtn = $("[data-ref-toggle]", page);
  if (refBtn) refBtn.onclick = () => {
    const body = $("#ref-"+safe(m.id), page);
    const opening = body.style.display === "none";
    body.style.display = opening ? "" : "none";
    refBtn.setAttribute("aria-expanded", opening ? "true" : "false");
    refBtn.querySelector(".ref-chev").textContent = opening ? "▾" : "▸";
  };
  // subnav
  $$(".sub-btn", page).forEach(b => b.onclick = () => {
    if (window.ScoreCraftListeningAutosave) ScoreCraftListeningAutosave.pauseAndSave();
    $$(".sub-btn", page).forEach(x => x.classList.toggle("active", x===b));
    $$(".subpage", page).forEach(p => p.classList.toggle("show", p.dataset.page===b.dataset.sub));
  });
  // lessons
  $$(".pte-lesson-card", page).forEach(c => c.onclick = () => openLesson(m, c.dataset.lesson));
  // glance table rows → open lesson
  $$(".glance-row", page).forEach(r => r.onclick = () => openLesson(m, r.dataset.glanceLesson));
  // lesson filters
  $$(".filter-pill", page).forEach(b => b.onclick = () => {
    $$(".filter-pill", page).forEach(x => x.classList.toggle("active", x===b));
    const f = b.dataset.filter;
    $$(".pte-lesson-card", page).forEach(c => {
      c.style.display = (f==="all" || (f==="done" && c.dataset.done==="1") || (f==="todo" && c.dataset.done==="0")) ? "" : "none";
    });
  });
  wireFlashcards(m); wireQuiz(m);
  if (m.id==="2" || m.id==="5") wireReadingMocks(page);
  if (m.id==="4") wireTimer();
  if (m.id==="5") wireTools();
}

/* ---------- lesson view (PTE lesson-page format, 2026-12-05) ---------- */
let lessonTimerInt = null;
function clearLessonTimer(){ if (lessonTimerInt) { clearInterval(lessonTimerInt); lessonTimerInt = null; } }
function beep(){
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.start(); o.stop(ctx.currentTime + 0.6);
  } catch(e) {}
}
const SKILL_SCORES = {"0":"All four skills","0.5":"All four skills","1":"Listening","2":"Reading","3":"Writing","4":"Speaking","5":"All four skills"};

function lessonViewHTML(m, l){
  const b = l.blocks;
  const done = !!S.done[l.id];
  const completeLabel = done ? "✓ Completed — tap to undo" : "✓ Mark Lesson Complete";
  const scoring = b.scoring.length ? b.scoring.join("") :
    (m.structure && m.structure.marks ? `<p>${m.structure.marks}</p>` : `<p>${b.objective}</p>`);
  const whatParas = b.what.length ? b.what.join("") : "";
  const stepsHTML = b.steps.length
    ? `<ol class="lv-steps">${b.steps.map((s,i)=>`<li><span class="lv-step-num">${String(i+1).padStart(2,"0")}</span><span>${s}</span></li>`).join("")}</ol>`
    : "";
  const moreHTML = b.moreTeach.length
    ? `<details class="lv-details"><summary>📖 Full explanation</summary><div class="lesson-body lv-more">${b.moreTeach.join("")}</div></details>`
    : "";
  const warnHTML = b.warning ? `
    <div class="lv-warn"><strong>⚠ Watch out:</strong> <span>${b.warning}</span></div>` : "";
  const exampleHTML = b.example.length ? `
    <div class="card lv-card">
      <div class="pte-card-kicker">⚖ Worked Example</div>
      <div class="lesson-body">${b.example.map((e,i)=> i===0 && !/^</.test(e) ? `<p>${e}</p>` : e).join("")}</div>
    </div>` : "";
  let tablesHTML = "";
  if (b.tables.length === 1) {
    tablesHTML = `
    <div class="card lv-card">
      <div class="pte-card-kicker">📋 Reference Table</div>
      <div class="lesson-body">${b.tables[0]}</div>
    </div>`;
  } else if (b.tables.length > 1) {
    tablesHTML = `<details class="lv-details lv-tables-details"><summary>📋 Reference tables (${b.tables.length})</summary>${
      b.tables.map(t => `<div class="card lv-card"><div class="lesson-body">${t}</div></div>`).join("")}</details>`;
  }
  const tipsHTML = b.tips.length ? `<ul class="lv-tips">${b.tips.map(t=>`<li>✓ ${t}</li>`).join("")}</ul>` : `<p class="small">Follow the method steps above exactly.</p>`;
  const mistakesHTML = b.mistakes.length ? `<ul class="lv-mistakes">${b.mistakes.map(t=>`<li>${t}</li>`).join("")}</ul>` : `<p class="small">No traps flagged in this lesson — the method steps are the safety net.</p>`;
  const checks = S.lessonChecks[l.id] || {};
  const checklistHTML = b.checklist.map((c,i)=>`
    <label class="lv-check-item"><input type="checkbox" data-lcheck="${l.id}:${i}" ${checks[i]?"checked":""}><span>${c}</span></label>`).join("");
  const idx = m.lessons.findIndex(x => x.id===l.id);
  const next = m.lessons[idx+1];
  const wcHint = m.id==="3" ? `<div class="small">Word targets: Task 1 ≥ 150 words · Task 2 ≥ 250 words (copied question words are discounted).</div>` : "";

  /* ---- assemble numbered sections (only those with content) ---- */
  const sections = [];
  sections.push({key:"what", label:"What & Why", html: `
    <div class="lv-grid2">
      <div class="card lv-card"><h3>What This Lesson Is</h3>
        <div class="lesson-body"><p>${b.objective}</p>${whatParas}</div></div>
      <div class="card lv-card"><h3>Scoring — Why It Matters</h3>
        <div class="lesson-body">${scoring}</div>
        ${b.keyFact ? `<div class="lv-keyfact">${b.keyFact}</div>` : ""}</div>
    </div>`});
  if (stepsHTML || moreHTML || warnHTML) {
    sections.push({key:"method", label:"Method", html: `
    <div class="card lv-card"><h3>${b.methodTitle}</h3>${stepsHTML}${moreHTML}</div>
    ${warnHTML}`});
  }
  if (exampleHTML || tablesHTML) {
    sections.push({key:"examples", label:"Examples", html: exampleHTML + tablesHTML});
  }
  sections.push({key:"tips", label:"Tips & Mistakes", html: `
    <div class="lv-grid2">
      <div class="card lv-card"><h3>💡 Key Tips</h3>${tipsHTML}</div>
      <div class="card lv-card lv-mistakes-card"><h3>⚠ Common Mistakes</h3>${mistakesHTML}</div>
    </div>`});
  sections.push({key:"drill", label:"Drill", html: `
    <div class="card lv-card lv-drill">
      <div class="pte-card-kicker">⏱ Micro-Drill · Pause &amp; Do Now</div>
      <h3>${b.drill.title}</h3>
      <div class="lv-drill-flex">
        <div class="lesson-body lv-drill-text"><p>${b.drill.text}</p></div>
        <div class="lv-timer-box">
          <div class="small">Drill Timer</div>
          <div class="lv-timer-display" data-lv-timer>${String(b.drill.minutes).padStart(2,"0")}:00</div>
          <div class="lv-timer-btns">
            <button class="btn small-btn" data-lv-timer-start>▶ Start Timer</button>
            <button class="btn ghost small-btn" data-lv-timer-reset>Reset</button>
          </div>
        </div>
      </div>
    </div>`});
  sections.push({key:"turn", label:"Your Turn", html: `
    <div class="card lv-card">
      <div class="pte-card-kicker">✍️ Practice Pad · Saved Automatically</div>
      <h3>${m.id==="3" ? "Draft Pad — live word counter" : "Notes Pad"}</h3>
      ${wcHint}
      <div class="lv-pad-stats"><span>Word Count <strong data-lv-wc>0</strong></span></div>
      <textarea class="note lv-pad" data-lv-pad placeholder="${m.id==="3" ? "Draft your answer here — watch the word count as you write…" : "Write your drill answers / notes here…"}">${(S.pads[l.id]||"").replace(/</g,"&lt;")}</textarea>
      <h4 style="margin-top:14px">Homework Checklist</h4>
      <div class="lv-checklist">${checklistHTML}</div>
    </div>`});

  const tocHTML = `
    <div class="card lv-toc">
      <div class="pte-card-kicker">In this lesson</div>
      <div class="lv-toc-links">${sections.map((s,i)=>`<button class="lv-toc-link" data-lv-toc="${s.key}">${i+1} · ${s.label}</button>`).join("")}</div>
    </div>`;
  const bodyHTML = sections.map((s,i)=>`
    <section class="lv-sec" id="lv-${safe(l.id)}-${s.key}">
      <h2 class="lv-sec-title"><span class="lv-sec-num">${i+1}</span> ${s.label}</h2>
      ${s.html}
    </section>`).join("");

  return `
  <div class="lv">
    <div class="lv-band">
      <div class="lv-band-top">
        <div class="lv-badges"><span class="lv-badge">LESSON ${l.id}</span><span class="lv-badge alt">${m.name.toUpperCase()}</span></div>
        <button class="lv-complete-top" data-lv-done>${completeLabel}</button>
      </div>
      <h1>${l.title}</h1>
      <div class="lv-meta">${m.name} · ⏱ ${b.drill.minutes} min drill · Scores ${SKILL_SCORES[m.id] || m.name}</div>
    </div>

    ${tocHTML}
    ${bodyHTML}

    <div class="lv-footer">
      <button class="btn ghost small-btn" data-lv-back>← All ${m.name} Lessons</button>
      <button class="btn" data-lv-done>${completeLabel}</button>
      ${next ? `<button class="btn ghost small-btn" data-lv-next="${next.id}">Lesson ${next.id} →</button>` : `<span class="small">Last lesson in module</span>`}
    </div>
  </div>`;
}

function openLesson(m, lid){
  clearLessonTimer();
  const l = m.lessons.find(x => x.id===lid);
  const view = $("#lv-"+safe(m.id));
  if (!l.blocks) { // fallback: original plain rendering
    view.innerHTML = `
      <span class="back-link" id="back-${safe(m.id)}">← All lessons</span>
      <div class="card"><h2>Lesson ${l.id} — ${l.title}</h2><div class="lesson-body">${l.html}</div>
      <div class="complete-row">
        <button class="btn" id="done-${safe(m.id)}">${S.done[l.id] ? "✓ Completed — tap to undo" : "Mark lesson complete"}</button>
        <span class="small">Completing lessons fills your dashboard progress ring.</span>
      </div></div>`;
    view.classList.add("show");
    $(".pte-sections", $("#page-m"+safe(m.id))).style.display = "none";
    $("#back-"+safe(m.id)).onclick = () => { view.classList.remove("show"); $(".pte-sections", $("#page-m"+safe(m.id))).style.display = ""; };
    $("#done-"+safe(m.id)).onclick = () => { S.done[l.id] = !S.done[l.id]; save(); renderModule(m); renderDashboard(); openLesson(m, lid); };
    view.scrollIntoView && view.scrollIntoView({behavior:"smooth"});
    return;
  }
  view.innerHTML = lessonViewHTML(m, l);
  view.classList.add("show");
  $(".pte-sections", $("#page-m"+safe(m.id))).style.display = "none";

  const back = () => { clearLessonTimer(); view.classList.remove("show"); $(".pte-sections", $("#page-m"+safe(m.id))).style.display = ""; };
  $("[data-lv-back]", view).onclick = back;
  $$("[data-lv-done]", view).forEach(btn => btn.onclick = () => {
    S.done[l.id] = !S.done[l.id]; save();
    renderModule(m); renderDashboard();
    openLesson(m, lid);
  });
  const nextBtn = $("[data-lv-next]", view);
  if (nextBtn) nextBtn.onclick = () => openLesson(m, nextBtn.dataset.lvNext);

  // "In this lesson" TOC → jump to section
  $$("[data-lv-toc]", view).forEach(btn => btn.onclick = () => {
    const sec = $("#lv-"+safe(l.id)+"-"+btn.dataset.lvToc, view);
    if (sec && sec.scrollIntoView) sec.scrollIntoView({behavior:"smooth"});
  });

  // drill timer
  const disp = $("[data-lv-timer]", view);
  const startBtn = $("[data-lv-timer-start]", view);
  const total = l.blocks.drill.minutes * 60;
  let left = total, running = false;
  const fmt = s => `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
  const paint = () => { disp.textContent = fmt(Math.max(left,0)); };
  startBtn.onclick = () => {
    if (running) { clearLessonTimer(); running = false; startBtn.textContent = "▶ Resume"; return; }
    running = true; startBtn.textContent = "⏸ Pause";
    lessonTimerInt = setInterval(() => {
      left--; paint();
      if (left <= 0) {
        clearLessonTimer(); running = false; startBtn.textContent = "▶ Start Timer";
        disp.classList.add("lv-timer-done"); beep();
        setTimeout(() => disp.classList.remove("lv-timer-done"), 3000);
      }
    }, 1000);
  };
  $("[data-lv-timer-reset]", view).onclick = () => {
    clearLessonTimer(); running = false; left = total; paint(); startBtn.textContent = "▶ Start Timer";
  };

  // practice pad + word counter
  const pad = $("[data-lv-pad]", view), wc = $("[data-lv-wc]", view);
  const countWords = () => { wc.textContent = (pad.value.trim().match(/\S+/g) || []).length; };
  pad.oninput = () => { S.pads[l.id] = pad.value; save(); countWords(); };
  countWords();

  // homework checklist
  $$("[data-lcheck]", view).forEach(cb => cb.onchange = () => {
    const [lid2, idx2] = cb.dataset.lcheck.split(":");
    S.lessonChecks[lid2] = S.lessonChecks[lid2] || {};
    S.lessonChecks[lid2][idx2] = cb.checked; save();
  });

  view.scrollIntoView && view.scrollIntoView({behavior:"smooth"});
}

/* ---------- flashcards ---------- */
function flashcardsHTML(m){
  if (!m.flashcards.length) return '<p class="small">No flashcards in this module yet.</p>';
  return `<div class="flash-wrap">
    <div class="flashcard" id="fc-${safe(m.id)}"><div class="flash-inner">
      <div class="flash-face flash-front"><div class="tag">Question · tap to flip</div><div class="txt" id="fcq-${safe(m.id)}"></div></div>
      <div class="flash-face flash-back"><div class="tag">Answer</div><div class="txt" id="fca-${safe(m.id)}"></div></div>
    </div></div>
    <div class="flash-nav">
      <button class="btn ghost small-btn" id="fcprev-${safe(m.id)}">← Prev</button>
      <span class="small" id="fccount-${safe(m.id)}"></span>
      <button class="btn small-btn" id="fcnext-${safe(m.id)}">Next →</button>
    </div>
    <div style="text-align:center;margin-top:10px"><button class="btn ghost small-btn" id="fcshuffle-${safe(m.id)}">🔀 Shuffle</button></div>
  </div>`;
}
function wireFlashcards(m){
  if (!m.flashcards.length) return;
  let order = m.flashcards.map((_,i)=>i), pos = 0;
  const card = $("#fc-"+safe(m.id));
  const show = () => {
    const c = m.flashcards[order[pos]];
    $("#fcq-"+safe(m.id)).textContent = c.front;
    $("#fca-"+safe(m.id)).textContent = c.back;
    $("#fccount-"+safe(m.id)).textContent = `${pos+1} / ${order.length}`;
    card.classList.remove("flipped");
  };
  card.onclick = () => card.classList.toggle("flipped");
  $("#fcnext-"+safe(m.id)).onclick = e => { e.stopPropagation(); pos = (pos+1)%order.length; show(); };
  $("#fcprev-"+safe(m.id)).onclick = e => { e.stopPropagation(); pos = (pos-1+order.length)%order.length; show(); };
  $("#fcshuffle-"+safe(m.id)).onclick = () => { order.sort(()=>Math.random()-.5); pos = 0; show(); };
  show();
}

/* ---------- quiz ---------- */
function quizHTML(m){
  if (!m.quiz.length) return '<p class="small">No quiz in this module yet.</p>';
  const best = S.quiz[m.id];
  return `<p class="small" style="margin-top:8px">Answer all ${m.quiz.length} questions, then submit. ${best ? `Best score so far: <strong>${best.score}/${best.total}</strong>` : ""}</p>` +
    m.quiz.map((q,qi) => `<div class="quiz-q"><div class="qtext">${qi+1}. ${q.q}</div>
      ${q.options.map((o,oi)=>`<button class="opt" data-q="${qi}" data-o="${oi}">${"ABCD"[oi]}) ${o}</button>`).join("")}
      <div class="why" id="why-${safe(m.id)}-${qi}"></div></div>`).join("") +
    `<div style="text-align:center;margin-top:18px"><button class="btn" id="quizsubmit-${safe(m.id)}">Submit quiz</button>
     <div class="score-banner" id="quizscore-${safe(m.id)}"></div></div>`;
}
function wireQuiz(m){
  if (!m.quiz.length) return;
  const picks = {};
  $$(".opt", $("#page-m"+safe(m.id))).forEach(b => b.onclick = () => {
    picks[b.dataset.q] = parseInt(b.dataset.o, 10);
    $$(`.opt[data-q="${b.dataset.q}"]`, $("#page-m"+safe(m.id))).forEach(x => x.classList.toggle("sel", x===b));
  });
  $("#quizsubmit-"+safe(m.id)).onclick = () => {
    let score = 0;
    m.quiz.forEach((q,qi) => {
      const opts = $$(`.opt[data-q="${qi}"]`, $("#page-m"+safe(m.id)));
      opts.forEach((x,oi) => {
        x.classList.remove("sel");
        if (oi === q.answer) x.classList.add("correct");
        else if (picks[qi] === oi) x.classList.add("wrong");
      });
      if (picks[qi] === q.answer) score++;
      const why = $("#why-"+safe(m.id)+"-"+qi);
      why.textContent = "💡 " + q.why; why.classList.add("show");
    });
    const prev = S.quiz[m.id];
    if (!prev || score > prev.score) { S.quiz[m.id] = {score, total: m.quiz.length}; save(); }
    $("#quizscore-"+safe(m.id)).textContent = `Score: ${score}/${m.quiz.length} ${score===m.quiz.length ? "🏆 Perfect!" : score>=m.quiz.length*0.7 ? "👍 Strong!" : "— review the explanations above"}`;
    const qs=$("#quizscore-"+safe(m.id)); qs.scrollIntoView && qs.scrollIntoView({behavior:"smooth"});
  };
}

/* ---------- speaking timer ---------- */
function timerHTML(){
  return `<div class="card" style="margin-top:14px"><h2>⏱️ Speaking Timer Trainer</h2>
    <p class="small">Part 2 routine: <strong>1 minute prep</strong> (keyword trail) → <strong>2 minutes talk</strong>. Press start and speak out loud.</p>
    <div class="timer-phase" id="timerPhase">Ready</div>
    <div class="timer-display" id="timerDisplay">1:00</div>
    <div style="text-align:center;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
      <button class="btn" id="timerStart">▶ Start Part 2 routine</button>
      <button class="btn ghost" id="timerReset">Reset</button>
    </div>
    <p class="small" style="text-align:center;margin-top:12px">Also try: Part 1 answers in 20–30 seconds each · Part 3 answers with OREC (Opinion → Reason → Example → Conclusion).</p></div>`;
}
let timerInt = null;
function wireTimer(){
  const disp = $("#timerDisplay"), phase = $("#timerPhase");
  const fmt = s => `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`;
  const run = (secs, label, next) => {
    phase.textContent = label; let left = secs; disp.textContent = fmt(left);
    timerInt = setInterval(() => {
      left--; disp.textContent = fmt(Math.max(left,0));
      if (left <= 0) { clearInterval(timerInt); if (next) next(); else { phase.textContent = "Done ✓"; } }
    }, 1000);
  };
  $("#timerStart").onclick = () => {
    clearInterval(timerInt);
    run(60, "Prep — keyword trail", () => run(120, "Talk — keep going!"));
  };
  $("#timerReset").onclick = () => { clearInterval(timerInt); phase.textContent = "Ready"; disp.textContent = "1:00"; };
}

/* ---------- mock tools ---------- */
function toolsHTML(){
  const rows = Array.from({length:8},(_,w) => `<tr><td>Week ${w+1}</td>${["L","R","W","S"].map(s=>{
      const k = `w${w+1}-${s}`; return `<td><input data-mock="${k}" type="number" step="0.5" min="0" max="9" value="${S.mockScores[k]||""}" placeholder="—"></td>`;}).join("")}<td data-mockavg="${w+1}">—</td></tr>`).join("");
  const notes = S.notes.map((n,i) => `<div class="note-entry"><div class="when">${n.when} · ${n.code||"note"}</div>${n.text}
    <button class="btn ghost small-btn" data-delnote="${i}" style="float:right">✕</button></div>`).join("");
  return `<div class="card" style="margin-top:14px"><h2>📈 8-week mock score tracker</h2>
    <p class="small">Enter each mock's band per skill. Overall uses the IELTS rounding rule. Ready = target hit on 2 separate mocks.</p>
    <table class="data"><tr><th>Week</th><th>Listening</th><th>Reading</th><th>Writing</th><th>Speaking</th><th>Overall</th></tr>${rows}</table></div>
  <div class="card" style="margin-top:14px"><h2>📓 Mistake notebook</h2>
    <p class="small">Log every error with its code (SP spelling · PL plural · TF true/false · KW keyword · TM time · AR article · TN tense · CO cohesion...). Review every Sunday — 60–70% of lost marks come from 2–3 error types.</p>
    <div class="calc-row"><div class="field"><label>Error code</label><input id="noteCode" placeholder="e.g. SP"></div></div>
    <textarea class="note" id="noteText" placeholder="What went wrong, and what will you do next time?"></textarea>
    <div style="margin-top:10px"><button class="btn" id="noteAdd">Add entry</button></div>
    <div id="noteList">${notes || '<p class="small" style="margin-top:10px">No entries yet — your first mock will fill this.</p>'}</div></div>`;
}
function wireTools(){
  const updAvg = () => {
    for (let w=1; w<=8; w++){
      const vals = ["L","R","W","S"].map(s => parseFloat(S.mockScores[`w${w}-${s}`]));
      const cell = $(`[data-mockavg="${w}"]`);
      cell.textContent = vals.every(v => !isNaN(v)) ? overallBand(...vals).band : "—";
    }
  };
  $$("[data-mock]").forEach(inp => inp.oninput = () => { S.mockScores[inp.dataset.mock] = inp.value; save(); updAvg(); });
  updAvg();
  $("#noteAdd").onclick = () => {
    const text = $("#noteText").value.trim(); if (!text) return;
    S.notes.unshift({when: new Date().toLocaleDateString("en-IN"), code: $("#noteCode").value.trim().toUpperCase(), text});
    save(); renderModule(D.modules.find(m=>m.id==="5"));
  };
  $$("[data-delnote]").forEach(b => b.onclick = () => { S.notes.splice(parseInt(b.dataset.delnote,10),1); save(); renderModule(D.modules.find(m=>m.id==="5")); });
}


/* ---------- original Reading mocks (ScoreCraft, 2026-12-13) ---------- */
/* All passages/questions in D.readingMocks are original material written for
   IELTS Mastery — not taken from any published IELTS test. */
let readingTimers = [];
function clearReadingTimers(){ readingTimers.forEach(t => clearInterval(t)); readingTimers = []; }
const escHTML = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const normAns = s => String(s||"").toLowerCase().replace(/[₹.,'’"]/g,"").replace(/\s+/g," ").trim();
function readingMocksHTML(){
  const mocks = D.readingMocks || [];
  if (!mocks.length) return '<p class="small">No reading mocks yet.</p>';
  const cards = mocks.map(mk => {
    const qs = mk.passages.reduce((n,p) => n + p.groups.reduce((k,g) => k + g.questions.length, 0), 0);
    const best = S.readingMocks[mk.id];
    return `<div class="rm-card">
      <div class="pte-card-kicker">${escHTML(mk.kind)} · ${mk.passages.length} ${mk.kind==="Academic" ? "passages" : "sections"} · ${qs} questions · ${mk.minutes} minutes</div>
      <h3>${escHTML(mk.title)}</h3>
      <p class="small">${escHTML(mk.intro)}</p>
      <ul class="rm-passage-list">${mk.passages.map(p => `<li>${escHTML(p.title)}</li>`).join("")}</ul>
      ${best ? `<p class="small"><strong>Best so far: ${best.score}/${best.total} · Band ${best.band}</strong> (${escHTML(best.date||"")})</p>` : ""}
      <button class="btn" data-rm-start="${mk.id}">Start this mock →</button>
    </div>`;
  }).join("");
  return `<div class="card rm-intro">
      <div class="pte-card-kicker">📚 Original ScoreCraft material</div>
      <h2>Reading Mock Tests — written for IELTS Mastery</h2>
      <p class="small">${escHTML(D.readingMocksNote || "Original passages and questions with full answer keys and explanations.")}</p>
      <p class="small">Question types, timing and marking follow the real exam: True/False/Not Given, Yes/No/Not Given, matching headings/information/features, multiple choice, summary/table completion and short answers. Answer every question — there is no penalty for guessing — then submit for your score, band estimate and an explanation for every answer.</p>
    </div>
    <div class="rm-grid">${cards}</div>
    <div class="rm-work"></div>`;
}
function wireReadingMocks(page){
  const work = $(".rm-work", page);
  if (!work) return;
  $$("[data-rm-start]", page).forEach(b => b.onclick = () => {
    const mk = (D.readingMocks||[]).find(x => x.id === b.dataset.rmStart);
    if (mk) renderReadingMock(page, work, mk);
  });
}
function renderReadingMock(page, work, mk){
  clearReadingTimers();
  const picks = {};   // question n -> chosen option index (choice) 
  let submitted = false;
  const groupHTML = (p, g) => {
    const shared = g.options || null;
    const optPrefix = (o, oi) => (shared || /^[A-D]\.\s/.test(o) || /^[A-Z]$/.test(o) || /^[ivx]+$/.test(o) || oi > 3) ? "" : "ABCD"[oi] + ") ";
    const qs = g.questions.map(q => {
      const opts = q.options || shared;
      const body = opts
        ? opts.map((o,oi) => `<button class="opt rm-opt" data-rm-q="${q.n}" data-rm-o="${oi}">${optPrefix(o,oi)}${escHTML(o)}</button>`).join("")
        : `<input class="rm-input" data-rm-text="${q.n}" type="text" autocomplete="off" placeholder="Type your answer (watch the word limit)">`;
      return `<div class="quiz-q rm-q" data-rm-wrap="${q.n}">
        <div class="qtext">${q.n}. ${escHTML(q.prompt)}</div>${body}
        <div class="why" data-rm-why="${q.n}"></div></div>`;
    }).join("");
    const refBox = g.referenceItems ? `<div class="rm-options-box"><strong>${escHTML(g.referenceBoxTitle || "")}</strong>${g.referenceItems.map(it => `<div>${escHTML(it.key)}. ${escHTML(it.label)}</div>`).join("")}</div>` : "";
    const summary = g.summaryText ? `<div class="rm-options-box"><strong>${escHTML(g.summaryTitle || "")}</strong><p class="rm-summary">${escHTML(g.summaryText)}</p></div>` : "";
    const table = g.tableRows ? `<div class="rm-options-box"><strong>${escHTML(g.tableTitle || "")}</strong><table class="data rm-table"><thead><tr>${(g.tableHeaders || []).map(h => `<th>${escHTML(h)}</th>`).join("")}</tr></thead><tbody>${g.tableRows.map(r => `<tr>${r.map(c => `<td>${escHTML(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : "";
    return `<div class="rm-group"><h4>${escHTML(g.type)}</h4>
      <p class="small rm-instruction">${escHTML(g.instruction)}</p>
      ${shared ? `<div class="rm-options-box">${shared.map(o => `<div>${escHTML(o)}</div>`).join("")}</div>` : ""}
      ${refBox}${summary}${table}
      ${qs}</div>`;
  };
  work.innerHTML = `
    <div class="card rm-head">
      <div class="pte-card-kicker">${escHTML(mk.kind)} Reading · ${mk.minutes} minutes · 40 questions</div>
      <h2>${escHTML(mk.title)}</h2>
      <p class="small">${escHTML(mk.intro)}</p>
      <div class="rm-timer-row">
        <span class="rm-timer" data-rm-timer>${mk.minutes}:00</span>
        <button class="btn small-btn" data-rm-timer-start>▶ Start ${mk.minutes}-minute timer</button>
        <button class="btn ghost small-btn" data-rm-timer-reset>Reset timer</button>
        <span class="small" data-rm-progress>0 / 40 answered</span>
      </div>
      <div class="score-banner" data-rm-result></div>
    </div>
    ${mk.passages.map(p => `
    <div class="rm-passage-block">
      <div class="card rm-passage">
        <div class="pte-card-kicker">${escHTML([p.label,p.subtitle].filter(Boolean).join(" · "))}</div>
        <h3>${escHTML(p.title)}</h3>
        ${p.paragraphs.map(par => `<p><strong>${escHTML(par.label)}</strong>&nbsp;&nbsp;${escHTML(par.text)}</p>`).join("")}
      </div>
      <div class="rm-questions">${p.groups.map(g => groupHTML(p,g)).join("")}</div>
    </div>`).join("")}
    <div style="text-align:center;margin:22px 0">
      <button class="btn" data-rm-submit>Submit mock &amp; see answers</button>
      <button class="btn ghost" data-rm-restart>Restart this mock</button>
      <div class="score-banner" data-rm-result2></div>
    </div>`;
  const allQs = [];
  mk.passages.forEach(p => p.groups.forEach(g => g.questions.forEach(q => allQs.push({p,g,q}))));
  const answeredCount = () => allQs.filter(({q}) =>
    picks[q.n] !== undefined || (($(`[data-rm-text="${q.n}"]`, work)||{}).value||"").trim()).length;
  const paintProgress = () => { $("[data-rm-progress]", work).textContent = `${answeredCount()} / ${allQs.length} answered`; };
  $$(".rm-opt", work).forEach(b => b.onclick = () => {
    if (submitted) return;
    picks[b.dataset.rmQ] = parseInt(b.dataset.rmO, 10);
    $$(`.rm-opt[data-rm-q="${b.dataset.rmQ}"]`, work).forEach(x => x.classList.toggle("sel", x===b));
    paintProgress();
  });
  $$(".rm-input", work).forEach(inp => inp.oninput = paintProgress);
  // timer
  const disp = $("[data-rm-timer]", work), startBtn = $("[data-rm-timer-start]", work);
  let left = mk.minutes*60, running = false, timer = null;
  const fmt = s => `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
  const paint = () => { disp.textContent = fmt(Math.max(left,0)); };
  const stopTimer = () => { if (timer) clearInterval(timer); timer = null; running = false; };
  startBtn.onclick = () => {
    if (running) { stopTimer(); startBtn.textContent = "▶ Resume timer"; return; }
    running = true; startBtn.textContent = "⏸ Pause timer";
    timer = setInterval(() => {
      left--; paint();
      if (left <= 0) { stopTimer(); startBtn.textContent = "⏰ Time up"; beep(); submit(); }
    }, 1000);
    readingTimers.push(timer);
  };
  $("[data-rm-timer-reset]", work).onclick = () => { stopTimer(); left = mk.minutes*60; paint(); startBtn.textContent = `▶ Start ${mk.minutes}-minute timer`; };
  function submit(){
    if (submitted) return;
    submitted = true; stopTimer();
    let score = 0; const perPassage = {};
    allQs.forEach(({p,g,q}) => {
      const opts = q.options || g.options;
      let correct = false, given = "";
      if (opts) {
        correct = picks[q.n] === q.answer;
        given = picks[q.n] !== undefined ? opts[picks[q.n]] : "(no answer)";
        $$(`.rm-opt[data-rm-q="${q.n}"]`, work).forEach((x,oi) => {
          x.classList.remove("sel");
          if (oi === q.answer) x.classList.add("correct");
          else if (picks[q.n] === oi) x.classList.add("wrong");
        });
      } else {
        const inp = $(`[data-rm-text="${q.n}"]`, work);
        given = inp.value.trim() || "(no answer)";
        const accepted = (q.accept && q.accept.length ? q.accept : [q.answer]).map(normAns);
        correct = accepted.includes(normAns(inp.value));
        inp.disabled = true;
        inp.classList.add(correct ? "rm-right" : "rm-wrong-input");
      }
      if (correct) score++;
      perPassage[p.title] = perPassage[p.title] || {got:0,total:0};
      perPassage[p.title].total++; if (correct) perPassage[p.title].got++;
      const answerText = opts ? opts[q.answer] : q.answer;
      const why = $(`[data-rm-why="${q.n}"]`, work);
      why.innerHTML = `${correct ? "✓ Correct" : "✗ Not quite"} — <strong>Answer: ${escHTML(answerText)}</strong>${correct ? "" : ` · You answered: ${escHTML(given)}`}<br>💡 ${escHTML(q.why)}`;
      why.classList.add("show");
    });
    const band = rawToBand(mk.bandKind, score);
    const breakdown = Object.entries(perPassage).map(([t,v]) => `${escHTML(t)}: ${v.got}/${v.total}`).join(" · ");
    const msg = `Score: ${score}/${allQs.length} · Estimated ${escHTML(mk.kind)} Reading Band ${band}<br><span class="small">${breakdown}. Log every miss in your Mistake Notebook, then re-do — don't just re-read.</span>`;
    $("[data-rm-result]", work).innerHTML = msg;
    $("[data-rm-result2]", work).innerHTML = msg;
    const prev = S.readingMocks[mk.id];
    if (!prev || score > prev.score) {
      S.readingMocks[mk.id] = {score, total: allQs.length, band, date: new Date().toLocaleDateString("en-IN")};
      save();
    }
    $("[data-rm-result]", work).scrollIntoView && $("[data-rm-result]", work).scrollIntoView({behavior:"smooth"});
  }
  $("[data-rm-submit]", work).onclick = submit;
  $("[data-rm-restart]", work).onclick = () => renderReadingMock(page, work, mk);
  paint(); paintProgress();
  work.scrollIntoView && work.scrollIntoView({behavior:"smooth"});
}

/* ---------- risky tab ---------- */
function renderRisky(){
  $("#page-risky").innerHTML = `
    <div class="risky-banner"><strong>⚠️ Teacher's judgement section.</strong> Everything on this page is a risky or penalised technique — memorised templates, copied phrases and shortcuts that examiners are trained to spot. Read it to recognise and avoid them, or use at your own judgement as a teacher. These never appear inside the lessons.</div>
    <div class="card"><div class="lesson-body">${D.riskyHtml}</div></div>`;
}


/* ---------- Listening tests embedded in-page (no separate page) ---------- */
function listeningHubHTML(){
  const cards = Array.from({length:20},(_,i)=>{
    const n=i+1;
    let meta="4 parts · 40 questions · ~26 min";
    if (window.ScoreCraftListeningAutosave) {
      const sm=ScoreCraftListeningAutosave.summary(n);
      if (sm.best) meta+=` · Best ${sm.best.score}/${sm.best.total}`;
      else if (sm.answered) meta+=` · ${sm.answered}/40 saved`;
      if (sm.audioTime>1 && !sm.submitted) meta+=` · resume ${String(Math.floor(sm.audioTime/60)).padStart(2,"0")}:${String(Math.floor(sm.audioTime%60)).padStart(2,"0")}`;
    }
    return `<a class="lt-card" style="text-decoration:none;display:block" href="?test=${n}" data-lt-card="${n}" onclick="event.preventDefault();loadListeningTest(${n})"><b>Test ${n}</b><span data-lt-meta="${n}">${meta}</span></a>`;
  }).join("");
  return `<div class="listening-cta" style="display:block"><h2>🎧 Original Listening Tests 1–20 — Full Exam Audio</h2><p>Each test: 4 parts · 40 questions · ~26-minute exam-style audio, written by ScoreCraft so answers can't be copied from Google. Pick a test — it opens right here on this page. Play once, answer as you listen, get your band estimate instantly. Share a test with a ?test=N link, e.g. ?test=1.</p><p style="margin-top:10px">Free assessment &amp; fees: ask on WhatsApp.</p><p><a href="https://wa.me/917013801606?text=Hi%20ScoreCraft%20Academy%2C%20I%20want%20to%20ask%20about%20fees%20and%20access." target="_blank" rel="noopener" style="display:inline-block;background:#25d366;color:#fff;font-family:system-ui,sans-serif;font-weight:800;text-decoration:none;border-radius:999px;padding:10px 18px;margin:6px 6px 0 0">💬 WhatsApp Zeeshan — ask fees</a><a href="https://wa.me/919398821802?text=Hi%20ScoreCraft%20Academy%2C%20I%20want%20to%20ask%20about%20fees%20and%20access." target="_blank" rel="noopener" style="display:inline-block;background:#128c4a;color:#fff;font-family:system-ui,sans-serif;font-weight:800;text-decoration:none;border-radius:999px;padding:10px 18px;margin:6px 0 0">💬 WhatsApp Akil — ask fees</a></p><div class="lt-grid">${cards}</div><div id="listeningEmbed"></div></div>`;
}
function scopeListeningCSS(css){
  return css.replace(/([^{}]+)\{/g,(m,sel)=>{
    const scoped = sel.split(",").map(x=>{
      x=x.trim(); if(!x) return x;
      if(x==="*") return "#listeningEmbed *";
      if(x==="body") return "#listeningEmbed";
      return "#listeningEmbed "+x;
    }).join(",");
    return scoped+"{";
  });
}
window.closeListeningTest = function(){
  if (window.ScoreCraftListeningAutosave) ScoreCraftListeningAutosave.closeCurrent();
  try{const u=new URL(location.href);u.searchParams.delete("test");history.replaceState(null,"",u);}catch(e){}
  const box=document.getElementById("listeningEmbed");
  if(box) box.innerHTML="";
};
window.loadListeningTest = async function(n, opts){
  opts = opts || {};
  n = parseInt(n,10); if(!(n>=1 && n<=20)) return;
  try{const u=new URL(location.href);u.searchParams.set("test",n);history.replaceState(null,"",u);}catch(e){}
  if (window.ScoreCraftListeningAutosave) ScoreCraftListeningAutosave.pauseAndSave();
  const box=document.getElementById("listeningEmbed");
  if(!box) return;
  box.innerHTML=`<p style="color:#fff;font-family:system-ui">Loading Test ${n}…</p>`;
  try{
    const res=await fetch(`listening-test${n}.html`,{cache:"no-cache"});
    if(!res.ok) throw new Error(res.status);
    const doc=new DOMParser().parseFromString(await res.text(),"text/html");
    const css=[...doc.querySelectorAll("style")].map(el=>el.textContent).join("\n");
    const scripts=[...doc.querySelectorAll("script:not([src])")].map(el=>el.textContent).filter(c=>c.trim());
    doc.querySelectorAll("script,style").forEach(el=>el.remove());
    box.innerHTML=`<style>${scopeListeningCSS(css)}</style><button type="button" class="lt-back" onclick="closeListeningTest()">← Close Test ${n} / pick another</button>`+doc.body.innerHTML;
    scripts.forEach(code=>{
      const sc=document.createElement("script");
      sc.textContent=`(function(){${code}\n;if(typeof submitTest==="function")window.submitTest=submitTest;})();`;
      document.body.appendChild(sc); sc.remove();
    });
    if (window.ScoreCraftListeningAutosave) ScoreCraftListeningAutosave.attach(box, n, {embedded:true});
    if (!opts.noScroll) box.scrollIntoView({behavior:"smooth"});
  }catch(e){
    box.innerHTML=`<p style="color:#fff;font-family:system-ui">Could not load Test ${n} — check your connection and tap the test again.</p>`;
  }
}

/* ---------- init ---------- */
function init(){
  const main = $("#app");
  main.innerHTML = `<section class="page show" id="page-dash"></section>` +
    D.modules.map(m => `<section class="page" id="page-m${safe(m.id)}"></section>`).join("") +
    `<section class="page" id="page-risky"></section>` +
    `<section class="page" id="page-diag"></section>`;
  const sheet = document.createElement("div");
  sheet.id = "reportSheet";
  sheet.className = "report-sheet";
  document.body.appendChild(sheet);
  $("#targetChip").textContent = "Target: Band " + S.target;
  applyAppTheme();
  renderNav(); renderDashboard();
  D.modules.forEach(renderModule);
  renderRisky();
  const deepTest = parseInt(new URLSearchParams(location.search).get("test"),10);
  const openTest = (deepTest>=1 && deepTest<=20) ? deepTest
    : (window.ScoreCraftListeningAutosave ? ScoreCraftListeningAutosave.getOpen() : null);
  if (openTest) {
    showTab("m1");
    loadListeningTest(openTest, {noScroll:true});
  } else {
    showTab("dash");
  }
}
init();
