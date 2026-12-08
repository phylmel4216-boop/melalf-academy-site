import { curriculum } from "./data/lessons.js";
import { extra } from "./data/extra.js";
import { createTerminal } from "./terminal.js";

const $ = (s) => document.querySelector(s);
const app = $("#app");
const KEY = "melalf-academy-v5";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const fresh = () => ({ done: {}, scores: [], accepted: false, pos: null });
let S;
try { S = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { S = fresh(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage unavailable */ } };

// ---------- Build books ----------
const ICONS = ["🐉", "🌐", "🛡️", "🕸️", "☁️", "🏰", "🔎", "📱"];
const domains = [...new Set(curriculum.lessons.map((x) => x.domain))];
const books = [
  ...domains.map((d, i) => ({
    id: slug(d), icon: ICONS[i % ICONS.length], title: d, desc: "Cybersecurity track: defensive, authorized and lab-based.",
    ch: curriculum.lessons.filter((x) => x.domain === d).map((x) => ({ kind: "L", title: x.title, level: x.level, n: 7, x })),
  })),
  ...extra.map((b) => ({ id: b.id, icon: b.icon, title: b.title, desc: b.desc, ch: b.chapters.map((c) => ({ kind: "E", title: c[0], level: c[1], n: 4, c })) })),
];
const totalCh = books.reduce((a, b) => a + b.ch.length, 0);
const totalPg = books.reduce((a, b) => a + b.ch.reduce((s, c) => s + c.n, 0), 0);

const ul = (a) => `<ul>${a.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
const code = (t) => `<pre class="code">${esc(t)}</pre><button class="ghost" data-act="try" data-cmd="${esc(t.split("\n")[0])}">▶ Copy first line to Terminal</button>`;
const quiz = (qs) => qs.map((a, i) => `<div class="quiz"><p><b>${i + 1}. ${esc(a.question)}</b></p>${a.choices.map((c, j) => `<label><input type="radio" name="q${i}" value="${j}"> ${esc(c)}</label>`).join("")}<p class="fb" id="fb${i}"></p></div>`).join("") + `<button data-act="grade">Grade answers</button><p id="result" class="res"></p>`;

function pagesOf(ch) {
  if (ch.kind === "L") {
    const x = ch.x;
    return [
      { t: "Overview", h: `<p class="muted">${esc(x.level)} · ${esc(x.domain)}</p><h4>Learning objectives</h4>${ul(x.learning_objectives)}` },
      { t: "Deep dive", h: `<p>${esc(x.deep_dive)}</p>` },
      { t: "Safe workflow", h: `<ol>${x.workflow.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>` },
      { t: "Example & lab", h: `${code(x.safe_example)}<p>${esc(x.lab)}</p>` },
      { t: "Defense", h: ul(x.defensive_countermeasures) },
      { t: "Explain simply", h: `<h4>Explain like I'm 5</h4><p>${esc(x.eli5)}</p><h4>Mentor notes</h4><p>${esc(x.deep_dive_mentor)}</p>` },
      { t: "Knowledge check", q: x.assessment, h: quiz(x.assessment) },
    ];
  }
  const [title, level, explain, ex, practice, qz] = ch.c;
  const q = [{ question: qz[0], choices: qz[1], answer: qz[2], explanation: qz[3] }];
  return [
    { t: "Overview", h: `<p class="muted">${esc(level)}</p><p>${esc(explain)}</p>` },
    { t: "Example", h: code(ex) },
    { t: "Practice", h: `<p>${esc(practice)}</p><button data-act="try" data-cmd="help">Open Terminal</button>` },
    { t: "Knowledge check", q, h: quiz(q) },
  ];
}

// ---------- Routing ----------
const route = () => { const p = new URLSearchParams(location.hash.slice(1)); return { v: p.get("v") || "", b: p.get("b"), c: +p.get("c") || 0, p: +p.get("p") || 0 }; };
const href = (b, c, p) => `#b=${b}&c=${c}&p=${p}`;
let term, curQuiz = null, curKey = "";

function render() {
  const r = route();
  document.querySelectorAll("#top button").forEach((b) => b.classList.toggle("on", b.dataset.v === (r.v === "term" ? "term" : "lib")));
  if (r.v === "term") { term = term || createTerminal(); app.replaceChildren(term.el); return; }
  const b = books.find((x) => x.id === r.b);
  b ? reader(b, r) : library();
}

