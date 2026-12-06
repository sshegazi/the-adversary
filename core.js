// Shared game data, scoring and drawing for host and teams.
(function () {
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (v) => v === Infinity ? "+∞" : v === -Infinity ? "−∞" : v == null ? "" : (v < 0 ? "−" + (-v) : String(v));
  // JSON can't carry Infinity: encode/decode numbers
  const enc = (v) => v === Infinity ? "+inf" : v === -Infinity ? "-inf" : v;
  const dec = (v) => v === "+inf" ? Infinity : v === "-inf" ? -Infinity : v;

  const T = (id, t, kids) => ({ id, t, kids });
  const Lf = (id, v) => ({ id, t: "leaf", v, kids: [] });
  const RELAY = T("A", "max", [T("B", "min", [T("D", "max", [Lf("l0", 3), Lf("l1", 5)]), T("E", "max", [Lf("l2", 6), Lf("l3", 9)])]),
    T("C", "min", [T("F", "max", [Lf("l4", 1), Lf("l5", 2)]), T("G", "max", [Lf("l6", 0), Lf("l7", -1)])])]);
  const grp3 = (vals) => T("A", "max", ["B", "C", "D"].map((n, g) => T(n, "min", [0, 1, 2].map(i => Lf("l" + (g * 3 + i), vals[g * 3 + i])))));
  const QUICK = T("A", "max", [T("B", "min", [T("D", "max", [Lf("l0", 3), Lf("l1", 7)]), T("E", "max", [Lf("l2", 9), Lf("l3", 1)])]),
    T("C", "min", [T("F", "max", [Lf("l4", 2), Lf("l5", 4)]), T("G", "max", [Lf("l6", 8), Lf("l7", 6)])])]);
  const PEEK = grp3([3, 6, 4, 8, 7, 9, 5, 1, 12]);
  const ORDER = grp3([7, 8, 9, 3, 6, 4, 1, 5, 12]);
  const GV = [2, 7, 9, 1, 8, 10, 11, 5, 6, 3, 15, 4], GN = ["E", "F", "G", "H", "I", "J"];
  const GAMBIT = T("A", "max", ["B", "C", "D"].map((n, g) => T(n, "min", [0, 1].map(p => T(GN[g * 2 + p], "max", [0, 1].map(i => { const k = g * 4 + p * 2 + i; return Lf("l" + k, GV[k]); }))))));
  const EXAMPLE = T("A", "max", [T("B", "min", [Lf("a", 5), Lf("b", 9), Lf("c", 7)]), T("C", "min", [Lf("d", 3), Lf("e", 8), Lf("f", 6)]), T("D", "min", [Lf("g", 10), Lf("h", 6), Lf("i", 4)])]);

  function nodes(n, out = []) { out.push(n); n.kids.forEach(k => nodes(k, out)); return out; }
  function find(root, id) { return nodes(root).find(n => n.id === id); }
  function minimax(n) { if (n.t === "leaf") return n.v; const v = n.kids.map(minimax); return n.t === "max" ? Math.max(...v) : Math.min(...v); }
  function bestMove(root) { const v = root.kids.map(minimax); return root.kids[v.indexOf(Math.max(...v))].id; }
  function alphabeta(root) {
    const ex = new Set(), win = {}, pruned = {};
    const leaves = (n, o) => { if (n.t === "leaf") o.push(n.id); n.kids.forEach(k => leaves(k, o)); return o; };
    function ab(n, a, b) {
      win[n.id] = [a, b];
      if (n.t === "leaf") { ex.add(n.id); return n.v; }
      let v = n.t === "max" ? -Infinity : Infinity;
      for (let i = 0; i < n.kids.length; i++) {
        const c = ab(n.kids[i], a, b);
        if (n.t === "max") { v = Math.max(v, c); a = Math.max(a, v); } else { v = Math.min(v, c); b = Math.min(b, v); }
        if (a >= b) { n.kids.slice(i + 1).forEach(k => leaves(k, []).forEach(id => pruned[id] = { node: n.id, bound: v, alpha: n.t === "min" ? a : b })); break; }
      }
      return v;
    }
    return { value: ab(root, -Infinity, Infinity), ex, win, pruned };
  }
  const QAB = alphabeta(QUICK), PAB = alphabeta(PEEK), OAB = alphabeta(ORDER), GAB = alphabeta(GAMBIT), RAB = alphabeta(RELAY);

  // ---------- tree SVG ----------
  function svgTree(root, o = {}) {
    const W = 1000, leaves = [], tri = o.tri || 46, lw = o.lw || 62;
    let dm = 0;
    (function w(n, d) { n._d = d; dm = Math.max(dm, d); if (!n.kids.length) leaves.push(n); n.kids.forEach(k => w(k, d + 1)); })(root, 0);
    const H = o.H || (120 + dm * 120), padL = 50, padR = 70, top = 50;
    leaves.forEach((l, i) => l._x = padL + (i + 0.5) * (W - padL - padR) / leaves.length);
    (function p(n) { n.kids.forEach(p); if (n.kids.length) n._x = n.kids.reduce((a, k) => a + k._x, 0) / n.kids.length; n._y = top + n._d * (H - top - 45) / dm; })(root);
    let e = "", g = "";
    nodes(root).forEach(n => n.kids.forEach(k => {
      const st = o.edge ? o.edge(n, k) : "";
      const col = st === "x" ? "#FF4D5E" : "#3A4560";
      e += `<line x1="${n._x}" y1="${n._y + tri / 2}" x2="${k._x}" y2="${k._y - (k.t === "leaf" ? 24 : tri / 2)}" stroke="${col}" stroke-width="${st === "x" ? 4 : 3}" ${st === "x" ? 'stroke-dasharray="10 8"' : ""}/>`;
    }));
    nodes(root).forEach(n => {
      const s = o.look ? o.look(n) || {} : {};
      const tap = s.tap ? ` class="tap" data-act="${s.tap}" data-id="${n.id}"` : "";
      if (n.t === "leaf") {
        const w = lw, h = 50, x = n._x - w / 2, y = n._y - h / 2;
        const stroke = s.x ? "#FF4D5E" : s.hl ? "#FFB020" : s.sealed ? "#8A94A8" : "#3A4560";
        g += `<g${tap}><rect x="${n._x - 40}" y="${n._y - 40}" width="80" height="80" fill="transparent"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${s.sealed ? "#10162A" : "#1C2436"}" stroke="${stroke}" stroke-width="${s.hl || s.x ? 3.5 : 2}" ${s.sealed || s.x ? 'stroke-dasharray="7 6"' : ""} opacity="${s.dim ? .35 : 1}"/>
        <text x="${n._x}" y="${n._y + 9}" text-anchor="middle" font-size="${s.sealed ? 20 : 25}" fill="${s.x ? "#FF4D5E" : s.sealed ? "#8A94A8" : "#E8ECF4"}" opacity="${s.dim ? .4 : 1}">${esc(s.label != null ? s.label : fmt(n.v))}</text>
        ${s.x ? `<line x1="${x - 4}" y1="${y - 4}" x2="${x + w + 4}" y2="${y + h + 4}" stroke="#FF4D5E" stroke-width="4"/>` : ""}</g>`;
      } else {
        const col = n.t === "max" ? "#FFB020" : "#22D3EE", x = n._x, y = n._y, h = tri / 2;
        const pts = n.t === "max" ? `${x},${y - h} ${x - h},${y + h} ${x + h},${y + h}` : `${x},${y + h} ${x - h},${y - h} ${x + h},${y - h}`;
        const fill = s.x ? "#2A3248" : col;
        let tag = "";
        if (s.box) tag = `<rect x="${x + h + 10}" y="${y - 23}" width="78" height="46" rx="9" fill="#0B0F1A" stroke="${s.boxOn ? col : "#3A4560"}" stroke-width="2.5" ${s.boxOn ? "" : 'stroke-dasharray="6 5"'}/>`;
        if (s.tag != null && s.tag !== "") tag += `<text x="${x + h + (s.box ? 49 : 12)}" y="${y + 9}" text-anchor="${s.box ? "middle" : "start"}" font-size="24" fill="${s.x ? "#FF4D5E" : col}">${esc(s.tag)}</text>`;
        g += `<g${tap}><rect x="${x - 50}" y="${y - 40}" width="${s.box ? 150 : 100}" height="80" fill="transparent"/>
        <polygon points="${pts}" fill="${fill}" stroke="${s.x ? "#FF4D5E" : s.hl ? "#E8ECF4" : fill}" stroke-width="${s.hl || s.x ? 3.5 : 1}" ${s.x ? 'stroke-dasharray="7 6"' : ""}/>
        <text x="${x - h - 10}" y="${y + 7}" text-anchor="end" font-size="19" fill="#8A94A8">${n.id}</text>${tag}
        ${s.x ? `<line x1="${x - h - 4}" y1="${y - h - 4}" x2="${x + h + 4}" y2="${y + h + 4}" stroke="#FF4D5E" stroke-width="4"/>` : ""}</g>`;
      }
    });
    return `<div class="tree"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Game tree">${e}${g}</svg></div>`;
  }

  // ---------- rounds ----------
  const SC = [
    { q: "Chess", a: "F", why: "Deterministic, fully observable, two players taking turns, zero-sum." },
    { q: "Poker", a: "B", br: "obs", why: "Not fully observable: the other players' cards are hidden." },
    { q: "Two rival companies take turns setting public prices; one's gain is exactly the other's loss", a: "F", why: "Zero-sum, turn-based, fully observable. Economics is a listed application." },
    { q: "Rock-paper-scissors", a: "B", br: "turns", why: "Players move at the same time, not in turns." },
    { q: "A GPS app finding the fastest route", a: "B", br: "opp", why: "Only one agent and no opponent: ordinary goal-based search." },
  ];
  const WQ = [
    { q: "In adversarial search, the solution is…", o: ["A fixed sequence of moves", "A strategy: a move for every possible opponent reply", "The shortest path to the goal", "A heuristic function"], a: 1, why: "The opponent's replies are unknown, so we need a move ready for every reply." },
    { q: "\"Zero-sum\" means…", o: ["Both players can win", "The game always ends in a draw", "One player maximizes a value and the other minimizes it", "Players cooperate"], a: 2, why: "One player's gain is exactly the other's loss." },
    { q: "In minimax, a MIN node ▼ takes…", o: ["The largest child value", "The smallest child value", "The average of its children", "Its first child's value"], a: 1, why: "MIN wants the lowest outcome for MAX." },
    { q: "Minimax time complexity is…", o: ["O(bm)", "O(m)", "O(b^m)", "O(b^(m/2))"], a: 2, why: "It explores the whole tree: b children per node, m levels deep." },
    { q: "Minimax space when actions are generated one at a time is…", o: ["O(b^m)", "O(bm)", "O(m)", "O(b)"], a: 2, why: "O(bm) if all actions are generated at once, O(m) if one at a time." },
    { q: "α (alpha) is…", o: ["The best (highest) value found so far for MAX", "The best (lowest) value found so far for MIN", "The root's final value", "The number of leaves pruned"], a: 0, why: "α is what MAX can already guarantee; β is what MIN can guarantee." },
    { q: "Alpha-beta stops exploring a node when…", o: ["α < β", "α ≥ β", "A leaf value is very large", "β = 0"], a: 1, why: "When α ≥ β, the rest of that node can't change the decision." },
    { q: "Compared with minimax, alpha-beta returns…", o: ["A faster but approximate move", "A better move", "The same move", "A random move"], a: 2, why: "It skips only branches that can't influence the decision." },
  ];
  const ASM = [["det", "Deterministic"], ["obs", "Fully observable"], ["turns", "Players take turns"], ["zero", "Zero-sum"], ["opp", "There is an opponent"]];
  const ROUNDS = [
    { id: "fill", n: "01", t: "Fill the tree", topic: "Minimax", secs: 180, max: 8, task: "Fill every box from the bottom up: ▲ MAX takes the largest child, ▼ MIN takes the smallest. Then pick MAX's move." },
    { id: "prune", n: "02", t: "Prune it", topic: "Alpha-beta", secs: 120, max: 2, task: "Same tree. Going left to right, cross out every leaf or node that alpha-beta never needs to look at." },
  ];
  const RI = Object.fromEntries(ROUNDS.map((r, i) => [r.id, i]));

  // score(roundId, answer, ctx) -> {pts, perfect, detail}
  function score(id, a, ctx = {}) {
    a = a || {};
    if (id === "fill") {
      const v = a.v || {}, ids = ["D", "E", "F", "G", "B", "C", "A"];
      const c = ids.map(k => v[k] === minimax(find(QUICK, k))); const mv = a.move === bestMove(QUICK);
      const pts = c.filter(Boolean).length + (mv ? 1 : 0); return { pts, perfect: pts === 8, detail: { c, mv } };
    }
    if (id === "prune") {
      const P = new Set([...Object.keys(QAB.pruned), "G"]), x = new Set(a.x || []);
      const wrong = [...x].some(k => !P.has(k)), hasE = x.has("l3"), hasG = x.has("G") || (x.has("l6") && x.has("l7"));
      const pts = wrong ? 0 : (hasE && hasG ? 2 : (hasE || hasG ? 1 : 0));
      return { pts, perfect: pts === 2, detail: { wrong, hasE, hasG } };
    }
    if (id === "warm") { const rows = WQ.map((x, i) => (a.ans || [])[i] === x.a); const pts = rows.filter(Boolean).length; return { pts, perfect: pts === 8, detail: rows }; }
    if (id === "scope") {
      let pts = 0; const rows = SC.map((it, i) => { const x = (a.ans || [])[i] || {}; const c1 = x.v === it.a, c2 = it.a === "B" ? x.asm === it.br : null; pts += (c1 ? 1 : 0) + (c1 && c2 ? 1 : 0); return [c1, c2]; });
      return { pts, perfect: pts === 8, detail: rows };
    }
    if (id === "relay") {
      const v = a.v || {}, val = id2 => minimax(find(RELAY, id2));
      const c = [["D", "E", "F", "G"].every(k => v[k] === val(k)), ["B", "C"].every(k => v[k] === val(k)), v.A === val("A"), a.move === bestMove(RELAY)];
      const pts = c.filter(Boolean).length; return { pts, perfect: pts === 4, detail: c };
    }
    if (id === "cross") {
      const P = new Set([...Object.keys(RAB.pruned), "G"]), x = new Set(a.x || []);
      const wrong = [...x].some(k => !P.has(k)), has9 = x.has("l3"), hasG = x.has("G") || (x.has("l6") && x.has("l7"));
      const pts = wrong ? 0 : (has9 && hasG ? 2 : (has9 || hasG ? 1 : 0));
      return { pts, perfect: pts === 2, detail: { wrong, has9, hasG } };
    }
    if (id === "peek") {
      let pts = 0; const st = (a.st || []).map((s, i) => {
        if (s === "open" || s == null) return s || "none";
        const t = PAB.pruned["l" + i]; if (!t) { pts -= 2; return "bad"; }
        const ok = s.node === t.node && dec(s.bound) === t.bound && dec(s.alpha) === t.alpha; if (ok) pts += 2; return ok ? "good" : "weak";
      });
      const rootOk = dec(a.root) === PAB.value, moveOk = a.move === bestMove(PEEK);
      pts += (rootOk ? 2 : 0) + (moveOk ? 1 : 0);
      return { pts, perfect: pts === 7, detail: { st, rootOk, moveOk } };
    }
    if (id === "order") {
      const d = Math.abs((a.n == null ? -99 : a.n) - OAB.ex.size); const pts = d === 0 ? 2 : d === 1 ? 1 : 0;
      return { pts, perfect: pts === 2, detail: { n: a.n } };
    }
    if (id === "gambit") {
      const P = new Set(Object.keys(GAB.pruned));
      const rootOk = dec(a.root) === GAB.value, moveOk = a.move === bestMove(GAMBIT);
      let leaf = 0; (a.x || []).forEach(k => leaf += P.has(k) ? 1 : -1); leaf = Math.max(0, leaf);
      const [wa, wb] = GAB.win.H, winOk = dec(a.a) === wa && dec(a.b) === wb;
      const base = (rootOk ? 2 : 0) + (moveOk ? 1 : 0) + leaf + (winOk ? 3 : 0);
      const cap = Math.max(0, Math.min(10, ctx.total || 0)), wager = Math.max(0, Math.min(cap, a.wager || 0));
      const w = rootOk && moveOk ? wager : -wager;
      return { pts: base + w, perfect: base === 10, detail: { rootOk, moveOk, leaf, winOk, base, wager: w } };
    }
    return { pts: 0, perfect: false, detail: null };
  }

  // ---------- solutions (shown on host reveal and team result) ----------
  function solution(id) {
    if (id === "fill") return svgTree(QUICK, { H: 470, look: n => n.t === "leaf" ? {} : { tag: fmt(minimax(n)), hl: n.id === "A" } }) +
      `<p>D = max(3, 7) = 7 · E = max(9, 1) = 9 · F = max(2, 4) = 4 · G = max(8, 6) = 8<br>B = min(7, 9) = 7 · C = min(4, 8) = 4<br><b>A = max(7, 4) = 7 → MAX plays B</b></p>`;
    if (id === "prune") { const P = new Set(["l3", "G", "l6", "l7"]);
      return svgTree(QUICK, { H: 470, look: n => n.id === "A" ? { tag: "7", hl: true } : n.t === "leaf" ? { x: P.has(n.id) } : { tag: n.id === "E" ? "≥ 9" : n.id === "C" ? "≤ 4" : P.has(n.id) ? "" : fmt(minimax(n)), x: P.has(n.id) }, edge: (p, k) => P.has(k.id) ? "x" : "" }) +
      `<ol class="list"><li>D = 7, so B ≤ 7.</li><li>E's first leaf is 9 ≥ 7: MIN at B will never pick E → <b>skip the 1</b>. B = 7, so MAX has α = 7.</li><li>F = 4, so C ≤ 4, and 4 ≤ 7: MAX will never pick C → <b>skip all of G (8 and 6)</b>.</li><li>Root = 7, move B: the same answer as round 1.</li></ol>`; }
    if (id === "warm") return `<table class="t"><tr><th>#</th><th>Question</th><th>Answer</th><th>Why</th></tr>${WQ.map((x, i) => `<tr><td class="mono">${i + 1}</td><td>${esc(x.q)}</td><td class="ok"><b>${esc(x.o[x.a])}</b></td><td>${esc(x.why)}</td></tr>`).join("")}</table>`;
    if (id === "scope") return `<table class="t"><tr><th>Scenario</th><th>Answer</th><th>Why</th></tr>${SC.map(it => `<tr><td>${esc(it.q)}</td><td class="${it.a === "F" ? "ok" : "no"}"><b>${it.a === "F" ? "FITS" : "BREAKS"}</b></td><td>${esc(it.why)}</td></tr>`).join("")}</table>`;
    if (id === "relay") return svgTree(RELAY, { H: 470, look: n => n.t === "leaf" ? {} : { tag: fmt(minimax(n)), hl: n.id === "A" } }) +
      `<p>D = max(3, 5) = 5 · E = max(6, 9) = 9 · F = max(1, 2) = 2 · G = max(0, −1) = 0 · B = min(5, 9) = 5 · C = min(2, 0) = 0 · <b>A = max(5, 0) = 5 → move B</b>.<br><span class="mut">9 is on the board, but MIN at B would never let MAX reach it.</span></p>`;
    if (id === "cross") { const P = new Set(["l3", "G", "l6", "l7"]);
      return svgTree(RELAY, { H: 470, look: n => n.id === "A" ? { tag: "5", hl: true } : n.t === "leaf" ? { x: P.has(n.id) } : { tag: n.id === "E" ? "≥ 6" : n.id === "C" ? "≤ 2" : P.has(n.id) ? "" : fmt(minimax(n)), x: P.has(n.id) }, edge: (p, k) => P.has(k.id) ? "x" : "" }) +
      `<ol class="list"><li>D = 5, so B ≤ 5 (β = 5).</li><li>E sees 6: E ≥ 6 ≥ β, so MIN never picks E → <b>leaf 9 is never examined</b>. B = 5, so the root's α = 5.</li><li>F = 2, so C ≤ 2 ≤ α = 5 → <b>the whole G subtree (0, −1) is pruned</b>.</li><li>Root = 5, move B: the same answer as minimax, with 3 of 8 leaves skipped.</li></ol>`; }
    if (id === "peek") return svgTree(PEEK, { H: 330, look: n => n.t === "leaf" ? { x: !!PAB.pruned[n.id] } : { tag: n.id === "A" ? "7" : n.id === "D" ? "≤ 5" : fmt(minimax(n)), hl: n.id === "A" }, edge: (p, k) => PAB.pruned[k.id] ? "x" : "" }) +
      `<ol class="list"><li>B = min(3, 6, 4) = 3, so α = 3. No pruning inside B: MAX has no value to compare against yet.</li><li>C: 8 and 7 are above 3, so keep going. C = 7, so α = 7.</li><li>D: L7 = 5, so D ≤ 5 ≤ α = 7 → <b>prune L8 and L9</b>.</li><li><b>Root = 7, move C.</b> L9 was 12, and it still doesn't matter.</li></ol>`;
    if (id === "order") return svgTree(ORDER, { H: 330, look: x => x.t === "leaf" ? { x: !OAB.ex.has(x.id) } : { tag: { A: "7", B: "7", C: "≤ 3", D: "≤ 1" }[x.id], hl: x.id === "A" }, edge: (p, k) => k.t === "leaf" && !OAB.ex.has(k.id) ? "x" : "" }) +
      `<p>The answer is <b>5</b>. B = 7, so α = 7. C's first leaf is 3 ≤ 7 → prune 6 and 4. D's first leaf is 1 ≤ 7 → prune 5 and 12.</p>` +
      [["Worst order", 9, "#FF4D5E"], ["Original order", 7, "#FFB020"], ["Best move first", 5, "#34D399"]].map(([l, v, c]) => `<div class="k">${l} · ${v} leaves</div><div style="height:14px;border-radius:7px;background:${c};width:${v / 9 * 100}%;margin-bottom:8px"></div>`).join("") +
      `<p class="mut">Best ordering O(b<sup>m/2</sup>) · random order about O(b<sup>3m/4</sup>) · minimax O(b<sup>m</sup>)</p>`;
    if (id === "gambit") { const P = GAB.pruned, tags = { A: "10", B: "7", C: "10", D: "≤ 6", E: "7", F: "≥ 9", G: "10", H: "≥ 11", I: "6", J: "" };
      return svgTree(GAMBIT, { H: 470, tri: 40, lw: 54, look: n => n.t === "leaf" ? { x: !!P[n.id] } : { tag: tags[n.id], x: n.id === "J", hl: n.id === "A" }, edge: (p, k) => P[k.id] || k.id === "J" ? "x" : "" }) +
      `<table class="t"><tr><th>Node entered with (α, β)</th><th>What happens</th><th>Pruned</th></tr><tr><td>E (−∞, +∞)</td><td>2, 7 → E = 7; B's β = 7</td><td>–</td></tr><tr><td>F (−∞, 7)</td><td>9 ≥ 7 → stop; B = 7; root α = 7</td><td>L4 (the 1)</td></tr><tr><td>G (7, +∞)</td><td>8, 10 → G = 10; C's β = 10</td><td>–</td></tr><tr><td><b>H (7, 10)</b></td><td>11 ≥ 10 → stop; C = 10; root α = 10</td><td>L8 (the 5)</td></tr><tr><td>I (10, +∞)</td><td>6, 3 → I = 6; D ≤ 6 ≤ 10 → stop</td><td>all of J (15, 4)</td></tr></table>
      <p><b>Root = 10, move C.</b> The pruned 15 is the largest value in the tree, and the answer is still 10.</p>`; }
    return "";
  }

  window.ADV = { esc, fmt, enc, dec, T, Lf, RELAY, QUICK, PEEK, ORDER, GAMBIT, EXAMPLE, nodes, find, minimax, bestMove, alphabeta, PAB, OAB, GAB, RAB, svgTree, SC, ASM, WQ, ROUNDS, RI, score, solution };
})();
