(function () {
  "use strict";

  var COFFEE_URL = "https://www.paypal.com/paypalme/mig9999/2.5";
  var STATE_KEY = "funghi.session.v2";
  var META_KEY = "funghi.meta.v2";
  var QUICK_SIZE = 30;
  // Answers between coffee breaks (fewer interruptions once someone has clicked)
  var BREAK_EVERY = 12;
  var BREAK_EVERY_AFTER_CLICK = 40;
  var STREAK_MILESTONES = [5, 10, 15, 20, 30, 40, 50, 75, 100];

  var byId = {};
  questions.forEach(function (q) { byId[q.id] = q; });
  var textIds = questions.filter(function (q) { return !q.image; }).map(function (q) { return q.id; });
  var imageIds = questions.filter(function (q) { return q.image; }).map(function (q) { return q.id; });

  // ---------- Storage ----------
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }

  var meta = load(META_KEY, null) || { answered: 0, lastBreakAt: 0, coffeeClicks: 0, wrongIds: [] };
  var state = load(STATE_KEY, null);
  if (state && !(state.order && state.order.every(function (id) { return byId[id]; }))) state = null;

  function saveState() { save(STATE_KEY, state); }
  function saveMeta() { save(META_KEY, meta); }

  // ---------- DOM ----------
  function $(id) { return document.getElementById(id); }
  var el = {
    screens: { start: $("screen-start"), quiz: $("screen-quiz"), "break": $("screen-break"), end: $("screen-end") },
    progress: $("progress"), progressFill: $("progress-fill"),
    statCount: $("stat-count"), statOk: $("stat-ok"), statKo: $("stat-ko"), statStreak: $("stat-streak"),
    modes: $("modes"), resume: $("resume-btn"),
    card: $("question-card"), tag: $("q-tag"), question: $("question"),
    figure: $("q-figure"), img: $("q-img"),
    searchWrap: $("search-wrap"), search: $("search"),
    options: $("options"), feedback: $("feedback"),
    actionbar: $("actionbar"), submit: $("submit-btn"),
    breakTitle: $("break-title"), breakText: $("break-text"), breakContinue: $("break-continue"),
    endScore: $("end-score"), endText: $("end-text"), review: $("review-btn"), restart: $("restart-btn"),
    toast: $("toast"), zoom: $("zoom"), zoomImg: $("zoom-img"), zoomClose: $("zoom-close"),
    pill: $("coffee-pill"), home: $("home-btn")
  };

  var selected = null;

  // ---------- Helpers ----------
  function shuffle(array) {
    var a = array.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  function speciesName(option) {
    var s = String(option).replace(/^\s*\d+\s*-\s*/, "").replace(/_/g, " ").trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function splitLetter(option, index) {
    var m = String(option).match(/^\s*([A-Da-d])[\s.)\-]+(.+)$/);
    if (m) return { letter: m[1].toUpperCase(), text: m[2].trim() };
    return { letter: "ABCD".charAt(index), text: String(option).trim() };
  }

  function normalize(s) {
    return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
  }

  function show(name) {
    Object.keys(el.screens).forEach(function (k) { el.screens[k].hidden = k !== name; });
    var quiz = name === "quiz";
    el.actionbar.hidden = !quiz;
    el.progress.hidden = !(quiz || name === "break");
    document.body.classList.toggle("no-bar", !quiz);
    if (name !== "quiz") el.toast.hidden = true;
    window.scrollTo(0, 0);
  }

  function vibrate(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* unsupported */ }
  }

  // ---------- Coffee ----------
  function wireCoffeeLinks() {
    document.querySelectorAll("[data-coffee]").forEach(function (a) { a.href = COFFEE_URL; });
    refreshPill();
  }

  function refreshPill() {
    var thanked = meta.coffeeClicks > 0;
    el.pill.classList.toggle("thanks", thanked);
    el.pill.innerHTML = thanked ? "❤️ <span>Grazie! Un altro?</span>" : "☕ <span>Offrimi un caffè</span>";
  }

  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("[data-coffee]");
    if (!link) return;
    meta.coffeeClicks++;
    saveMeta();
    try { if (window.clicky) window.clicky.log(COFFEE_URL, "Coffee: " + link.getAttribute("data-coffee"), "outbound"); } catch (err) { /* analytics optional */ }
    setTimeout(refreshPill, 300);
  });

  var nudges = [
    "Ti sta aiutando? <a data-coffee=\"nudge\" target=\"_blank\" rel=\"noopener\">Offrimi un caffè ☕</a>",
    "Un caffè da 2,50 € tiene l'app online: <a data-coffee=\"nudge\" target=\"_blank\" rel=\"noopener\">offrimelo qui ☕</a>",
    "Bravo! Festeggiamo con un <a data-coffee=\"nudge\" target=\"_blank\" rel=\"noopener\">caffè ☕</a>?",
    "Gratis e senza pubblicità grazie a chi <a data-coffee=\"nudge\" target=\"_blank\" rel=\"noopener\">offre un caffè ☕</a>",
    "Se passi l'esame, il primo <a data-coffee=\"nudge\" target=\"_blank\" rel=\"noopener\">caffè lo offri tu ☕</a> 😉"
  ];

  var toastTimer = null;
  function toast(html, withCoffee) {
    el.toast.innerHTML = "<span>" + html + "</span>" +
      (withCoffee ? "<a data-coffee=\"toast\" href=\"" + COFFEE_URL + "\" target=\"_blank\" rel=\"noopener\">☕ Caffè</a>" : "");
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.hidden = true; }, 5000);
  }

  function shouldBreak() {
    var every = meta.coffeeClicks > 0 ? BREAK_EVERY_AFTER_CLICK : BREAK_EVERY;
    return meta.answered - meta.lastBreakAt >= every;
  }

  function showBreak() {
    meta.lastBreakAt = meta.answered;
    saveMeta();
    var n = state.idx;
    var titles = meta.coffeeClicks > 0
      ? ["Grazie per il supporto! ❤️", "Pausa caffè?", "Ancora un caffè?"]
      : ["Pausa caffè?", "Stai andando forte!", "Già " + n + " domande!", "Ti meriti un caffè. Anch'io? 😄"];
    var texts = [
      "Hai già risposto a <strong>" + n + "</strong> domande (" + state.ok + " giuste). Questa app è gratuita e senza pubblicità: se ti sta aiutando, un caffè da 2,50 € fa davvero la differenza.",
      "Ogni caffè mi aiuta a tenere online l'app e ad aggiungere nuove foto di funghi. Ci vogliono 10 secondi con PayPal.",
      "Studiare per il patentino è più facile con un caffè. Offrimene uno e io continuo a migliorare l'app per te ☕"
    ];
    el.breakTitle.textContent = pick(titles);
    el.breakText.innerHTML = pick(texts);
    show("break");
  }

  // ---------- Start screen ----------
  var MODES = [
    { key: "quick", icon: "⚡", title: "Sessione rapida", sub: QUICK_SIZE + " domande casuali" },
    { key: "all", icon: "📚", title: "Tutte le domande", sub: questions.length + " domande, teoria e foto" },
    { key: "text", icon: "📝", title: "Solo teoria", sub: textIds.length + " domande a risposta multipla" },
    { key: "image", icon: "📷", title: "Riconoscimento foto", sub: imageIds.length + " foto di funghi" },
    { key: "errors", icon: "🔁", title: "Ripassa i tuoi errori", sub: "" }
  ];

  function modeLabel(key) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].key === key) return MODES[i].title;
    return "";
  }

  function renderStart() {
    el.modes.innerHTML = "";
    MODES.forEach(function (m) {
      if (m.key === "errors") {
        var count = meta.wrongIds.filter(function (id) { return byId[id]; }).length;
        if (!count) return;
        m.sub = count + (count === 1 ? " domanda sbagliata" : " domande sbagliate");
      }
      var b = document.createElement("button");
      b.type = "button";
      b.className = "mode";
      b.innerHTML = "<span class=\"mode-icon\" aria-hidden=\"true\">" + m.icon + "</span>" +
        "<span class=\"mode-body\"><span class=\"mode-title\"></span><span class=\"mode-sub\"></span></span>" +
        "<span class=\"mode-arrow\" aria-hidden=\"true\">›</span>";
      b.querySelector(".mode-title").textContent = m.title;
      b.querySelector(".mode-sub").textContent = m.sub;
      b.addEventListener("click", function () { startQuiz(m.key); });
      el.modes.appendChild(b);
    });

    var canResume = state && state.idx < state.order.length;
    el.resume.hidden = !canResume;
    if (canResume) {
      el.resume.textContent = "▶ Riprendi · " + modeLabel(state.mode) + " · " + (state.idx + 1) + "/" + state.order.length;
    }
    show("start");
  }

  function poolFor(mode) {
    if (mode === "text") return textIds;
    if (mode === "image") return imageIds;
    if (mode === "errors") return meta.wrongIds.filter(function (id) { return byId[id]; });
    if (mode === "quick") return shuffle(questions.map(function (q) { return q.id; })).slice(0, QUICK_SIZE);
    return questions.map(function (q) { return q.id; });
  }

  function startQuiz(mode, ids) {
    state = { mode: mode, order: shuffle(ids || poolFor(mode)), idx: 0, ok: 0, ko: 0, streak: 0, wrong: [], answer: null };
    saveState();
    renderQuestion();
  }

  // ---------- Quiz ----------
  function updateStats() {
    var total = state.order.length;
    var done = state.idx + (state.answer !== null ? 1 : 0);
    el.progressFill.style.width = (total ? (done / total) * 100 : 0) + "%";
    el.statCount.textContent = "Domanda " + Math.min(state.idx + 1, total) + " / " + total;
    el.statOk.textContent = "✓ " + state.ok;
    el.statKo.textContent = "✗ " + state.ko;
    el.statStreak.hidden = state.streak < 3;
    el.statStreak.textContent = "🔥 " + state.streak;
  }

  function current() { return byId[state.order[state.idx]]; }

  function renderQuestion() {
    if (state.idx >= state.order.length) return renderEnd();
    var q = current();
    selected = null;
    show("quiz");

    el.tag.textContent = q.image ? "📷 Riconoscimento" : "📝 Teoria · " + q.id;
    el.question.textContent = String(q.question).trim();
    el.feedback.hidden = true;
    el.feedback.className = "feedback";
    el.options.className = "options" + (q.image ? " compact" : "");
    el.options.innerHTML = "";

    if (q.image) {
      el.figure.hidden = false;
      el.figure.classList.remove("ready");
      el.img.classList.remove("loaded");
      el.img.src = q.image;
      el.searchWrap.hidden = false;
      el.search.value = "";
    } else {
      el.figure.hidden = true;
      el.img.removeAttribute("src");
      el.searchWrap.hidden = true;
    }

    q.options.forEach(function (opt, i) {
      var li = document.createElement("li");
      var b = document.createElement("button");
      b.type = "button";
      b.className = "option";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", "false");
      b.dataset.index = i;
      var letter = document.createElement("span");
      letter.className = "letter";
      var label = document.createElement("span");
      label.className = "label";
      if (q.image) {
        label.textContent = speciesName(opt);
        li.dataset.search = normalize(label.textContent);
        letter.textContent = String(i + 1);
      } else {
        var parts = splitLetter(opt, i);
        letter.textContent = parts.letter;
        label.textContent = parts.text;
      }
      b.appendChild(letter);
      b.appendChild(label);
      b.addEventListener("click", function () { choose(i); });
      li.appendChild(b);
      el.options.appendChild(li);
    });

    preloadNext();

    if (state.answer !== null) {
      selected = state.answer;
      showFeedback(false);
    } else {
      el.submit.disabled = true;
      el.submit.textContent = "Conferma";
    }
    updateStats();
  }

  function preloadNext() {
    var next = byId[state.order[state.idx + 1]];
    if (next && next.image) { var im = new Image(); im.src = next.image; }
  }

  function choose(i) {
    if (state.answer !== null) return;
    selected = i;
    el.options.querySelectorAll(".option").forEach(function (b) {
      var on = Number(b.dataset.index) === i;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
    });
    el.submit.disabled = false;
    vibrate(8);
  }

  function filterOptions() {
    var term = normalize(el.search.value);
    var any = false;
    el.options.querySelectorAll("li").forEach(function (li) {
      var match = !term || (li.dataset.search || "").indexOf(term) !== -1;
      li.hidden = !match;
      if (match) any = true;
    });
    var empty = el.options.querySelector(".no-results");
    if (!any && !empty) {
      empty = document.createElement("li");
      empty.className = "no-results";
      empty.textContent = "Nessuna specie trovata";
      el.options.appendChild(empty);
    } else if (any && empty) {
      empty.remove();
    }
  }

  function submit() {
    if (selected === null) return;
    var q = current();
    var correct = selected === q.answer;
    state.answer = selected;
    meta.answered++;

    var w = meta.wrongIds.indexOf(q.id);
    if (correct) {
      state.ok++;
      state.streak++;
      if (w !== -1) meta.wrongIds.splice(w, 1);
    } else {
      state.ko++;
      state.streak = 0;
      state.wrong.push(q.id);
      if (w === -1) meta.wrongIds.push(q.id);
    }
    saveState();
    saveMeta();
    showFeedback(true);

    if (correct && STREAK_MILESTONES.indexOf(state.streak) !== -1) {
      toast("🔥 <strong>" + state.streak + " di fila!</strong> Te lo sei guadagnato.", true);
    }
  }

  function showFeedback(animate) {
    var q = current();
    var correct = state.answer === q.answer;
    el.options.classList.add("locked");
    el.searchWrap.hidden = true;

    el.options.querySelectorAll("li").forEach(function (li) {
      var b = li.querySelector(".option");
      if (!b) { li.remove(); return; }
      var i = Number(b.dataset.index);
      b.classList.remove("selected");
      b.classList.toggle("correct", i === q.answer);
      b.classList.toggle("wrong", i === state.answer && !correct);
      b.disabled = true;
      // On photo questions keep only the relevant species visible
      li.hidden = q.image ? (i !== q.answer && i !== state.answer) : false;
    });

    var answerText = q.image ? speciesName(q.options[q.answer]) : splitLetter(q.options[q.answer], q.answer).text;
    var html;
    if (correct) {
      html = "<strong class=\"title\">✓ Corretto!</strong>";
      if (q.image) html += "<span class=\"answer\"><em></em></span>";
      html += "<span class=\"nudge\">" + pick(nudges) + "</span>";
    } else {
      html = "<strong class=\"title\">✗ Sbagliato</strong>Risposta esatta: <span class=\"answer\"><strong></strong></span>";
    }
    el.feedback.innerHTML = html;
    var slot = el.feedback.querySelector(".answer > *");
    if (slot) slot.textContent = answerText;
    el.feedback.className = "feedback " + (correct ? "ok" : "ko");
    el.feedback.hidden = false;

    if (animate) {
      el.card.classList.remove("shake", "pop");
      void el.card.offsetWidth;
      el.card.classList.add(correct ? "pop" : "shake");
      vibrate(correct ? 15 : [30, 40, 30]);
      el.feedback.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    el.submit.disabled = false;
    el.submit.textContent = state.idx + 1 >= state.order.length ? "Vedi risultati" : "Prossima →";
    updateStats();
  }

  function next() {
    state.idx++;
    state.answer = null;
    saveState();
    if (state.idx < state.order.length && shouldBreak()) return showBreak();
    renderQuestion();
  }

  // ---------- End ----------
  function renderEnd() {
    var total = state.ok + state.ko;
    var pct = total ? Math.round((state.ok / total) * 100) : 0;
    el.endScore.textContent = pct + "%";
    el.endText.textContent = "Risposte corrette: " + state.ok + " su " + total + ".";
    el.review.hidden = state.wrong.length === 0;
    el.review.textContent = state.wrong.length === 1 ? "🔁 Ripassa l'errore" : "🔁 Ripassa i " + state.wrong.length + " errori";
    show("end");
  }

  // ---------- Events ----------
  el.submit.addEventListener("click", function () {
    if (state.answer === null) submit();
    else next();
  });
  el.search.addEventListener("input", filterOptions);
  el.search.addEventListener("keydown", function (e) {
    if (e.key !== "Enter") return;
    var first = el.options.querySelector("li:not([hidden]) .option");
    if (first) { choose(Number(first.dataset.index)); el.search.blur(); }
  });
  el.resume.addEventListener("click", renderQuestion);
  el.breakContinue.addEventListener("click", renderQuestion);
  el.review.addEventListener("click", function () { startQuiz("errors", state.wrong.slice()); });
  el.restart.addEventListener("click", renderStart);
  el.home.addEventListener("click", renderStart);

  el.img.addEventListener("load", function () { el.img.classList.add("loaded"); el.figure.classList.add("ready"); });
  el.img.addEventListener("error", function () { el.figure.classList.add("ready"); });
  el.img.addEventListener("click", function () {
    el.zoomImg.src = el.img.src;
    el.zoom.hidden = false;
  });
  el.zoom.addEventListener("click", function () { el.zoom.hidden = true; });

  document.addEventListener("keydown", function (e) {
    if (el.screens.quiz.hidden || e.target === el.search) return;
    if (e.key === "Enter" && !el.submit.disabled) { e.preventDefault(); el.submit.click(); }
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 9 && !current().image && n <= current().options.length) choose(n - 1);
  });

  // Keep the species search box just below the sticky top bar
  var topbar = document.querySelector(".topbar");
  function syncTopbar() { document.documentElement.style.setProperty("--topbar-h", topbar.offsetHeight + "px"); }
  if (window.ResizeObserver) new ResizeObserver(syncTopbar).observe(topbar);
  syncTopbar();

  wireCoffeeLinks();
  renderStart();
})();