function library() {
  const done = Object.keys(S.done).length;
  const resume = S.pos && books.find((b) => b.id === S.pos.b);
  app.innerHTML = `<section class="hero"><p class="eyebrow">LEARN · PRACTICE · DEFEND · BUILD</p><h1>Read it like a book.<br><em>Practice it live.</em></h1>
<div class="stats"><div><b>${books.length}</b><small>BOOKS</small></div><div><b>${totalCh}</b><small>CHAPTERS</small></div><div><b>${totalPg}</b><small>PAGES</small></div><div><b>${done}</b><small>DONE</small></div></div>
${resume ? `<p><a class="btn" href="${href(S.pos.b, S.pos.c, S.pos.p)}">Continue: ${esc(resume.title)} · chapter ${S.pos.c + 1}</a></p>` : ""}</section>
<section class="notice"><b>Authorized learning only.</b> Labs and the terminal are simulated with synthetic data. Test only systems you own or have written permission to assess.</section>
<input id="q" class="search" placeholder="Search all ${totalCh} chapters…" autocomplete="off"><div id="lib"></div>`;
  const draw = () => {
    const q = $("#q").value.trim().toLowerCase();
    if (!q) {
      $("#lib").innerHTML = `<div class="grid">${books.map((b) => { const d = b.ch.filter((_, i) => S.done[b.id + "|" + i]).length; return `<a class="card" href="${href(b.id, 0, 0)}"><span class="ico">${b.icon}</span><h3>${esc(b.title)}</h3><p>${esc(b.desc)}</p><small>${b.ch.length} chapters · ${b.ch.reduce((s, c) => s + c.n, 0)} pages</small><div class="bar"><i style="width:${Math.round((d / b.ch.length) * 100)}%"></i></div></a>`; }).join("")}</div>`;
      return;
    }
    const hits = [];
    for (const b of books) b.ch.forEach((c, i) => { if (hits.length < 80 && (c.title + " " + b.title).toLowerCase().includes(q)) hits.push(`<a class="toc" href="${href(b.id, i, 0)}">${esc(c.title)}<small>${esc(b.title)} · chapter ${i + 1}</small></a>`); });
    $("#lib").innerHTML = hits.join("") || "<p class='muted'>No matching chapters.</p>";
  };
  $("#q").oninput = draw; draw();
}

function reader(b, r) {
  const c = Math.min(Math.max(r.c, 0), b.ch.length - 1), ch = b.ch[c], pgs = pagesOf(ch), p = Math.min(Math.max(r.p, 0), pgs.length - 1), pg = pgs[p];
  S.pos = { b: b.id, c, p }; save();
  curQuiz = pg.q || null; curKey = b.id + "|" + c;
  const prev = p > 0 ? href(b.id, c, p - 1) : c > 0 ? href(b.id, c - 1, b.ch[c - 1].n - 1) : "";
  const next = p < pgs.length - 1 ? href(b.id, c, p + 1) : c < b.ch.length - 1 ? href(b.id, c + 1, 0) : "";
  const toc = b.ch.map((x, i) => `<a class="toc ${i === c ? "on" : ""}" href="${href(b.id, i, 0)}">${S.done[b.id + "|" + i] ? "✓ " : ""}${i + 1}. ${esc(x.title)}</a>`).join("");
  app.innerHTML = `<div class="crumb"><a href="#">Library</a> › ${esc(b.title)} <button class="ghost tocbtn" data-act="toc">☰ Contents</button></div>
<div class="layout"><nav id="toc"><input class="search" id="tq" placeholder="Filter chapters…">${toc}</nav>
<article><div class="meta">CHAPTER ${c + 1} OF ${b.ch.length} · PAGE ${p + 1} OF ${pgs.length}</div><h2>${esc(ch.title)}</h2>
<div class="dots">${pgs.map((g, i) => `<a class="${i === p ? "on" : ""}" href="${href(b.id, c, i)}">${esc(g.t)}</a>`).join("")}</div>
<div class="page"><h3>${esc(pg.t)}</h3>${pg.h}</div>
<div class="pager">${prev ? `<a class="btn ghost" href="${prev}">← Previous</a>` : "<span></span>"}
${p === pgs.length - 1 ? `<button data-act="done">${S.done[curKey] ? "Completed ✓" : "Mark chapter complete"}</button>` : ""}
${next ? `<a class="btn" href="${next}">Next →</a>` : "<span></span>"}</div></article></div>`;
  $("#tq").oninput = (e) => document.querySelectorAll("#toc .toc").forEach((a) => { a.hidden = !a.textContent.toLowerCase().includes(e.target.value.toLowerCase()); });
  $("#toc .on")?.scrollIntoView({ block: "center" });
  window.scrollTo(0, 0);
}

app.addEventListener("click", (e) => {
  const t = e.target.closest("[data-act]"); if (!t) return;
  const a = t.dataset.act;
  if (a === "toc") $("#toc").classList.toggle("open");
  if (a === "done") { S.done[curKey] = true; save(); t.textContent = "Completed ✓"; }
  if (a === "try") { term = term || createTerminal(); location.hash = "v=term"; term.setInput(t.dataset.cmd); }
  if (a === "grade" && curQuiz) {
    let score = 0;
    curQuiz.forEach((q, i) => {
      const v = document.querySelector(`input[name="q${i}"]:checked`), ok = v && +v.value === q.answer;
      if (ok) score++;
      $("#fb" + i).textContent = (ok ? "✓ Correct. " : "✗ Not quite. ") + (q.explanation || "");
    });
    const percent = Math.round((score / curQuiz.length) * 100);
    S.scores.push({ key: curKey, percent, at: new Date().toISOString() });
    if (percent >= 67) S.done[curKey] = true;
    save();
    $("#result").textContent = `Score: ${score}/${curQuiz.length} (${percent}%)`;
  }
});

$("#top").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) location.hash = b.dataset.v === "term" ? "v=term" : ""; });
$("#agree").onchange = (e) => ($("#accept").disabled = !e.target.checked);
$("#accept").onclick = () => { S.accepted = true; save(); $("#waiver").remove(); };
if (S.accepted) $("#waiver").remove();
window.addEventListener("hashchange", render);
render();
