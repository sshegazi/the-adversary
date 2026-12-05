// Shared UI helpers: overlays, number pad, landing page, exam sheet, sounds.
(function () {
  const { esc, svgTree, EXAMPLE } = ADV;
  const $ = (s) => document.querySelector(s);
  const ov = $("#ov"), sheet = $("#sheet");
  let cb = null, padStr = "";
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  function close() { ov.hidden = true; sheet.innerHTML = ""; cb = null; }
  function dialog(html) { sheet.innerHTML = html; ov.hidden = false; }
  function confirmBox(msg, yes, fn, sub) {
    dialog(`<h3>${esc(msg)}</h3>${sub ? `<p class="mut" style="margin:0">${esc(sub)}</p>` : ""}<div class="row"><button class="btn" data-ui="close">Not yet</button><span class="sp"></span><button class="btn pri" data-ui="yes">${esc(yes)}</button></div>`);
    cb = fn;
  }
  function pad(title, fn, inf) {
    padStr = ""; cb = fn;
    const k = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "−", "0", "⌫"];
    dialog(`<div class="k">${esc(title)}</div><div class="disp" id="disp">&nbsp;</div>
    <div class="keys">${k.map(x => `<button data-ui="key" data-k="${x}">${x}</button>`).join("")}${inf ? `<button data-ui="key" data-k="∞">∞</button>` : ""}</div>
    <div class="row"><button class="btn" data-ui="close">Cancel</button><span class="sp"></span><button class="btn pri" data-ui="padok">OK</button></div>`);
  }
  function key(x) {
    if (x === "⌫") padStr = padStr.slice(0, -1);
    else if (x === "−") padStr = padStr.startsWith("−") ? padStr.slice(1) : "−" + padStr;
    else if (x === "∞") padStr = (padStr.startsWith("−") ? "−" : "") + "∞";
    else if (!padStr.endsWith("∞") && padStr.replace("−", "").length < 3) padStr += x;
    $("#disp").textContent = padStr || " ";
  }
  function padOk() {
    const neg = padStr.startsWith("−"), body = padStr.replace("−", "");
    if (!body) return;
    const v = body === "∞" ? (neg ? -Infinity : Infinity) : (neg ? -1 : 1) * parseInt(body, 10);
    const f = cb; close(); f && f(v);
  }
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-ui]"); if (!a) return;
    const act = a.dataset.ui;
    if (act === "close") close();
    else if (act === "yes") { const f = cb; close(); f && f(); }
    else if (act === "key") key(a.dataset.k);
    else if (act === "padok") padOk();
    else if (act === "sheet") examSheet(true);
    else if (act === "closesheet") close();
  });

  // sounds (presenter screen only; started after a click)
  let ac = null;
  function beep(freq = 880, dur = 0.12, vol = 0.15) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = freq; o.type = "sine";
      g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
    } catch (e) {}
  }

  function qr(el, text, size = 300) {
    try {
      const q = qrcode(0, "M"); q.addData(text); q.make();
      el.innerHTML = q.createSvgTag({ cellSize: Math.max(2, Math.floor(size / (q.getModuleCount() + 8))), margin: 4, scalable: true });
      const s = el.querySelector("svg"); if (s) { s.style.width = size + "px"; s.style.height = size + "px"; s.style.display = "block"; }
    } catch (e) { el.textContent = text; }
  }

  function landing() {
    document.getElementById("topr").innerHTML = "";
    $("#view").innerHTML = `<section class="hero"><div class="oracle">ORACLE: I assume you play perfectly. I still win.</div><h1>The Adversary</h1>
    <p>A live classroom game on adversarial search, minimax and alpha-beta pruning. One device per group, everyone plays at the same time, and the presenter runs the rounds.</p></section>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
      <form class="card stage" id="joinf"><h2>Join a game</h2><p class="mut" style="margin:0">Type the code on the presenter's screen.</p>
        <input class="in mono" id="jc" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="CODE" style="font-size:28px;letter-spacing:.3em;text-transform:uppercase">
        <button class="btn pri huge" type="submit">Join</button></form>
      <div class="card stage"><h2>Present</h2><p class="mut" style="margin:0">Open this on the laptop connected to the projector. It creates the game code and runs every round.</p>
        <a class="btn" href="?host" style="text-decoration:none;text-align:center;display:block">Open presenter screen</a>
        <button class="btn" data-ui="sheet">Exam sheet</button></div></div>`;
    $("#joinf").addEventListener("submit", (e) => { e.preventDefault(); const c = $("#jc").value.trim().toUpperCase(); if (c) location.search = "?join=" + encodeURIComponent(c); });
  }

  function examSheetHTML() {
    return `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">
    <div class="card"><h3 style="color:var(--red)">Adversarial search</h3><ul class="list"><li>Several agents with <b>conflicting</b> interests: anticipate the opponent → game playing.</li><li>The solution is a <b>strategy</b>: a move for every possible opponent reply.</li><li>Assumptions: deterministic, fully observable, two players taking turns, <b>zero-sum</b>.</li><li>Formulation: initial state, actions, transition model, terminal test, utility function.</li><li>AI game agents are rational; video-game agents may act irrationally for fun.</li></ul></div>
    <div class="card"><h3 style="color:var(--min)">Minimax</h3><ul class="list"><li>DFS to the leaves, apply utility, back up: <b>MAX = max</b>, <b>MIN = min</b>.</li><li>Root: move to the highest-value child. MAX moves first.</li><li>Complete (finite tree), optimal, time <b>O(b<sup>m</sup>)</b>, space <b>O(bm)</b>, or O(m) one action at a time.</li></ul></div>
    <div class="card"><h3 style="color:var(--max)">Alpha-beta</h3><ul class="list"><li>α = best (highest) for MAX so far; β = best (lowest) for MIN.</li><li>Stop when <b>α ≥ β</b>. Same move as minimax; whole subtrees can be pruned.</li><li>Best ordering O(b<sup>m/2</sup>); random order about O(b<sup>3m/4</sup>).</li></ul></div>
    <div class="card"><h3>Exam traps</h3><ul class="list"><li>The first subtree is always explored fully: there's no α yet.</li><li>Prune only when α ≥ β, not because a value "looks big".</li><li>A huge value in a pruned branch can't matter.</li><li>If nothing comes after the last leaf, there's nothing to prune.</li></ul></div></div>
    <h3 style="margin:18px 0 8px">Worked example from the slides</h3>
    ${svgTree(EXAMPLE, { H: 300, look: n => n.t === "leaf" ? { x: n.id === "e" || n.id === "f" } : { tag: { A: "3", B: "3", C: "≤ 2", D: "2" }[n.id], hl: n.id === "A" }, edge: (p, k) => k.id === "e" || k.id === "f" ? "x" : "" })}
    <p class="mono" style="font-size:14px">B = 3 → α = 3 · C: 2 ≤ 3 → prune the rest · D: 14 and 5 > 3, so keep going; 2 → D = 2 · Root = 3, move B</p>`;
  }
  function examSheet(asDialog) {
    if (asDialog) { dialog(`<div class="bar"><h2>Exam sheet</h2><button class="btn" data-ui="closesheet">Close</button></div>${examSheetHTML()}`); sheet.style.width = "min(1100px,100%)"; return; }
    $("#view").innerHTML = `<div class="bar"><h2>Exam sheet</h2></div>${examSheetHTML()}`;
  }
  // reset sheet width whenever a dialog opens normally
  const _dialog = dialog;
  function dialogN(html) { sheet.style.width = ""; _dialog(html); }

  window.UI = { $, store, dialog: dialogN, close, confirmBox: (...a) => { sheet.style.width = ""; confirmBox(...a); }, pad: (...a) => { sheet.style.width = ""; pad(...a); }, beep, qr, landing, examSheet, examSheetHTML };
})();
