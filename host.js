// Presenter screen: runs the game, the timer, scoring, reveals and the leaderboard.
(function () {
  const A = ADV, { esc, fmt, ROUNDS, svgTree } = A;
  const $ = UI.$;
  const ALPH = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const COLORS = ["#FFB020", "#22D3EE", "#34D399", "#F472B6", "#A78BFA", "#FB923C", "#60A5FA", "#FACC15"];
  let H, net, cid2tid = {}, tid2cid = {}, seen = {}, lastBeep = -1, ready = false;

  const save = () => UI.store.set("adv-host-" + H.code, H);
  const newCode = () => Array.from({ length: 4 }, () => ALPH[Math.floor(Math.random() * ALPH.length)]).join("");
  const joinURL = () => location.origin + location.pathname + "?join=" + H.code;
  const tids = () => H.order.filter(t => H.teams[t]);
  const online = (tid) => !!tid2cid[tid] && Date.now() - (seen[tid] || 0) < 12000;
  const revealedUpTo = () => H.phase === "reveal" || H.phase === "final" ? H.ri : H.ri - 1;
  function totalOf(tid, upto = revealedUpTo()) {
    const t = H.teams[tid]; let s = t.adj || 0;
    Object.entries(t.scores).forEach(([ri, x]) => { if (+ri <= upto) s += x.pts + (x.bonus || 0); });
    return s;
  }
  function ranked(upto) { return tids().map(t => ({ tid: t, name: H.teams[t].name, color: H.teams[t].color, total: totalOf(t, upto) })).sort((a, b) => b.total - a.total); }
  const rankOf = (tid) => { const me = totalOf(tid); return 1 + tids().filter(t => totalOf(t) > me).length; };

  function start() {
    const cur = UI.store.get("adv-host-current", null), old = cur && UI.store.get("adv-host-" + cur, null);
    if (old && old.phase !== "final" && Object.keys(old.teams).length) {
      $("#view").innerHTML = `<section class="hero"><div class="oracle">A game is already in progress on this laptop.</div><h1 style="font-size:clamp(40px,6vw,72px)">Resume game ${esc(old.code)}?</h1>
      <p>${Object.keys(old.teams).length} groups · ${old.phase === "lobby" ? "in the lobby" : "round " + ROUNDS[old.ri].n}</p>
      <div class="row"><button class="btn pri huge" id="res">Resume ${esc(old.code)}</button><button class="btn huge" id="nw">Start a new game</button></div></section>`;
      $("#res").onclick = () => boot(old);
      $("#nw").onclick = () => boot(null);
    } else boot(null);
  }
  function boot(old) {
    document.body.classList.add("host");
    H = old || { code: newCode(), phase: "lobby", ri: 0, endsAt: 0, teams: {}, order: [], first: {}, finalStep: 0 };
    UI.store.set("adv-host-current", H.code); save();
    net = NET.host(H.code, {
      onOpen: () => { ready = true; render(); },
      onJoin: () => {},
      onData: onData,
      onLeave: (cid) => { const t = cid2tid[cid]; if (t && tid2cid[t] === cid) delete tid2cid[t]; delete cid2tid[cid]; render(true); },
      onError: (e) => { const el = $("#neterr"); if (el) el.textContent = "Connection problem: " + (e && e.type ? e.type : "unknown") + ". Check the internet connection, then reload this page."; },
    });
    render();
    setInterval(tick, 250);
    setInterval(() => broadcast(), 3000);
  }

  function onData(cid, m) {
    if (!m || typeof m !== "object") return;
    if (m.t === "hello") {
      let tid = m.tid && H.teams[m.tid] ? m.tid : null;
      const name = String(m.name || "").trim().slice(0, 20) || "Group";
      if (!tid) {
        const same = tids().find(t => H.teams[t].name.toLowerCase() === name.toLowerCase());
        if (same && online(same) && tid2cid[same] !== cid) { net.send(cid, { t: "taken" }); return; }
        if (same) tid = same;
        else {
          if (H.phase === "final") return;
          tid = Math.random().toString(36).slice(2, 10);
          H.teams[tid] = { name, color: COLORS[H.order.length % COLORS.length], scores: {}, adj: 0 };
          H.order.push(tid); save();
        }
      }
      cid2tid[cid] = tid; tid2cid[tid] = cid; seen[tid] = Date.now();
      net.send(cid, { t: "welcome", tid, name: H.teams[tid].name });
      sendState(tid); render(true); broadcast();
      return;
    }
    const tid = cid2tid[cid]; if (!tid) return;
    seen[tid] = Date.now();
    if (m.t === "submit") {
      const grace = H.phase === "live" || (H.phase === "locked" && Date.now() - H.endsAt < 4000);
      if (!grace || m.ri !== H.ri || H.teams[tid].scores[H.ri]) { sendState(tid); return; }
      const id = ROUNDS[H.ri].id;
      const r = A.score(id, m.answer, { total: totalOf(tid, H.ri - 1) });
      const rec = { pts: r.pts, detail: r.detail, at: Date.now(), auto: !!m.auto, bonus: 0 };
      if (r.perfect && !H.first[H.ri]) { H.first[H.ri] = tid; rec.bonus = 1; }
      H.teams[tid].scores[H.ri] = rec; save();
      render(true); broadcast();
      if (H.phase === "live" && tids().every(t => H.teams[t].scores[H.ri] || !online(t))) UI.beep(660, .2);
    }
  }
  function stateFor(tid) {
    const t = H.teams[tid], rec = t.scores[H.ri];
    return {
      t: "state", phase: H.phase, ri: H.ri, rs: H.rs || 0, remaining: H.phase === "live" ? Math.max(0, H.endsAt - Date.now()) : 0,
      total: H.phase === "final" && H.finalStep < tids().length ? null : totalOf(tid), submitted: !!rec, nTeams: tids().length, rank: H.phase === "final" && H.finalStep < tids().length ? null : rankOf(tid),
      result: (H.phase === "reveal") && rec ? { pts: rec.pts + (rec.bonus || 0), bonus: rec.bonus, detail: rec.detail } : null,
      roster: tids().map(x => ({ name: H.teams[x].name, online: online(x), done: !!H.teams[x].scores[H.ri] && (H.phase === "live" || H.phase === "locked") })),
    };
  }
  function sendState(tid) { const c = tid2cid[tid]; if (c) net.send(c, stateFor(tid)); }
  function broadcast() { tids().forEach(sendState); }

  // ---------- flow ----------
  function startRound(ri) {
    H.ri = ri; H.phase = "live"; H.rs = Date.now(); H.endsAt = H.rs + ROUNDS[ri].secs * 1000; lastBeep = -1; save();
    UI.beep(523, .15); setTimeout(() => UI.beep(784, .25), 160);
    render(); broadcast();
  }
  function lock() {
    if (H.phase !== "live") return;
    H.phase = "locked"; save(); UI.beep(220, .6, .2); render(); broadcast();
    setTimeout(() => { // fill in groups that never submitted
      if (H.phase !== "locked") return;
      const id = ROUNDS[H.ri].id;
      tids().forEach(t => { if (!H.teams[t].scores[H.ri]) { const r = A.score(id, {}, { total: 0 }); H.teams[t].scores[H.ri] = { pts: 0, detail: r.detail, missed: true, bonus: 0 }; } });
      save(); render(true);
    }, 4000);
  }
  function reveal() {
    const id = ROUNDS[H.ri].id;
    tids().forEach(t => { if (!H.teams[t].scores[H.ri]) { const r = A.score(id, {}, { total: 0 }); H.teams[t].scores[H.ri] = { pts: 0, detail: r.detail, missed: true, bonus: 0 }; } });
    H.phase = "reveal"; save(); render(); broadcast();
  }
  function tick() {
    if (!H || H.phase !== "live") return;
    const left = H.endsAt - Date.now(), s = Math.ceil(left / 1000), el = $("#bigt");
    if (el) { el.textContent = `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`; el.classList.toggle("warn", s <= 10); }
    const ring = $("#ring"); if (ring) ring.style.strokeDashoffset = String(565 * (1 - Math.max(0, left) / (ROUNDS[H.ri].secs * 1000)));
    if (s <= 5 && s > 0 && s !== lastBeep) { lastBeep = s; UI.beep(880, .08); }
    if (left < -1500) lock();
  }

  // ---------- views ----------
  function top() {
    $("#dot").classList.toggle("off", !ready);
    $("#topr").innerHTML = H ? `<span class="chip">Code <b>${esc(H.code)}</b></span><span class="chip">${tids().length} groups</span><button class="chip" id="menu">Menu</button>` : "";
    const m = $("#menu"); if (m) m.onclick = menu;
  }
  function menu() {
    UI.dialog(`<h3>Presenter menu</h3>
    <button class="btn" data-h="qr">Show the join QR code</button>
    <button class="btn" data-ui="sheet">Exam sheet</button>
    ${H.phase !== "lobby" ? ROUNDS.map((r, i) => `<button class="btn" data-h="jump" data-i="${i}">Restart Round ${r.n}: ${r.t}</button>`).join("") : ""}
    <button class="btn bad" data-h="newgame">End this game and start a new one</button><button class="btn" data-ui="close">Close</button>`);
  }
  function teamChips(showDone) {
    return `<div class="row">${tids().map(t => { const x = H.teams[t], d = x.scores[H.ri];
      return `<span class="chip" style="border-color:${x.color};opacity:${online(t) ? 1 : .45};font-size:18px;min-height:48px">${showDone ? (d ? "✓ " : "… ") : ""}<span style="width:10px;height:10px;border-radius:50%;background:${x.color}"></span>${esc(x.name)}${H.phase === "lobby" ? ` <button data-h="kick" data-t="${t}" aria-label="Remove" style="color:var(--mut);font-size:18px;padding:0 4px">×</button>` : ""}</span>`; }).join("") || '<span class="mut">No groups yet.</span>'}</div>`;
  }
  function question(id) {
    if (id === "warm") return `<div class="stage">${A.WQ.map((x, i) => `<div class="card" style="padding:12px 18px"><div style="font-size:clamp(17px,2vw,22px);font-weight:600"><span class="mono mut">${i + 1}</span> ${esc(x.q)}</div><div class="mut" style="font-size:15px">${x.o.map((o, j) => "ABCD"[j] + ") " + esc(o)).join(" · ")}</div></div>`).join("")}</div>`;
    if (id === "scope") return `<div class="stage">${A.SC.map((s, i) => `<div class="card row" style="padding:14px 18px"><span class="mono mut" style="font-size:22px">${i + 1}</span><span style="font-size:clamp(18px,2.2vw,26px);font-weight:600">${esc(s.q)}</span></div>`).join("")}</div>`;
    if (id === "relay") return svgTree(A.RELAY, { H: 470, look: n => n.t === "leaf" ? {} : { box: true } });
    if (id === "cross") return svgTree(A.RELAY, { H: 470, look: n => n.t === "leaf" || n.id === "A" ? {} : { tag: fmt(A.minimax(n)) } });
    if (id === "peek") return svgTree(A.PEEK, { H: 330, look: n => n.t === "leaf" ? { sealed: true, label: "L" + (+n.id.slice(1) + 1) } : {} });
    if (id === "order") return svgTree(A.ORDER, { H: 330 });
    if (id === "gambit") return `<div class="card" style="text-align:center;padding:48px"><div class="oracle" style="justify-content:center">Wager first. The tree appears on your device after you lock it.</div><p class="mut">Depth 3 · 12 leaves · exam level</p></div>`;
  }
  function render(soft) {
    top();
    if (soft && (H.phase === "live" || H.phase === "locked")) { const el = $("#chips"); if (el) { el.innerHTML = teamChips(true); const c = $("#donec"); if (c) c.textContent = `${tids().filter(t => H.teams[t].scores[H.ri]).length}/${tids().length}`; return; } }
    if (soft && H.phase === "lobby") { const el = $("#chips"); if (el) { el.innerHTML = teamChips(false); $("#gcount").textContent = tids().length; $("#startb").disabled = !tids().length; return; } }
    ({ lobby, live, locked: live, reveal: vReveal, final: vFinal })[H.phase]();
  }
  function lobby() {
    const url = joinURL();
    $("#view").innerHTML = `<div class="grid" style="grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:24px;align-items:start" id="lob">
      <section class="stage"><div class="oracle">ORACLE: I assume you play perfectly. I still win.</div><h1 style="font-size:clamp(40px,5.5vw,76px)">Join the game</h1>
      <div class="card stage"><div class="k">1 · One device per group opens</div><div class="mono" style="font-size:clamp(16px,1.8vw,22px);word-break:break-all">${esc(url)}</div>
      <div class="k">2 · or goes to the site and types the code</div><div class="mono" style="font-size:clamp(64px,10vw,120px);font-weight:700;letter-spacing:.12em;color:var(--max);line-height:1">${esc(H.code)}</div>
      <div class="k">3 · Name your group, then wait here</div></div>
      <div class="card stage"><h3>How to play</h3><ol class="list" style="font-size:17px;margin:0"><li><b>One device per group.</b> Talk it through, then lock your answer.</li><li><b>7 rounds</b>, each harder than the last, each with a timer. Answers lock when time runs out.</li><li><b>Points are automatic.</b> The first perfect answer in a round gets a ⚡ +1 bonus.</li><li>The <b>last round has a wager</b>, so anyone can still win.</li></ol></div>
      <p class="mono no" id="neterr" style="margin:0">${ready ? "" : "Connecting to the game network…"}</p></section>
      <section class="stage"><div style="background:#fff;border-radius:20px;padding:18px;justify-self:center" id="qr"></div>
      <div class="card stage"><div class="bar"><h3>Groups <span class="mono" id="gcount" style="color:var(--max)">${tids().length}</span></h3></div><div id="chips">${teamChips(false)}</div></div>
      <button class="btn pri huge" id="startb" ${tids().length ? "" : "disabled"}>Start Round 01: Warm-up</button></section></div>
      <style>@media(max-width:900px){#lob{grid-template-columns:1fr!important}}</style>`;
    UI.qr($("#qr"), url, Math.min(340, Math.floor(window.innerWidth * .32)));
    $("#startb").onclick = () => startRound(0);
  }
  function live() {
    const r = ROUNDS[H.ri], locked = H.phase === "locked";
    const done = tids().filter(t => H.teams[t].scores[H.ri]).length;
    $("#view").innerHTML = `<div class="bar"><div><div class="k">Round ${r.n} of ${String(ROUNDS.length).padStart(2, "0")} · ${r.topic}</div><h2 style="font-size:clamp(32px,4.5vw,56px)">${r.t}</h2></div>
      <div class="row" style="gap:18px">${locked ? `<div class="timer warn" style="font-size:clamp(40px,6vw,72px)">TIME</div>` :
      `<svg width="120" height="120" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="90" fill="none" stroke="#1C2436" stroke-width="16"/><circle id="ring" cx="100" cy="100" r="90" fill="none" stroke="#FFB020" stroke-width="16" stroke-linecap="round" stroke-dasharray="565" transform="rotate(-90 100 100)"/></svg><div class="timer" id="bigt" style="font-size:clamp(44px,6vw,80px)">–:––</div>`}</div></div>
      <div class="card task" style="font-size:clamp(18px,2vw,24px);margin:14px 0">${esc(r.task)}</div>
      <div class="grid" style="grid-template-columns:minmax(0,2fr) minmax(260px,1fr);gap:18px;align-items:start" id="lv">
        <div>${question(r.id)}</div>
        <div class="stage"><div class="card stage"><div class="k">Locked in · <span class="mono" id="donec">${done}/${tids().length}</span></div><div id="chips">${teamChips(true)}</div></div>
        ${locked ? `<button class="btn pri huge" id="rev">Reveal the answer</button>` : `<div class="row"><button class="btn" id="plus">+30 s</button><button class="btn bad" id="endn">End round now</button></div>`}</div></div>
      <style>@media(max-width:900px){#lv{grid-template-columns:1fr!important}}</style>`;
    if (locked) $("#rev").onclick = reveal;
    else { $("#plus").onclick = () => { H.endsAt += 30000; save(); broadcast(); }; $("#endn").onclick = () => UI.confirmBox("End this round now?", "End round", () => { H.endsAt = Date.now() - 2000; lock(); }); tick(); }
  }
  function board(upto) {
    const list = ranked(upto), mx = Math.max(1, ...list.map(x => x.total));
    return list.map((x, i) => `<div class="pop" style="animation-delay:${i * .08}s"><div class="row" style="justify-content:space-between"><span style="font-weight:700;font-size:18px">${i + 1}. ${esc(x.name)}</span><span class="row" style="gap:6px"><button class="chip" data-h="adj" data-t="${x.tid}" data-d="-1">−</button><b class="mono" style="font-size:22px;color:var(--max);min-width:44px;text-align:right">${x.total}</b><button class="chip" data-h="adj" data-t="${x.tid}" data-d="1">+</button></span></div>
      <div style="height:12px;border-radius:6px;background:#1C2436;margin-top:6px"><div style="height:12px;border-radius:6px;background:${x.color};width:${Math.max(2, x.total / mx * 100)}%;transition:width .8s"></div></div></div>`).join("");
  }
  function vReveal() {
    const r = ROUNDS[H.ri], last = H.ri === ROUNDS.length - 1;
    const rows = tids().map(t => ({ t, x: H.teams[t], s: H.teams[t].scores[H.ri] || { pts: 0 } })).sort((a, b) => (b.s.pts + (b.s.bonus || 0)) - (a.s.pts + (a.s.bonus || 0)));
    $("#view").innerHTML = `<div class="bar"><div><div class="k">Round ${r.n} of ${String(ROUNDS.length).padStart(2, "0")} · ${r.topic}</div><h2 style="font-size:clamp(30px,4vw,50px)">${r.t}: the answer</h2></div>
      <button class="btn pri huge" id="next">${last ? "Final results" : "Next: Round " + ROUNDS[H.ri + 1].n + " · " + ROUNDS[H.ri + 1].t}</button></div>
      <div class="grid" style="grid-template-columns:minmax(0,1.7fr) minmax(280px,1fr);gap:18px;align-items:start;margin-top:14px" id="rv">
      <div class="stage">${A.solution(r.id)}</div>
      <div class="stage"><div class="card stage"><div class="k">This round</div>${rows.map(({ t, x, s }) => `<div class="row" style="justify-content:space-between"><span style="font-weight:600">${esc(x.name)}${s.missed ? ' <span class="mut">(no answer)</span>' : ""}</span><b class="mono" style="color:${s.pts > 0 ? "var(--grn)" : s.pts < 0 ? "var(--red)" : "var(--mut)"}">${s.pts >= 0 ? "+" : ""}${s.pts}${s.bonus ? " ⚡+1" : ""}</b></div>`).join("")}</div>
      <div class="card stage"><div class="k">Leaderboard</div>${board()}</div></div></div>
      <style>@media(max-width:900px){#rv{grid-template-columns:1fr!important}}</style>`;
    $("#next").onclick = () => { if (last) { H.phase = "final"; H.finalStep = 0; save(); render(); broadcast(); } else startRound(H.ri + 1); };
  }
  function vFinal() {
    const list = ranked(), n = list.length, step = H.finalStep, done = step >= n;
    const shown = list.slice(n - step).reverse(); // lowest first
    $("#view").innerHTML = `<section class="hero" style="padding:3vh 0 2vh"><div class="oracle">ORACLE's final report</div><h1 style="font-size:clamp(40px,6vw,80px)">${done ? `<span style="color:var(--max)">${esc(list[0].name)}</span> wins` : "Final results"}</h1></section>
      <div class="stage" style="max-width:820px">${shown.map((x) => { const place = list.indexOf(x) + 1; return `<div class="card row pop" style="justify-content:space-between;${place === 1 ? "border-color:var(--max);background:#2a2110" : ""}"><span style="font-family:var(--H);font-size:${place === 1 ? 40 : 26}px;font-weight:700">${place}. ${esc(x.name)}</span><b class="mono" style="font-size:${place === 1 ? 44 : 28}px;color:var(--max)">${x.total}</b></div>`; }).reverse().join("")}</div>
      <div class="row" style="margin-top:20px">${done ? "" : `<button class="btn pri huge" id="nx">${step === n - 1 ? "Reveal the winner" : "Reveal next place"}</button>`}</div>
      ${done ? `<div class="card stage pop" style="margin-top:24px"><h2>ORACLE has been outplayed.</h2><ul class="list" style="font-size:20px"><li><b style="color:var(--red)">Adversarial search:</b> plan a strategy against an opponent who plays perfectly.</li><li><b style="color:var(--min)">Minimax:</b> MAX takes the max, MIN takes the min; values back up from the leaves.</li><li><b style="color:var(--max)">Alpha-beta:</b> same answer, fewer nodes. Prune when α ≥ β, best moves first.</li></ul><p class="mut">The exam sheet is on every group's device.</p></div><div id="confetti"></div>` : ""}`;
    const nx = $("#nx"); if (nx) nx.onclick = () => { H.finalStep++; save(); if (H.finalStep >= n) { UI.beep(523, .15); setTimeout(() => UI.beep(659, .15), 150); setTimeout(() => UI.beep(784, .4), 300); } else UI.beep(440, .1); render(); broadcast(); };
    if (done) confetti();
  }
  function confetti() {
    const c = $("#confetti"); if (!c || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cols = ["#FFB020", "#22D3EE", "#34D399", "#FF4D5E", "#E8ECF4"];
    c.innerHTML = `<style>@keyframes fall{to{transform:translateY(110vh) rotate(720deg)}}</style>` + Array.from({ length: 90 }, (_, i) => `<i style="position:fixed;top:-20px;left:${Math.random() * 100}vw;width:${6 + Math.random() * 8}px;height:${10 + Math.random() * 10}px;background:${cols[i % 5]};animation:fall ${2.5 + Math.random() * 2.5}s ${Math.random() * 1.5}s linear forwards;z-index:40;border-radius:2px"></i>`).join("");
  }

  document.addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-h]"); if (!a || !H) return;
    const h = a.dataset.h;
    if (h === "kick") { const t = a.dataset.t; UI.confirmBox(`Remove ${H.teams[t].name}?`, "Remove", () => { delete H.teams[t]; H.order = H.order.filter(x => x !== t); save(); render(); broadcast(); }); }
    if (h === "adj") { H.teams[a.dataset.t].adj = (H.teams[a.dataset.t].adj || 0) + +a.dataset.d; save(); render(); broadcast(); }
    if (h === "qr") { UI.dialog(`<h3>Join: code ${esc(H.code)}</h3><div style="background:#fff;border-radius:16px;padding:16px;justify-self:center" id="qr2"></div><div class="mono" style="word-break:break-all">${esc(joinURL())}</div><button class="btn" data-ui="close">Close</button>`); UI.qr($("#qr2"), joinURL(), 320); }
    if (h === "jump") { const i = +a.dataset.i; UI.confirmBox(`Restart Round ${ROUNDS[i].n}?`, "Restart", () => { tids().forEach(t => delete H.teams[t].scores[i]); delete H.first[i]; startRound(i); }, "Scores for this round are cleared and its timer starts again."); }
    if (h === "newgame") UI.confirmBox("End this game?", "End game", () => { UI.store.del("adv-host-current"); location.reload(); }, "Scores are kept on this laptop, but a new code is created.");
  });

  window.HOST = { start, _H: () => H };
})();
