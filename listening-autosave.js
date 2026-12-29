/* ScoreCraft IELTS Listening — autosave (2026-12-29)
   Saves answers + audio position + best score per test in localStorage,
   restores them on refresh / test switch, and pauses the audio when the
   student switches test, switches tab, hides the browser tab, or closes
   the page. Works both embedded same-page (app.js) and on the standalone
   listening-testN.html pages. No prices, no look change beyond one small
   status line inside the existing player. */
(function () {
  "use strict";
  var PREFIX = "scorecraft_ielts_listening_v1_test";
  var OPEN_KEY = "scorecraft_ielts_listening_v1_open";
  var current = null; // active session, so switching tests pauses the old one

  function key(n) { return PREFIX + n; }
  function load(n) {
    try {
      var raw = localStorage.getItem(key(n));
      var s = raw ? JSON.parse(raw) : null;
      if (!s || typeof s !== "object") s = {};
    } catch (e) { s = {}; }
    s.answers = s.answers || {};
    s.audioTime = +s.audioTime || 0;
    s.best = s.best || null; // {score,total,band,at}
    s.submitted = !!s.submitted;
    s.maxTime = +s.maxTime || s.audioTime || 0;
    s.endedOnce = !!s.endedOnce;
    return s;
  }
  function store(n, s) {
    try { localStorage.setItem(key(n), JSON.stringify(s)); } catch (e) {}
  }
  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
  }
  function answeredCount(s) {
    return Object.keys(s.answers).filter(function (k) { return String(s.answers[k] || "").trim() !== ""; }).length;
  }
  function summary(n) {
    var s = load(n);
    return { answered: answeredCount(s), audioTime: s.audioTime, best: s.best, submitted: s.submitted };
  }
  function setOpen(n) {
    try {
      if (n) localStorage.setItem(OPEN_KEY, String(n));
      else localStorage.removeItem(OPEN_KEY);
    } catch (e) {}
  }
  function getOpen() {
    try { var v = parseInt(localStorage.getItem(OPEN_KEY), 10); return v >= 1 && v <= 20 ? v : null; }
    catch (e) { return null; }
  }

  function detach(session) {
    if (!session) return;
    session.save();
    if (session.audio && !session.audio.paused) session.audio.pause();
    session.listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
    session.listeners = [];
    if (current === session) current = null;
  }

  /* Pause + save whatever test is playing right now (tab/test switch, close). */
  function pauseAndSave() {
    if (!current) return;
    current.save();
    if (current.audio && !current.audio.paused) current.audio.pause();
    current.save();
  }
  function closeCurrent() {
    if (current) detach(current);
    setOpen(null);
  }

  function attach(root, n, opts) {
    opts = opts || {};
    if (!root || !n) return null;
    if (current) detach(current); // switching tests: pause + save the old one first

    var state = load(n);
    var audio = root.querySelector("#aud") || root.querySelector("audio");
    var restored = answeredCount(state) > 0 || state.audioTime > 1 || !!state.best;

    /* --- restore answers --- */
    Object.keys(state.answers).forEach(function (qid) {
      var val = state.answers[qid];
      var inp = root.querySelector("#" + qid);
      if (inp && inp.type !== "radio" && inp.type !== "checkbox") { inp.value = val; return; }
      root.querySelectorAll('input[name="' + qid + '"]').forEach(function (r) {
        r.checked = (r.value === val);
      });
    });

    /* --- status line inside the existing player (same navy/gold look) --- */
    var status = null;
    var player = audio ? audio.closest(".player") : null;
    if (player && !player.querySelector(".lt-autosave")) {
      status = document.createElement("div");
      status.className = "lt-autosave";
      status.setAttribute("role", "status");
      status.style.cssText = "margin-top:8px;font-size:13px;color:#f3d67c;font-family:system-ui,sans-serif";
      player.appendChild(status);
    } else if (player) {
      status = player.querySelector(".lt-autosave");
    }
    function renderStatus(note) {
      if (!status) return;
      var bits = [];
      bits.push(note || (restored ? "↩ Saved answers restored" : "✓ Answers autosave on this device"));
      var c = answeredCount(state);
      if (c) bits.push(c + "/40 answered");
      if (state.audioTime > 1) bits.push("audio at " + fmt(state.audioTime));
      if (state.best) bits.push("Best: " + state.best.score + "/" + state.best.total +
        (state.best.band ? " (" + state.best.band + ")" : ""));
      status.textContent = bits.join(" · ") + "  ";
      var again = document.createElement("button");
      again.type = "button";
      again.textContent = "Start again";
      again.title = "Clear saved answers and audio position for this test (best score is kept)";
      again.style.cssText = "background:none;border:1px solid rgba(243,214,124,.6);color:#f3d67c;" +
        "border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700;cursor:pointer;font-family:system-ui,sans-serif";
      again.onclick = function () {
        if (!window.confirm("Clear saved answers for Test " + n + "? Your best score stays saved.")) return;
        state.answers = {}; state.audioTime = 0; state.maxTime = 0; state.endedOnce = false; state.submitted = false; session.allowSeek = true;
        root.querySelectorAll(".ans").forEach(function (i) { i.value = ""; });
        root.querySelectorAll('input[type="radio"]').forEach(function (r) { r.checked = false; });
        root.querySelectorAll(".q").forEach(function (q) { q.classList.remove("right", "wrong"); });
        root.querySelectorAll(".fb").forEach(function (f) { f.textContent = ""; });
        var res = root.querySelector("#result"); if (res) res.style.display = "none";
        var tb = root.querySelector("#transcriptBox"); if (tb) tb.style.display = "none";
        if (audio) { audio.pause(); try { audio.currentTime = 0; } catch (e) {} }
        restored = false;
        session.save();
        renderStatus("✓ Cleared — fresh start, answers autosave on this device");
        updateCard();
      };
      status.appendChild(again);
    }
    function updateCard() {
      var meta = document.querySelector('[data-lt-meta="' + n + '"]');
      if (!meta) return;
      var c = answeredCount(state);
      var bits = ["4 parts · 40 questions · ~26 min"];
      if (state.best) bits.push("Best " + state.best.score + "/" + state.best.total);
      else if (c) bits.push(c + "/40 saved");
      if (state.audioTime > 1 && !state.submitted) bits.push("resume " + fmt(state.audioTime));
      meta.textContent = bits.join(" · ");
    }

    var session = { n: n, root: root, audio: audio, listeners: [], lastSave: 0 };
    session.save = function () {
      if (audio && isFinite(audio.currentTime)) state.audioTime = audio.currentTime;
      state.updatedAt = Date.now();
      store(n, state);
    };
    function on(target, type, fn, capture) {
      target.addEventListener(type, fn, capture);
      session.listeners.push([target, type, fn, capture]);
    }

    /* --- autosave answers as they type / choose --- */
    function captureAnswer(el) {
      if (!el || !el.matches || !el.matches("input")) return;
      if (el.type === "radio" || el.type === "checkbox") {
        if (el.name && el.checked) state.answers[el.name] = el.value;
      } else if (el.id && /^q\d+$/.test(el.id)) {
        if (el.value.trim() === "") delete state.answers[el.id];
        else state.answers[el.id] = el.value;
      } else return;
      state.submitted = false; // edited after submitting: result no longer final
      session.save();
      renderStatus("✓ Autosaved");
      updateCard();
    }
    on(root, "input", function (e) { captureAnswer(e.target); });
    on(root, "change", function (e) { captureAnswer(e.target); });

    /* --- autosave audio position --- */
    if (audio) {
      var restorePos = function () {
        session.allowSeek = true;
        if (state.audioTime > 1 && (!isFinite(audio.duration) || state.audioTime < audio.duration - 0.5)) {
          try { audio.currentTime = state.audioTime; } catch (e) {}
        }
        var timer = root.querySelector("#timer");
        if (timer) timer.textContent = fmt(audio.currentTime || state.audioTime);
        setTimeout(function(){ session.allowSeek = false; }, 300);
      };
      if (audio.readyState >= 1) restorePos();
      else on(audio, "loadedmetadata", restorePos);
      on(audio, "timeupdate", function () {
        if (isFinite(audio.currentTime) && audio.currentTime > state.maxTime) state.maxTime = audio.currentTime;
        var now = Date.now();
        if (now - session.lastSave > 1000) { session.lastSave = now; session.save(); }
      });
      ["pause", "seeked", "ended"].forEach(function (ev) {
        on(audio, ev, function () { session.save(); renderStatus(); updateCard(); });
      });
      /* Play-once (exam rule): no rewind / skip / replay until submitted.
         Pause + resume and autosave-restore still work; after submitting,
         replay is allowed for review. "Start again" resets it. */
      on(audio, "seeking", function () {
        if (session.allowSeek || state.submitted) return;
        if (Math.abs(audio.currentTime - state.maxTime) > 2) {
          session.allowSeek = true;
          try { audio.currentTime = state.maxTime; } catch (e) {}
          setTimeout(function(){ session.allowSeek = false; }, 300);
        }
      });
      on(audio, "ended", function () { state.endedOnce = true; session.save(); });
      on(audio, "play", function () {
        if (state.endedOnce && !state.submitted) {
          audio.pause();
          session.allowSeek = true;
          try { if (isFinite(audio.duration)) audio.currentTime = audio.duration; } catch (e) {}
          setTimeout(function(){ session.allowSeek = false; }, 300);
          renderStatus("🎧 Play-once: audio finished — submit to review, or Start again for a fresh attempt");
        }
      });
    }

    /* --- pause on browser-tab hide / page close --- */
    on(document, "visibilitychange", function () {
      if (document.hidden) pauseAndSave();
    });
    on(window, "pagehide", pauseAndSave);
    on(window, "beforeunload", pauseAndSave);

    /* --- best score: wrap the test's own submit, keep its marking untouched --- */
    var origSubmit = window.submitTest;
    if (typeof origSubmit === "function" && !origSubmit.__ltAutosave) {
      var wrapped = function () {
        var r = origSubmit.apply(this, arguments);
        var scoreEl = root.querySelector("#score");
        var bandEl = root.querySelector("#band");
        var m = scoreEl && /(\d+)\s*\/\s*(\d+)/.exec(scoreEl.textContent || "");
        if (m) {
          var score = +m[1], total = +m[2];
          var band = bandEl ? (bandEl.textContent || "").replace(/^Estimated\s*/i, "").trim() : "";
          state.submitted = true;
          if (!state.best || score > state.best.score) {
            state.best = { score: score, total: total, band: band, at: Date.now() };
          }
          session.save();
          renderStatus("✓ Score saved");
          updateCard();
        }
        if (audio && !audio.paused) audio.pause();
        return r;
      };
      wrapped.__ltAutosave = true;
      wrapped.__ltOrig = origSubmit;
      window.submitTest = wrapped;
      session.wrappedSubmit = wrapped;
    }

    current = session;
    if (opts.embedded) setOpen(n);
    renderStatus();
    updateCard();

    /* Submitted before a refresh/switch: bring the result back too. */
    if (state.submitted && typeof window.submitTest === "function") {
      var origScroll = Element.prototype.scrollIntoView;
      if (!opts.scrollToResult) Element.prototype.scrollIntoView = function () {};
      try { window.submitTest(); } catch (e) {}
      Element.prototype.scrollIntoView = origScroll;
    }
    return session;
  }

  window.ScoreCraftListeningAutosave = {
    attach: attach,
    pauseAndSave: pauseAndSave,
    closeCurrent: closeCurrent,
    summary: summary,
    getOpen: getOpen,
    setOpen: setOpen
  };

  /* Standalone listening-testN.html pages attach themselves. The embedded
     same-page player is attached by app.js (script tags are stripped there). */
  var m = /listening-test(\d+)\.html/.exec(location.pathname);
  if (m) {
    var start = function () { attach(document, +m[1], {}); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})();
