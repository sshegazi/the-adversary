// Group device: join, play the round the presenter starts, see results.
(function () {
  const A = ADV, { esc, fmt, enc, svgTree, ROUNDS } = A;
  const $ = UI.$;
  const NAMES = ["Deep Blue", "AlphaGo", "Stockfish", "Chinook", "TD-Gammon", "Libratus", "Watson", "Logistello"];
  const SLOT = new URLSearchParams(location.search).get("slot") || "";
  let code, me, net, S = { phase: "connecting" }, deadline = 0, D = null, autoSent = false, lastPing = 0, lastSent = 0, online = false;

  const dk = () => `adv-draft-${code}-${me && me.tid}-${S.ri}-${S.rs}`;
  function saveD() { UI.store.set(dk(), D); }
  function loadD() { D = UI.store.get(dk(), null) || fresh(ROUNDS[S.ri].id); }
  function fresh(id) {
    return { fill: { v: {}, move: null }, prune: { x: [] }, warm: { ans: [] }, scope: { i: 0, ans: [] }, relay: { seat: 1, v: {}, move: null, sent: false, from: null }, cross: { x: [] },
      peek: { i: 0, st: [], root: null, move: null, proof: null }, order: { n: 9 }, gambit: { wager: 0, wl: false, root: null, move: null, x: [], a: null, b: null } }[id];
  }

  function start(c) {
    code = String(c).toUpperCase().replace(/[^A-Z0-9]/g, "");
    me = UI.store.get("adv-me-" + code + SLOT, null);
    if (me) connect(); else nameForm();
    setInterval(tick, 250);
  }
  function nameForm(taken) {
    top();
    $("#view").innerHTML = `<section class="hero" style="padding-top:4vh"><div class="k">Game ${esc(code)}</div><h1 style="font-size:clamp(36px,6vw,64px)">Name your group</h1>
    <p>One device per group. Choose any name you like: it shows on the big screen and the leaderboard.</p></section>
    <form class="card stage" id="nf" style="max-width:640px">${taken ? `<p class="no" style="margin:0">That name is taken. Try another.</p>` : ""}
    <label class="k" for="nm">Your group name</label>
    <input class="in" id="nm" maxlength="20" placeholder="Type your group name" autocomplete="off" style="font-size:22px">
    <div class="k">Need an idea? Tap one, or use it as a starting point:</div>
    <div class="row">${NAMES.map(n => `<button type="button" class="chip" data-n="${esc(n)}">${esc(n)}</button>`).join("")}</div>
    <button class="btn pri huge" type="submit">Join game ${esc(code)}</button></form>`;
    $("#nf").addEventListener("click", (e) => { const b = e.target.closest("[data-n]"); if (b) { $("#nm").value = b.dataset.n; $("#nm").focus(); } });
    $("#nf").addEventListener("submit", (e) => { e.preventDefault(); const n = $("#nm").value.trim(); if (!n) return; me = { tid: null, name: n }; connect(); });
  }
  function connect() {
    S.phase = "connecting"; render();
    if (net) return send({ t: "hello", tid: me.tid, name: me.name });
    net = NET.join(code, {
      onOpen: () => { online = true; send({ t: "hello", tid: me.tid, name: me.name }); top(); },
      onData: onMsg,
      onClose: () => { online = false; top(); },
      onError: () => { online = false; top(); if (S.phase === "connecting") render(); },
    });
  }
  function send(m) { net && net.send(m); }
  function onMsg(m) {
    lastPing = Date.now(); online = true;
    if (m.t === "welcome") { me = { tid: m.tid, name: m.name }; UI.store.set("adv-me-" + code + SLOT, me); return; }
    if (m.t === "taken") { me = null; UI.store.del("adv-me-" + code + SLOT); nameForm(true); return; }
    if (m.t === "state") {
      const prevKey = S.phase + ":" + S.ri + ":" + S.submitted + ":" + (S.result ? 1 : 0);
      if (m.ri !== S.ri || m.rs !== S.rs) { D = null; autoSent = false; }
      S = m; deadline = Date.now() + (m.remaining || 0);
      if (S.phase === "live" && !D) loadD();
      const key = S.phase + ":" + S.ri + ":" + S.submitted + ":" + (S.result ? 1 : 0);
      top();
      if (key !== prevKey || !(S.phase === "live" && !S.submitted)) render();
    }
  }
  function top() {
    $("#dot").classList.toggle("off", !online);
    const t = S.phase === "live" ? `<span class="chip"><span class="timer" id="tmr">–:––</span></span>` : "";
    $("#topr").innerHTML = me && me.name ? `${t}<span class="chip">${esc(me.name)} <b>${S.total == null ? "?" : S.total || 0}</b></span>` : "";
  }
  function tick() {
    if (online && Date.now() - lastSent > 4000) { lastSent = Date.now(); send({ t: "ping" }); }
    if (online && lastPing && Date.now() - lastPing > 10000) { online = false; top(); }
    if (S.phase !== "live") return;
    const left = Math.max(0, deadline - Date.now()), el = $("#tmr");
    if (el) { const s = Math.ceil(left / 1000); el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; el.classList.toggle("warn", s <= 10); }
    if (left <= 0 && !S.submitted && !autoSent && D) { autoSent = true; submit(true); }
  }

  // ---------- rendering ----------
  function render() {
    const v = $("#view");
    if (S.phase === "connecting") { v.innerHTML = `<section class="hero"><div class="oracle">Connecting to game ${esc(code)}…</div><p>If this takes more than a few seconds, check the code and the Wi-Fi.</p><div class="row"><button class="btn" id="chg">Use a different name</button></div></section>`; const b = $("#chg"); if (b) b.onclick = () => { UI.store.del("adv-me-" + code + SLOT); location.reload(); }; return; }
    if (S.phase === "lobby") return lobby();
    if (S.phase === "final") return final();
    if (S.phase === "reveal" && S.result) return result();
    if (S.phase === "live" && !S.submitted) return play();
    waiting();
  }
  function roster() { return `<div class="row">${(S.roster || []).map(r => `<span class="chip" style="opacity:${r.online ? 1 : .4}">${r.done ? "✓ " : ""}${esc(r.name)}</span>`).join("")}</div>`; }
  function lobby() {
    $("#view").innerHTML = `<section class="hero"><div class="oracle">Group "${esc(me.name)}" registered.</div><h1 style="font-size:clamp(36px,6vw,64px)">You're in.</h1>
    <p>Keep this screen open. When the presenter starts a round, it appears here for everyone at the same time.</p></section>
    <div class="card stage"><h3>How it works</h3><ol class="list"><li>Your group shares <b>this one device</b>. Talk it through together before you lock an answer.</li><li>Every round has a timer. When it runs out, your answer locks automatically.</li><li>Two rounds on the same tree: first fill it in, then prune it.</li><li>Points are automatic. The first perfect answer in each round gets a <b>+1 bonus</b>.</li></ol></div>
    <div class="card stage"><div class="k">Groups in the game</div>${roster()}</div>`;
  }
  function waiting() {
    const r = ROUNDS[S.ri];
    $("#view").innerHTML = `<section class="hero"><div class="k">Round ${r.n} · ${r.t}</div><h1 style="font-size:clamp(36px,6vw,64px)">${S.phase === "live" ? "Locked in ✓" : "Time's up"}</h1>
    <p>${S.phase === "live" ? "Waiting for the other groups. Eyes on the big screen." : "The presenter will reveal the answer in a moment."}</p></section><div class="card stage"><div class="k">Groups locked in</div>${roster()}</div>`;
  }
  function result() {
    const r = ROUNDS[S.ri], x = S.result;
    $("#view").innerHTML = `<div class="bar"><div><div class="k">Round ${r.n} · ${r.topic}</div><h2>${r.t}: answer</h2></div><div class="row"><span class="chip">Rank <b>${S.rank || "–"}</b> of ${S.nTeams}</span></div></div>
    <div class="card stage pop"><div class="row"><div><div class="k">Your group scored</div><div class="pts">${x.pts >= 0 ? "+" : ""}${x.pts}${x.bonus ? " ⚡" : ""}</div></div><span class="sp"></span><div class="k">${x.bonus ? "Lightning bonus: first perfect answer (+1 included)" : ""}</div></div>
    ${detail(r.id, x.detail)}</div><div class="stage" style="margin-top:16px">${A.solution(r.id)}</div>`;
  }
  function detail(id, d) {
    if (!d) return "";
    const li = (ok, t) => `<li class="${ok ? "ok" : "no"}">${ok ? "✓" : "✗"} ${t}</li>`;
    if (id === "fill") return `<ul class="list">${["D", "E", "F", "G", "B", "C", "A"].map((k, i) => li(d.c[i], "Box " + k)).join("")}${li(d.mv, "MAX's move")}</ul>`;
    if (id === "prune") return `<ul class="list">${li(d.hasE, "Leaf 1 (under E) crossed out")}${li(d.hasG, "G and its leaves crossed out")}${d.wrong ? li(false, "Something alpha-beta does look at was crossed out (0 points)") : ""}</ul>`;
    if (id === "warm") return `<ul class="list">${A.WQ.map((q, i) => li(d[i], (i + 1) + ". " + esc(q.q))).join("")}</ul>`;
    if (id === "scope") return `<ul class="list">${A.SC.map((it, i) => li(d[i][0] && d[i][1] !== false, esc(it.q.length > 40 ? it.q.slice(0, 38) + "…" : it.q))).join("")}</ul>`;
    if (id === "relay") return `<ul class="list">${["MAX level (D, E, F, G)", "MIN level (B, C)", "Root value A", "Move"].map((t, i) => li(d[i], t)).join("")}</ul>`;
    if (id === "cross") return `<ul class="list">${li(d.has9, "Leaf 9 crossed out")}${li(d.hasG, "G subtree crossed out")}${d.wrong ? li(false, "Something alpha-beta does examine was crossed out (0 points)") : ""}</ul>`;
    if (id === "peek") { const n = { open: "opened", good: "pruned with a correct proof (+2)", weak: "pruned, wrong proof (0)", bad: "skipped but needed (−2)", none: "–" };
      return `<ul class="list">${li(d.rootOk, "Root value 7")}${li(d.moveOk, "Move C")}</ul><p class="mut" style="margin:0">${d.st.map((s, i) => `L${i + 1} ${n[s] || s}`).join(" · ")}</p>`; }
    if (id === "order") return `<p style="margin:0">You said <b>${esc(d.n)}</b>. The answer is <b>5</b>.</p>`;
    if (id === "gambit") return `<ul class="list">${li(d.rootOk, "Root value 10")}${li(d.moveOk, "Move C")}<li>Pruned leaves: ${d.leaf} point(s)</li>${li(d.winOk, "Window at H = [7, 10]")}<li>Answers ${d.base} ${d.wager >= 0 ? "+" : "−"} wager ${Math.abs(d.wager)}</li></ul>`;
    return "";
  }
  function final() {
    if (S.rank == null) { $("#view").innerHTML = `<section class="hero"><div class="oracle">ORACLE is counting the points…</div><h1 style="font-size:clamp(40px,7vw,80px)">Eyes on the big screen.</h1><p>The final ranking is being revealed now.</p></section>`; return; }
    const win = S.rank === 1;
    $("#view").innerHTML = `<section class="hero"><div class="oracle">${win ? "ORACLE has been outplayed." : "Good game. ORACLE noticed."}</div>
    <h1 style="font-size:clamp(44px,8vw,96px);color:${win ? "var(--max)" : "var(--ink)"}">${S.rank ? "#" + S.rank : ""} ${esc(me.name)}</h1><p>${S.total} points. Well played!</p></section>`;
  }

  // ---------- rounds ----------
  function head(extra = "") {
    const r = ROUNDS[S.ri];
    return `<div class="bar"><div><div class="k">Round ${r.n} · ${r.topic}</div><h2>${r.t}</h2></div><div class="row">${extra}</div></div>`;
  }
  function submitBar(ok, label = "Lock our answer") { return `<div class="card row"><span class="mut">Lock when your whole group agrees. It locks automatically when time runs out.</span><span class="sp"></span><button class="btn go" data-act="submit" ${ok ? "" : "disabled"}>${label}</button></div>`; }
  function play() {
    const id = ROUNDS[S.ri].id;
    if (!D) loadD();
    ({ fill: pFill, prune: pPrune, warm: pWarm, scope: pScope, relay: pRelay, cross: pCross, peek: pPeek, order: pOrder, gambit: pGambit })[id]();
  }
  function pFill() {
    const ready = ["A", "B", "C", "D", "E", "F", "G"].every(k => D.v[k] != null) && D.move;
    $("#view").innerHTML = `${head()}<div class="stage"><div class="card task">Tap each empty box and type its value. Start at the bottom: <b style="color:var(--max)">▲ MAX</b> takes the largest child, <b style="color:var(--min)">▼ MIN</b> takes the smallest.</div>
    ${svgTree(A.QUICK, { H: 470, look: n => n.t === "leaf" ? {} : { box: true, boxOn: D.v[n.id] != null, tag: fmt(D.v[n.id]), tap: "fv" } })}
    <div class="card row"><span class="task">Which move does MAX play at the top?</span><div class="seg">${["B", "C"].map(m => `<button class="${D.move === m ? "on" : ""}" data-act="fm" data-m="${m}">${m}</button>`).join("")}</div></div>
    ${submitBar(ready)}</div>`;
  }
  function pPrune() {
    const x = new Set(D.x);
    $("#view").innerHTML = `${head()}<div class="stage"><div class="card task">Same tree. Going left to right, tap every leaf or node that <b>alpha-beta never needs to look at</b>. Tap again to undo.</div>
    ${svgTree(A.QUICK, { H: 470, look: n => n.id === "A" ? {} : n.t === "leaf" ? { x: x.has(n.id), tap: "px" } : { tag: x.has(n.id) ? "" : fmt(A.minimax(n)), x: x.has(n.id), tap: "px" }, edge: (p, k) => x.has(k.id) ? "x" : "" })}
    ${submitBar(true)}</div>`;
  }
  function pWarm() {
    $("#view").innerHTML = `${head()}<div class="card task">Eight quick questions. Agree as a group, pick one answer each, then lock.</div>
    <div class="stage">${A.WQ.map((x, i) => `<div class="card stage"><div class="row"><span class="mono mut">${i + 1}</span><h3 style="font-size:21px">${esc(x.q)}</h3></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">${x.o.map((o, j) => `<button class="btn" style="text-align:left;font-weight:600;${D.ans[i] === j ? "background:var(--max);color:#1a1200;border-color:var(--max)" : ""}" data-act="wa" data-i="${i}" data-j="${j}">${esc(o)}</button>`).join("")}</div></div>`).join("")}</div>
    ${submitBar(A.WQ.every((x, i) => D.ans[i] != null))}`;
  }
  function pScope() {
    const it = A.SC;
    $("#view").innerHTML = `${head()}<div class="card task">For each scenario: does it fit our assumptions (deterministic, fully observable, two players taking turns, zero-sum)? If it breaks one, pick which.</div>
    <div class="stage">${it.map((s, i) => { const a = D.ans[i] || {}; return `<div class="card stage"><div class="row"><span class="mono mut">${i + 1}</span><h3 style="font-size:22px">${esc(s.q)}</h3></div>
      <div class="seg"><button class="${a.v === "F" ? "on" : ""}" data-act="sv" data-i="${i}" data-v="F" style="font-family:var(--H)">FITS</button><button class="${a.v === "B" ? "on" : ""}" data-act="sv" data-i="${i}" data-v="B" style="font-family:var(--H)">BREAKS</button></div>
      ${a.v === "B" ? `<div class="row">${A.ASM.map(([k, l]) => `<button class="chip" style="${a.asm === k ? "background:var(--red);border-color:var(--red);color:#fff" : ""}" data-act="sa" data-i="${i}" data-k="${k}">${l}</button>`).join("")}</div>` : ""}</div>`; }).join("")}</div>
    ${submitBar(it.every((s, i) => D.ans[i] && D.ans[i].v && (D.ans[i].v === "F" || D.ans[i].asm)))}`;
  }
  const LV = { 1: ["D", "E", "F", "G"], 2: ["B", "C"], 3: ["A"] };
  const SEATS = { 1: ["Seat 1 · MAX level", "#FFB020", "Fill D, E, F and G. Each ▲ takes the MAX of its two leaves."], 2: ["Seat 2 · MIN level", "#22D3EE", "Fill B and C. Each ▼ takes the MIN of its two children."], 3: ["Seat 3 · Root", "#FFB020", "Fill A and choose ORACLE's move."], 4: ["Seat 4 · Verifier", "#34D399", "Check every box. You may send it back once, then lock it."] };
  function pRelay() {
    const st = D, [sn, sc, sd] = SEATS[st.seat], mine = LV[st.seat] || [];
    const ready = mine.every(id => st.v[id] != null) && (st.seat !== 3 || st.move);
    $("#view").innerHTML = `${head()}<div class="stage"><div class="card"><span class="seat" style="background:${sc}">${sn}</span><div class="task" style="margin-top:8px">${sd}</div><div class="k" style="margin-top:6px">Only this person holds the device. Everyone else can coach out loud.</div></div>
    ${svgTree(A.RELAY, { H: 470, look: n => n.t === "leaf" ? {} : { box: true, boxOn: st.v[n.id] != null, tag: fmt(st.v[n.id]), tap: mine.includes(n.id) ? "rv" : null, hl: mine.includes(n.id) } })}
    ${st.seat === 3 ? `<div class="card row"><span class="task">ORACLE's move at A:</span><div class="seg">${["B", "C"].map(m => `<button class="${st.move === m ? "on" : ""}" data-act="mv" data-m="${m}">${m}</button>`).join("")}</div></div>` : ""}
    ${st.seat < 4 ? `<div class="card row"><span class="mut">Tap the highlighted boxes to fill them.</span><span class="sp"></span><button class="btn pri" data-act="seatdone" ${ready ? "" : "disabled"}>Done · pass the device</button></div>`
      : `<div class="card row">${st.sent ? '<span class="mut">Already sent back once.</span>' : [1, 2, 3].map(s => `<button class="btn" data-act="sendback" data-s="${s}">Back to Seat ${s}</button>`).join("")}<span class="sp"></span><button class="btn go" data-act="submit">Lock our answer</button></div>`}</div>`;
  }
  function pCross() {
    const x = new Set(D.x);
    $("#view").innerHTML = `${head()}<div class="stage"><div class="card task">Same tree as the Relay, but now ORACLE runs <b>alpha-beta</b>, left to right. Tap every leaf and node it <b>never examines</b>. Tap again to undo.</div>
    ${svgTree(A.RELAY, { H: 470, look: n => n.id === "A" ? {} : n.t === "leaf" ? { x: x.has(n.id), tap: "cx" } : { tag: x.has(n.id) ? "" : fmt(A.minimax(n)), x: x.has(n.id), tap: "cx" }, edge: (p, k) => x.has(k.id) ? "x" : "" })}
    ${submitBar(true)}</div>`;
  }
  function pPeek() {
    const p = D;
    const look = n => {
      if (n.t !== "leaf") return n.id === "A" ? { tag: p.root != null ? fmt(p.root) : "" } : {};
      const k = +n.id.slice(1), s = p.st[k];
      if (s === "open") return { label: fmt(n.v) };
      if (s) return { sealed: true, x: true, label: "L" + (k + 1) };
      return { sealed: true, hl: k === p.i, label: "L" + (k + 1), dim: k > p.i };
    };
    let panel;
    if (p.proof) {
      const pr = p.proof;
      panel = `<div class="card stage"><h3>Prune Proof for L${p.i + 1}</h3>
      <div class="row task">Skip L${p.i + 1} because node <div class="seg">${["B", "C", "D"].map(m => `<button class="${pr.node === m ? "on" : ""}" data-act="pfn" data-m="${m}">${m}</button>`).join("")}</div></div>
      <div class="row task">is already ≤ <button class="slot${pr.bound != null ? " f" : ""}" data-act="pfb">${fmt(pr.bound) || "?"}</button> and MAX already has <button class="slot${pr.alpha != null ? " f" : ""}" data-act="pfa">${fmt(pr.alpha) || "?"}</button></div>
      <div class="row"><button class="btn" data-act="pfcancel">Back</button><span class="sp"></span><button class="btn bad" data-act="pfgo" ${pr.node && pr.bound != null && pr.alpha != null ? "" : "disabled"}>Prune L${p.i + 1}</button></div></div>`;
    } else if (p.i < 9) {
      panel = `<div class="card row"><span class="task">Next: <b class="mono">L${p.i + 1}</b></span><span class="sp"></span><button class="btn pri" data-act="pkopen">Open L${p.i + 1}</button><button class="btn bad" data-act="pkprune">Prune L${p.i + 1}…</button></div>`;
    } else {
      panel = `<div class="card stage"><div class="row task">Root value <button class="slot${p.root != null ? " f" : ""}" data-act="pkroot">${fmt(p.root) || "?"}</button>
      <span style="margin-left:8px">ORACLE's move</span><div class="seg">${["B", "C", "D"].map(m => `<button class="${p.move === m ? "on" : ""}" data-act="pkmv" data-m="${m}">${m}</button>`).join("")}</div></div></div>${submitBar(p.root != null && p.move)}`;
    }
    $("#view").innerHTML = `${head()}<div class="stage"><div class="card task">Leaves are sealed. Open them <b>in order</b>, or prune one with a correct proof (+2; a wrong skip is −2). Then give the root value and ORACLE's move.</div>
    ${svgTree(A.PEEK, { H: 330, look, edge: (pa, k) => p.st[+k.id.slice(1)] && p.st[+k.id.slice(1)] !== "open" ? "x" : "" })}${panel}</div>`;
  }
  function pOrder() {
    $("#view").innerHTML = `${head()}<div class="stage"><div class="card task">ORACLE rearranged Pay to Peek's nine numbers. <b>How many leaves must alpha-beta open now?</b> Exact = 2 points, off by one = 1.</div>
    ${svgTree(A.ORDER, { H: 330 })}
    <div class="card row"><button class="btn" data-act="odm" style="font-size:28px;min-width:64px">−</button><div class="pts" style="min-width:90px;text-align:center">${D.n}</div><button class="btn" data-act="odp" style="font-size:28px;min-width:64px">+</button></div>${submitBar(true)}</div>`;
  }
  function pGambit() {
    const g = D, cap = Math.max(0, Math.min(10, S.total || 0)), x = new Set(g.x);
    if (!g.wl) {
      $("#view").innerHTML = `${head()}<div class="card stage"><h3>Wager before you see the tree</h3>
      <p class="task">If your root value <b>and</b> move are both right, you win the wager. Otherwise you lose it. Maximum 10, and no more than your score (${S.total || 0}).</p>
      <div class="row"><button class="btn" data-act="wgm" style="font-size:28px;min-width:64px">−</button><div class="pts" style="min-width:90px;text-align:center">${g.wager}</div><button class="btn" data-act="wgp" data-cap="${cap}" style="font-size:28px;min-width:64px">+</button><span class="sp"></span><button class="btn pri" data-act="wglock">Lock wager · show the tree</button></div></div>`;
      return;
    }
    $("#view").innerHTML = `${head(`<span class="chip">Wager <b>${g.wager}</b></span>`)}<div class="stage">
    ${svgTree(A.GAMBIT, { H: 470, tri: 40, lw: 54, look: n => n.t === "leaf" ? { x: x.has(n.id), tap: "gx" } : n.id === "A" ? { tag: g.root != null ? fmt(g.root) : "" } : n.id === "H" ? { hl: true } : {}, edge: (p, k) => x.has(k.id) ? "x" : "" })}
    <div class="card stage"><div class="row task"><b class="mono">1</b> Root value <button class="slot${g.root != null ? " f" : ""}" data-act="gbroot">${fmt(g.root) || "?"}</button> Move <div class="seg">${["B", "C", "D"].map(m => `<button class="${g.move === m ? "on" : ""}" data-act="gbmv" data-m="${m}">${m}</button>`).join("")}</div></div>
    <div class="task"><b class="mono">2</b> Tap every leaf alpha-beta prunes (${x.size} marked). +1 each correct, −1 each wrong.</div>
    <div class="row task"><b class="mono">3</b> Window when <b>H</b> is entered: [ <button class="slot${g.a != null ? " f" : ""}" data-act="gba">${fmt(g.a) || "α"}</button> , <button class="slot${g.b != null ? " f" : ""}" data-act="gbb">${fmt(g.b) || "β"}</button> ]</div></div>
    ${submitBar(g.root != null && g.move, "Lock our final answer")}</div>`;
  }

  function answer() {
    const id = ROUNDS[S.ri].id, d = D || {};
    if (id === "fill") return { v: d.v, move: d.move };
    if (id === "prune") return { x: d.x };
    if (id === "warm") return { ans: d.ans };
    if (id === "scope") return { ans: d.ans };
    if (id === "relay") return { v: d.v, move: d.move };
    if (id === "cross") return { x: d.x };
    if (id === "peek") return { st: d.st.map(s => s && s !== "open" ? { node: s.node, bound: enc(s.bound), alpha: enc(s.alpha) } : s), root: enc(d.root), move: d.move };
    if (id === "order") return { n: d.n };
    if (id === "gambit") return { wager: d.wl ? d.wager : 0, root: enc(d.root), move: d.move, x: d.x, a: enc(d.a), b: enc(d.b) };
  }
  function submit(auto) {
    send({ t: "submit", ri: S.ri, answer: answer(), auto: !!auto });
    S.submitted = true; render();
  }

  document.addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-act]"); if (!a || !D || S.phase !== "live" || S.submitted) return;
    const act = a.dataset.act, rr = () => { saveD(); play(); };
    switch (act) {
      case "submit": UI.confirmBox("Lock your group's answer?", "Lock it", () => submit(false), "Make sure everyone agrees. It can't be changed."); return;
      case "fv": UI.pad("Value of " + a.dataset.id, v => { D.v[a.dataset.id] = v; rr(); }); break;
      case "fm": D.move = a.dataset.m; rr(); break;
      case "px": { const s2 = new Set(D.x); s2.has(a.dataset.id) ? s2.delete(a.dataset.id) : s2.add(a.dataset.id); D.x = [...s2]; rr(); break; }
      case "wa": D.ans[+a.dataset.i] = +a.dataset.j; rr(); break;
      case "sv": D.ans[+a.dataset.i] = { v: a.dataset.v, asm: null }; rr(); break;
      case "sa": D.ans[+a.dataset.i].asm = a.dataset.k; rr(); break;
      case "rv": UI.pad("Value of " + a.dataset.id, v => { D.v[a.dataset.id] = v; rr(); }); break;
      case "mv": D.move = a.dataset.m; rr(); break;
      case "seatdone": { const nx = D.from ? 4 : D.seat + 1; UI.confirmBox(`Pass the device to ${SEATS[nx][0].split(" · ")[0]}`, "Got it", () => { D.from = null; D.seat = nx; rr(); }); break; }
      case "sendback": D.sent = true; D.from = 4; D.seat = +a.dataset.s; rr(); break;
      case "cx": { const s = new Set(D.x); s.has(a.dataset.id) ? s.delete(a.dataset.id) : s.add(a.dataset.id); D.x = [...s]; rr(); break; }
      case "pkopen": D.st[D.i] = "open"; D.i++; rr(); break;
      case "pkprune": D.proof = { node: null, bound: null, alpha: null }; rr(); break;
      case "pfn": D.proof.node = a.dataset.m; rr(); break;
      case "pfb": UI.pad("is already ≤", v => { D.proof.bound = v; rr(); }, true); break;
      case "pfa": UI.pad("MAX already has", v => { D.proof.alpha = v; rr(); }, true); break;
      case "pfcancel": D.proof = null; rr(); break;
      case "pfgo": D.st[D.i] = { node: D.proof.node, bound: D.proof.bound, alpha: D.proof.alpha }; D.proof = null; D.i++; rr(); break;
      case "pkroot": UI.pad("Root value", v => { D.root = v; rr(); }); break;
      case "pkmv": D.move = a.dataset.m; rr(); break;
      case "odm": D.n = Math.max(0, D.n - 1); rr(); break;
      case "odp": D.n = Math.min(9, D.n + 1); rr(); break;
      case "wgm": D.wager = Math.max(0, D.wager - 1); rr(); break;
      case "wgp": D.wager = Math.min(+a.dataset.cap, D.wager + 1); rr(); break;
      case "wglock": UI.confirmBox(`Lock a wager of ${D.wager}?`, "Lock wager", () => { D.wl = true; rr(); }); break;
      case "gbroot": UI.pad("Root value", v => { D.root = v; rr(); }); break;
      case "gbmv": D.move = a.dataset.m; rr(); break;
      case "gx": { const s = new Set(D.x); s.has(a.dataset.id) ? s.delete(a.dataset.id) : s.add(a.dataset.id); D.x = [...s]; rr(); break; }
      case "gba": UI.pad("α when H is entered", v => { D.a = v; rr(); }, true); break;
      case "gbb": UI.pad("β when H is entered", v => { D.b = v; rr(); }, true); break;
    }
  });

  window.TEAM = { start };
})();
