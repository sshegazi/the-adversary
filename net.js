// Transport: PeerJS (real games) or BroadcastChannel (?local=1, for testing in one browser).
// Host API:  NET.host(code, {onOpen, onData(cid, msg), onJoin(cid), onLeave(cid), onError}) -> {send(cid,msg), broadcast(msg)}
// Team API:  NET.join(code, {onOpen, onData(msg), onClose, onError}) -> {send(msg), close()}
(function () {
  const LOCAL = /[?&]local=1/.test(location.search);
  const PREFIX = "the-adversary-v1-";
  const PS = /[?&]ps=local/.test(location.search) ? { host: "127.0.0.1", port: 9000, path: "/myapp", secure: false } : {};
  const rid = () => Math.random().toString(36).slice(2, 10);

  function hostLocal(code, h) {
    const ch = new BroadcastChannel(PREFIX + code), seen = new Set();
    ch.onmessage = (e) => { const m = e.data; if (m.to !== "host") return; if (!seen.has(m.from)) { seen.add(m.from); h.onJoin && h.onJoin(m.from); } h.onData(m.from, m.data); };
    setTimeout(() => h.onOpen && h.onOpen(), 0);
    return { send: (cid, d) => ch.postMessage({ to: cid, from: "host", data: d }), broadcast: (d) => ch.postMessage({ to: "*", from: "host", data: d }) };
  }
  function joinLocal(code, h) {
    const ch = new BroadcastChannel(PREFIX + code), me = rid();
    ch.onmessage = (e) => { const m = e.data; if (m.to === me || m.to === "*") h.onData(m.data); };
    setTimeout(() => h.onOpen && h.onOpen(), 0);
    return { send: (d) => ch.postMessage({ to: "host", from: me, data: d }), close: () => ch.close() };
  }

  function hostPeer(code, h) {
    const conns = new Map(); let peer, tries = 0;
    function start() {
      peer = new Peer(PREFIX + code, Object.assign({ debug: 0 }, PS));
      peer.on("open", () => { tries = 0; h.onOpen && h.onOpen(); });
      peer.on("connection", (c) => {
        const cid = c.connectionId || rid();
        c.on("open", () => { conns.set(cid, c); h.onJoin && h.onJoin(cid); });
        c.on("data", (d) => h.onData(cid, d));
        c.on("close", () => { conns.delete(cid); h.onLeave && h.onLeave(cid); });
        c.on("error", () => {});
      });
      peer.on("disconnected", () => { try { peer.reconnect(); } catch (e) {} });
      peer.on("error", (err) => {
        // after a page refresh the old id can take a few seconds to free up
        if (err.type === "unavailable-id" && tries < 15) { tries++; try { peer.destroy(); } catch (e) {} setTimeout(start, 2000); return; }
        h.onError && h.onError(err);
      });
    }
    start();
    return {
      send: (cid, d) => { const c = conns.get(cid); if (c && c.open) c.send(d); },
      broadcast: (d) => conns.forEach(c => { if (c.open) c.send(d); }),
    };
  }
  function joinPeer(code, h) {
    let peer, conn, closed = false, timer;
    function connect() {
      if (closed) return;
      if (!peer || peer.destroyed) {
        peer = new Peer(Object.assign({ debug: 0 }, PS));
        peer.on("open", () => dial());
        peer.on("disconnected", () => { try { peer.reconnect(); } catch (e) {} });
        peer.on("error", (err) => { h.onError && h.onError(err); retry(); });
      } else dial();
    }
    function dial() {
      conn = peer.connect(PREFIX + code, { reliable: true });
      conn.on("open", () => h.onOpen && h.onOpen());
      conn.on("data", (d) => h.onData(d));
      conn.on("close", () => { h.onClose && h.onClose(); retry(); });
      conn.on("error", () => retry());
    }
    function retry() { if (closed) return; clearTimeout(timer); timer = setTimeout(connect, 2500); }
    connect();
    return { send: (d) => { if (conn && conn.open) conn.send(d); }, close: () => { closed = true; try { peer.destroy(); } catch (e) {} } };
  }

  window.NET = { LOCAL, host: LOCAL ? hostLocal : hostPeer, join: LOCAL ? joinLocal : joinPeer };
})();
