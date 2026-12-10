/* Analysis tools for the workstation. Everything is built from window.EVIDENCE at load time,
   so regenerating evidence.js is all that is needed when the evidence changes. */
(function () {
  "use strict";
  var WS = window.WS, el = WS.el, ROOT = WS.ROOT;
  var SVGNS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs) {
    var e = document.createElementNS(SVGNS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function allFiles() {
    var out = [];
    (function w(n) { if (n.kind === "folder") n.children.forEach(w); else out.push(n); })(ROOT);
    return out;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dmy(t) { var d = new Date(t); return pad(d.getUTCDate()) + "/" + pad(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear(); }
  function stamp(d, m, y, hh, mm) { return Date.UTC(+y, +m - 1, +d, +(hh || 0), +(mm || 0)); }
  function tbl(headers) {
    var t = el("table", "fl"), h = el("thead"), r = el("tr");
    headers.forEach(function (x) { r.appendChild(el("th", null, x)); });
    h.appendChild(r); t.appendChild(h);
    var b = el("tbody"); t.appendChild(b);
    return { table: t, body: b };
  }
  function toolbar() { return el("div", "toolbar"); }
  function label(text) { var s = el("span", null, text); s.style.cssText = "color:var(--slate);font-size:12px"; return s; }
  function select(options, onchange) {
    var s = document.createElement("select"); s.className = "sel";
    options.forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; s.appendChild(op); });
    s.onchange = onchange; return s;
  }
  function tool(key, title, w, h, build) {
    return WS.singleton("tool:" + key, function () {
      var win = WS.openWindow({ key: "tool:" + key, title: title, w: w, h: h, dx: 40 });
      build(win);
      return win;
    });
  }

  /* ---------- event extraction (messages, calls, notes, server log, document metadata) ---------- */
  var cache = null;
  function events() {
    if (cache) return cache;
    var ev = [];
    allFiles().forEach(function (f) {
      if (f.kind === "text") parseText(f, ev);
      else if (f.kind === "sheet") parseSheet(f, ev);
      else if (f.kind === "doc") parseDoc(f, ev);
    });
    ev.sort(function (a, b) { return a.t - b.t || (a.order || 0) - (b.order || 0); });
    cache = ev;
    return ev;
  }
  function header(text, key) {
    var m = new RegExp("^" + key + ":\\s*(.+)$", "m").exec(text);
    return m ? m[1].trim() : "";
  }
  function parseText(f, ev) {
    var text = f.content, device = header(text, "Device"), owner = device.split(/\s+[—-]\s+/)[0] || device;
    var contact = header(text, "Contact"), m, lines = text.split(/\r?\n/);
    lines.forEach(function (ln, i) {
      if ((m = /^\[(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)\]\s+([^:]+):\s*(.*)$/.exec(ln))) {
        ev.push({ t: stamp(m[1], m[2], m[3], m[4], m[5]), time: m[4] + ":" + m[5], source: "Message",
          owner: owner, who: m[6], with: contact, text: m[7], path: f.path, line: i + 1 });
      } else if ((m = /^(\d\d)\/(\d\d)\/(\d{4})\s+(\d\d):(\d\d)\s+(.+?)\s{2,}(Incoming|Outgoing|Missed)\s+(.+?)\s*$/.exec(ln))) {
        ev.push({ t: stamp(m[1], m[2], m[3], m[4], m[5]), time: m[4] + ":" + m[5], source: "Call", owner: owner,
          who: m[7] === "Outgoing" ? owner : m[6], with: m[6], text: m[7] + " call with " + m[6] + (m[8] !== "—" ? " (" + m[8] + ")" : " (not answered)"),
          path: f.path, line: i + 1, dir: m[7], dur: m[8] });
      }
    });
    // notes: "Note: title" followed by "Created: dd/mm/yyyy [— Last edited: dd/mm/yyyy]"
    var title = "";
    lines.forEach(function (ln, i) {
      var t = /^Note:\s*(.+)$/.exec(ln);
      if (t) { title = t[1]; return; }
      var c = /^Created:\s*(\d\d)\/(\d\d)\/(\d{4})(?:\s*[—-]\s*Last edited:\s*(\d\d)\/(\d\d)\/(\d{4}))?/.exec(ln);
      if (c) {
        ev.push({ t: stamp(c[1], c[2], c[3]), time: "", source: "Note", owner: owner, who: owner, text: "Note created: " + title, path: f.path, line: i + 1, order: -1 });
        if (c[4]) ev.push({ t: stamp(c[4], c[5], c[6]), time: "", source: "Note", owner: owner, who: owner, text: "Note last edited: " + title, path: f.path, line: i + 1, order: -1 });
      }
    });
  }
  function parseSheet(f, ev) {
    var rows = f.sheets[0].rows, h = rows[0].map(function (x) { return x.toLowerCase(); });
    var di = h.indexOf("date"), ti = h.indexOf("time"), ai = h.indexOf("account"), ac = h.indexOf("action"), si = h.indexOf("status"), du = h.indexOf("duration");
    if (di < 0 || ti < 0 || ai < 0) return;
    rows.slice(1).forEach(function (r, i) {
      var d = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(r[di]), t = /^(\d\d):(\d\d)/.exec(r[ti]);
      if (!d || !t) return;
      ev.push({ t: stamp(d[1], d[2], d[3], t[1], t[2]), time: t[1] + ":" + t[2], source: "Server log", owner: "Server", who: r[ai], with: "",
        text: (ac >= 0 ? r[ac] : "") + (si >= 0 ? " – " + r[si] : "") + (du >= 0 && r[du] && r[du] !== "—" ? " (session " + r[du] + ")" : ""),
        path: f.path, line: i + 2, status: si >= 0 ? r[si] : "" });
    });
  }
  function parseDoc(f, ev) {
    var p = f.properties || {};
    [["Created", "Document created"], ["Modified", "Document last saved"]].forEach(function (k) {
      var m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)$/.exec(p[k[0]] || "");
      if (m) ev.push({ t: stamp(m[1], m[2], m[3], m[4], m[5]), time: m[4] + ":" + m[5], source: "Document", owner: "Recovered file",
        who: k[0] === "Modified" ? (p["Last modified by"] || "") : (p["Author"] || ""), text: k[1] + ": " + f.name, path: f.path });
    });
  }

  /* ---------- Timeline Explorer ---------- */
  function timeline() {
    tool("timeline", "Timeline Explorer", 900, 520, function (win) {
      var ev = events(), tb = toolbar(), chart = el("div", "chart"), wrap = el("div", "flist");
      var st = el("div", "status", ""), sources = ["Message", "Call", "Note", "Server log", "Document"];
      var on = {}; sources.forEach(function (s) { on[s] = true; });
      var q = el("input"); q.type = "search"; q.placeholder = "Search events…";
      var owners = {}; ev.forEach(function (e) { owners[e.owner] = 1; });
      var ownSel = select([["", "All sources / devices"]].concat(Object.keys(owners).sort().map(function (o) { return [o, o]; })), draw);
      var day = null;
      tb.appendChild(q); tb.appendChild(ownSel);
      sources.forEach(function (s) {
        var l = el("label"); l.style.cssText = "font-size:13px;display:flex;gap:4px;align-items:center;cursor:pointer";
        var c = document.createElement("input"); c.type = "checkbox"; c.checked = true;
        c.onchange = function () { on[s] = c.checked; draw(); };
        l.appendChild(c); l.appendChild(document.createTextNode(s)); tb.appendChild(l);
      });
      var nb = el("button", "btn", "Add highlighted to notes"); tb.appendChild(nb);
      win.body.appendChild(tb); win.body.appendChild(chart); win.body.appendChild(wrap); win.body.appendChild(st);
      q.oninput = draw;
      var T = tbl(["Date", "Time", "Source", "Device", "Who", "Detail"]); wrap.appendChild(T.table);

      function visible() {
        var term = q.value.trim().toLowerCase();
        return ev.filter(function (e) {
          if (!on[e.source]) return false;
          if (ownSel.value && e.owner !== ownSel.value) return false;
          if (day && dmy(e.t) !== day) return false;
          if (term && (e.text + " " + e.who + " " + e.owner + " " + (e.with || "")).toLowerCase().indexOf(term) < 0) return false;
          return true;
        });
      }
      function drawChart() {
        chart.innerHTML = "";
        var base = ev.filter(function (e) { return on[e.source] && (!ownSel.value || e.owner === ownSel.value); });
        if (!base.length) return;
        var counts = {}, keys = [];
        var d0 = Math.floor(ev[0].t / 864e5), d1 = Math.floor(ev[ev.length - 1].t / 864e5);
        for (var d = d0; d <= d1; d++) { counts[d * 864e5] = 0; keys.push(d * 864e5); }
        base.forEach(function (e) { counts[Math.floor(e.t / 864e5) * 864e5]++; });
        var max = Math.max.apply(null, keys.map(function (k) { return counts[k]; })) || 1;
        var W = 860, H = 70, bw = W / keys.length;
        var s = svg("svg", { viewBox: "0 0 " + W + " " + (H + 16), width: "100%", height: H + 16, preserveAspectRatio: "none" });
        keys.forEach(function (k, i) {
          var h = Math.max(counts[k] ? 2 : 0, (counts[k] / max) * H);
          var r = svg("rect", { x: i * bw + 1, y: H - h, width: Math.max(1, bw - 2), height: h, fill: dmy(k) === day ? "#f2a93b" : "#21e6c1", opacity: counts[k] ? 0.85 : 0.1 });
          var t = svg("title", {}); t.textContent = dmy(k) + ": " + counts[k] + " event" + (counts[k] === 1 ? "" : "s");
          r.appendChild(t);
          var hit = svg("rect", { x: i * bw, y: 0, width: bw, height: H, fill: "transparent", style: "cursor:pointer" });
          hit.onclick = function () { day = day === dmy(k) ? null : dmy(k); draw(); };
          s.appendChild(r); s.appendChild(hit);
          if (keys.length <= 24 || i % Math.ceil(keys.length / 12) === 0) {
            var lb = svg("text", { x: i * bw + bw / 2, y: H + 12, "text-anchor": "middle", fill: "#8a93b2", "font-size": 9 });
            lb.textContent = dmy(k).slice(0, 5); s.appendChild(lb);
          }
        });
        chart.appendChild(s);
      }
      function draw() {
        drawChart();
        var rows = visible(); T.body.innerHTML = "";
        rows.forEach(function (e) {
          var tr = el("tr", "f");
          [dmy(e.t), e.time || "—", e.source, e.owner, e.who, e.text].forEach(function (c, i) { var td = el("td", i === 5 ? "wrapcell" : null, c); tr.appendChild(td); });
          tr.dataset.line = dmy(e.t) + " " + (e.time || "--:--") + " | " + e.source + " | " + e.owner + " | " + e.who + " | " + e.text + "  [" + e.path.split("/").slice(-2).join("/") + "]";
          tr.onclick = function () { tr.classList.toggle("sel"); };
          tr.ondblclick = function () { WS.openFile(WS.find(e.path)); };
          T.body.appendChild(tr);
        });
        st.textContent = rows.length + " of " + ev.length + " events" + (day ? " on " + day + " (click the same bar to clear)" : "") +
          "  |  click rows to highlight, double-click to open the source file";
      }
      nb.onclick = function () {
        var sel = Array.prototype.map.call(T.body.querySelectorAll("tr.sel"), function (r) { return r.dataset.line; });
        if (!sel.length) { alert("Click one or more events to highlight them first."); return; }
        WS.addToNotes(sel.join("\n"), "Timeline Explorer");
      };
      draw();
    });
  }

  /* ---------- Keyword Search ---------- */
  function searchable(f) {
    if (f.kind === "text") return f.content.split(/\r?\n/).map(function (t, i) { return [i + 1, t, "line"]; });
    if (f.kind === "doc") return f.paragraphs.map(function (p, i) { return [i + 1, p.text, "paragraph"]; });
    if (f.kind === "sheet") return f.sheets[0].rows.map(function (r, i) { return [i + 1, r.join("  |  "), "row"]; });
    return [];
  }
  function keywords() {
    tool("search", "Keyword Search", 820, 500, function (win) {
      var tb = toolbar(), q = el("input"), whole = document.createElement("input"), res = el("div", "flist"), st = el("div", "status", "");
      q.type = "search"; q.placeholder = "Keywords, separated by commas…"; q.style.minWidth = "280px";
      whole.type = "checkbox";
      var wl = el("label"); wl.style.cssText = "font-size:13px;display:flex;gap:4px;align-items:center"; wl.appendChild(whole); wl.appendChild(document.createTextNode("Whole word"));
      var go = el("button", "btn pri", "Search");
      tb.appendChild(q); tb.appendChild(wl); tb.appendChild(go);
      win.body.appendChild(tb); win.body.appendChild(res); win.body.appendChild(st);
      st.textContent = "Searches text files, the recovered document and the server log. Not case sensitive.";
      function run() {
        var terms = q.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
        res.innerHTML = "";
        if (!terms.length) return;
        var res_ = terms.map(function (t) { var e = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); return new RegExp(whole.checked ? "\\b" + e + "\\b" : e, "i"); });
        var T = tbl(["File", "Where", "Matching text"]), hits = 0, files = {};
        res.appendChild(T.table);
        allFiles().forEach(function (f) {
          searchable(f).forEach(function (r) {
            if (!res_.some(function (re) { return re.test(r[1]); })) return;
            hits++; files[f.path] = 1;
            var tr = el("tr", "f");
            tr.appendChild(el("td", "mono", f.path.split("/").slice(-2).join("/")));
            tr.appendChild(el("td", null, r[2] + " " + r[0]));
            var td = el("td", "wrapcell"), text = r[1].length > 240 ? r[1].slice(0, 240) + "…" : r[1];
            var re = new RegExp(res_.map(function (x) { return "(" + x.source + ")"; }).join("|"), "gi"), last = 0, m;
            while ((m = re.exec(text))) {
              td.appendChild(document.createTextNode(text.slice(last, m.index)));
              td.appendChild(el("mark", null, m[0])); last = m.index + m[0].length;
              if (!m[0].length) re.lastIndex++;
            }
            td.appendChild(document.createTextNode(text.slice(last)));
            tr.appendChild(td);
            tr.ondblclick = function () { WS.openFile(f); };
            tr.onclick = function () { tr.classList.toggle("sel"); };
            tr.dataset.line = f.path + " (" + r[2] + " " + r[0] + "): " + r[1];
            T.body.appendChild(tr);
          });
        });
        st.textContent = hits + " hit" + (hits === 1 ? "" : "s") + " in " + Object.keys(files).length + " file(s)  |  double-click a result to open the file";
        if (!hits) { res.innerHTML = ""; res.appendChild(el("div", "empty", "No matches.")); }
      }
      go.onclick = run;
      q.addEventListener("keydown", function (e) { if (e.key === "Enter") run(); });
      q.focus();
    });
  }

  /* ---------- Log Analyser ---------- */
  function logs() {
    var sheet = allFiles().filter(function (f) { return f.kind === "sheet"; })[0];
    if (!sheet) { alert("No spreadsheet found in the evidence."); return; }
    tool("log", "Log Analyser — " + sheet.name, 900, 540, function (win) {
      var ev = events().filter(function (e) { return e.source === "Server log"; });
      var tb = toolbar(), acct = null, afterOnly = false, failOnly = false;
      var body = el("div"); body.style.cssText = "flex:1;overflow:auto;display:flex;flex-direction:column";
      var st = el("div", "status", "");
      var lb = el("label"); lb.style.cssText = "font-size:13px;display:flex;gap:4px;align-items:center";
      var ac = document.createElement("input"); ac.type = "checkbox"; ac.onchange = function () { afterOnly = ac.checked; draw(); };
      lb.appendChild(ac); lb.appendChild(document.createTextNode("Out of hours only (23:00–05:59)"));
      var lf = el("label"); lf.style.cssText = lb.style.cssText;
      var fc = document.createElement("input"); fc.type = "checkbox"; fc.onchange = function () { failOnly = fc.checked; draw(); };
      lf.appendChild(fc); lf.appendChild(document.createTextNode("Failed only"));
      var clr = el("button", "btn", "Clear account filter"); clr.onclick = function () { acct = null; draw(); };
      var nb = el("button", "btn", "Add highlighted to notes");
      tb.appendChild(lb); tb.appendChild(lf); tb.appendChild(clr); tb.appendChild(nb);
      win.body.appendChild(tb); win.body.appendChild(body); win.body.appendChild(st);
      function isOOH(e) { var h = +e.time.slice(0, 2); return h >= 23 || h < 6; }
      function draw() {
        body.innerHTML = "";
        // account summary
        var accts = {};
        ev.forEach(function (e) {
          var a = accts[e.who] || (accts[e.who] = { n: 0, fail: 0, ooh: 0, first: e.t, last: e.t });
          a.n++; if (/fail/i.test(e.status)) a.fail++; if (isOOH(e)) a.ooh++;
          a.first = Math.min(a.first, e.t); a.last = Math.max(a.last, e.t);
        });
        var top = el("div"); top.style.cssText = "display:flex;gap:16px;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid var(--line)";
        var S = tbl(["Account", "Events", "Failed", "Out of hours", "First seen", "Last seen"]);
        S.table.style.width = "auto";
        Object.keys(accts).sort().forEach(function (k) {
          var a = accts[k], tr = el("tr", "f" + (k === acct ? " sel" : ""));
          [k, a.n, a.fail, a.ooh, dmy(a.first), dmy(a.last)].forEach(function (c) { tr.appendChild(el("td", null, String(c))); });
          tr.onclick = function () { acct = acct === k ? null : k; draw(); };
          S.body.appendChild(tr);
        });
        top.appendChild(S.table);
        // hour-of-day histogram
        var hrs = []; for (var i = 0; i < 24; i++) hrs.push(0);
        ev.filter(function (e) { return !acct || e.who === acct; }).forEach(function (e) { hrs[+e.time.slice(0, 2)]++; });
        var mx = Math.max.apply(null, hrs) || 1, W = 360, H = 90;
        var box = el("div"); box.appendChild(label("Events by hour of day" + (acct ? " (" + acct + ")" : "")));
        var s = svg("svg", { viewBox: "0 0 " + W + " " + (H + 18), width: W, height: H + 18 });
        hrs.forEach(function (c, h) {
          var bh = c ? Math.max(3, c / mx * H) : 0, ooh = h >= 23 || h < 6;
          var r = svg("rect", { x: h * (W / 24) + 1, y: H - bh, width: W / 24 - 2, height: bh, fill: ooh ? "#f2a93b" : "#21e6c1", opacity: 0.85 });
          var t = svg("title", {}); t.textContent = pad(h) + ":00 – " + c + " event" + (c === 1 ? "" : "s"); r.appendChild(t); s.appendChild(r);
          if (h % 3 === 0) { var tx = svg("text", { x: h * (W / 24) + W / 48, y: H + 13, "text-anchor": "middle", fill: "#8a93b2", "font-size": 9 }); tx.textContent = pad(h); s.appendChild(tx); }
        });
        box.appendChild(s); top.appendChild(box);
        body.appendChild(top);
        // rows
        var rows = ev.filter(function (e) { return (!acct || e.who === acct) && (!afterOnly || isOOH(e)) && (!failOnly || /fail/i.test(e.status)); });
        var T = tbl(["Row", "Date", "Time", "Account", "Detail"]);
        rows.forEach(function (e) {
          var tr = el("tr", "f"); [e.line, dmy(e.t), e.time, e.who, e.text].forEach(function (c) { tr.appendChild(el("td", null, String(c))); });
          tr.dataset.line = sheet.name + " row " + e.line + ": " + dmy(e.t) + " " + e.time + " | " + e.who + " | " + e.text;
          tr.onclick = function () { tr.classList.toggle("sel"); };
          T.body.appendChild(tr);
        });
        body.appendChild(T.table);
        st.textContent = rows.length + " of " + ev.length + " log entries shown  |  click an account to filter, click rows to highlight";
      }
      nb.onclick = function () {
        var sel = Array.prototype.map.call(body.querySelectorAll("table:last-child tr.sel"), function (r) { return r.dataset.line; });
        if (!sel.length) { alert("Click one or more log entries to highlight them first."); return; }
        WS.addToNotes(sel.join("\n"), "Log Analyser");
      };
      draw();
    });
  }

  /* ---------- Communications Analyser ---------- */
  function comms() {
    tool("comms", "Communications Analyser", 900, 540, function (win) {
      var ev = events().filter(function (e) { return e.source === "Message" || e.source === "Call"; });
      var pairs = {}, owners = {};
      ev.forEach(function (e) {
        owners[e.owner] = 1;
        var k = e.owner + "\u0001" + e.with, p = pairs[k] || (pairs[k] = { owner: e.owner, contact: e.with, msgs: 0, calls: 0, missed: 0, secs: 0, first: e.t, last: e.t });
        if (e.source === "Message") p.msgs++; else { p.calls++; if (e.dir === "Missed") p.missed++; var d = /(\d+)m\s*(\d+)s/.exec(e.dur || ""); if (d) p.secs += +d[1] * 60 + +d[2]; }
        p.first = Math.min(p.first, e.t); p.last = Math.max(p.last, e.t);
      });
      var list = Object.keys(pairs).map(function (k) { return pairs[k]; });
      var focus = null;
      var body = el("div"); body.style.cssText = "flex:1;overflow:auto";
      var st = el("div", "status", "Click a name in the diagram or a row in the table to focus on that person.");
      var tb = toolbar(), clr = el("button", "btn", "Show everyone"); clr.onclick = function () { focus = null; draw(); };
      tb.appendChild(clr); tb.appendChild(label("Lines are drawn from each phone owner to a contact. Thicker line = more contact."));
      win.body.appendChild(tb); win.body.appendChild(body); win.body.appendChild(st);
      function draw() {
        body.innerHTML = "";
        var shown = list.filter(function (p) { return !focus || p.owner === focus || p.contact === focus; });
        var names = {}; shown.forEach(function (p) { names[p.owner] = "owner"; if (!names[p.contact]) names[p.contact] = "contact"; });
        var nodes = Object.keys(names), W = 700, H = 420, cx = W / 2, cy = H / 2, R = 165, pos = {};
        nodes.forEach(function (n, i) { var a = i / nodes.length * 2 * Math.PI - Math.PI / 2; pos[n] = [cx + Math.cos(a) * R * 1.35, cy + Math.sin(a) * R]; });
        var mx = Math.max.apply(null, shown.map(function (p) { return p.msgs + p.calls; }).concat([1]));
        var s = svg("svg", { viewBox: "0 0 " + W + " " + H, width: "100%", height: 420 });
        shown.forEach(function (p) {
          var a = pos[p.owner], b = pos[p.contact]; if (!a || !b) return;
          var ln = svg("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: "#f2a93b", "stroke-width": 1 + (p.msgs + p.calls) / mx * 6, opacity: 0.6 });
          var t = svg("title", {}); t.textContent = p.owner + " ↔ " + p.contact + ": " + p.msgs + " messages, " + p.calls + " calls"; ln.appendChild(t); s.appendChild(ln);
        });
        nodes.forEach(function (n) {
          var g = svg("g", { style: "cursor:pointer" }), isO = names[n] === "owner";
          g.appendChild(svg("circle", { cx: pos[n][0], cy: pos[n][1], r: isO ? 9 : 6, fill: isO ? "#21e6c1" : "#8a93b2", stroke: n === focus ? "#fff" : "none", "stroke-width": 2 }));
          var tx = svg("text", { x: pos[n][0], y: pos[n][1] + (pos[n][1] < cy ? -14 : 22), "text-anchor": "middle", fill: "#f4f5f7", "font-size": 12 }); tx.textContent = n;
          g.appendChild(tx); g.onclick = function () { focus = focus === n ? null : n; draw(); }; s.appendChild(g);
        });
        body.appendChild(s);
        var T = tbl(["Phone owner", "Contact", "Messages", "Calls", "Missed", "Call time", "First", "Last"]);
        shown.sort(function (a, b) { return (b.msgs + b.calls) - (a.msgs + a.calls); }).forEach(function (p) {
          var tr = el("tr", "f"), m = Math.floor(p.secs / 60);
          [p.owner, p.contact, p.msgs, p.calls, p.missed, p.secs ? m + "m " + pad(p.secs % 60) + "s" : "—", dmy(p.first), dmy(p.last)].forEach(function (c) { tr.appendChild(el("td", null, String(c))); });
          tr.onclick = function () { focus = focus === p.contact ? null : p.contact; draw(); };
          T.body.appendChild(tr);
        });
        body.appendChild(T.table);
      }
      draw();
    });
  }

  /* ---------- Hex Viewer ---------- */
  function b64bytes(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  var SIGS = [
    [[0xFF, 0xD8, 0xFF], "JPEG image", [".jpg", ".jpeg"]],
    [[0x89, 0x50, 0x4E, 0x47], "PNG image", [".png"]],
    [[0x50, 0x4B, 0x03, 0x04], "ZIP container (Office Open XML: .docx / .xlsx)", [".docx", ".xlsx", ".zip"]],
    [[0x25, 0x50, 0x44, 0x46], "PDF document", [".pdf"]]
  ];
  function signature(bytes, ext) {
    for (var i = 0; i < SIGS.length; i++) {
      var s = SIGS[i][0];
      if (s.every(function (b, j) { return bytes[j] === b; })) return { text: SIGS[i][1], ok: SIGS[i][2].indexOf(ext) >= 0, hex: s.map(function (b) { return (b < 16 ? "0" : "") + b.toString(16).toUpperCase(); }).join(" ") };
    }
    var printable = 0; for (var k = 0; k < Math.min(bytes.length, 512); k++) if ((bytes[k] >= 32 && bytes[k] < 127) || bytes[k] === 10 || bytes[k] === 13 || bytes[k] === 9 || bytes[k] >= 0xC2) printable++;
    if (printable / Math.min(bytes.length, 512) > 0.95) return { text: "Plain text", ok: ext === ".txt", hex: "(no magic number)" };
    return { text: "Unknown", ok: false, hex: "" };
  }
  function fileSelect(files, current, onchange) {
    return select(files.map(function (f) { return [f.path, f.path.split("/").slice(1).join("/")]; }), onchange);
  }
  function hex(file) {
    var files = allFiles();
    var win = tool("hex", "Hex Viewer", 820, 520, function (win) {
      var tb = toolbar(), sel = fileSelect(files), q = el("input"), info = el("div", "hexinfo"), view = el("div", "hexview"), st = el("div", "status", "");
      sel.style.maxWidth = "260px";
      q.type = "search"; q.placeholder = "Find text or hex (e.g. 4D 61)…";
      var qb = el("button", "btn", "Find");
      tb.appendChild(sel); tb.appendChild(q); tb.appendChild(qb);
      win.body.appendChild(tb); win.body.appendChild(info); win.body.appendChild(view); win.body.appendChild(st);
      var bytes, spans;
      function load() {
        var f = WS.find(sel.value); bytes = b64bytes(f.bytes);
        var sg = signature(bytes, f.ext);
        info.innerHTML = "";
        info.appendChild(el("span", null, "Extension: "));
        info.appendChild(el("b", "mono", f.ext || "(none)"));
        info.appendChild(el("span", null, "   Header signature: "));
        info.appendChild(el("b", "mono", sg.hex));
        info.appendChild(el("span", null, "   Identified as: "));
        info.appendChild(el("b", null, sg.text));
        info.appendChild(el("span", sg.ok ? "okflag" : "badflag", sg.ok ? "  ✔ matches the extension" : "  ⚠ does not match the extension"));
        view.innerHTML = ""; spans = [];
        var frag = document.createDocumentFragment();
        for (var off = 0; off < bytes.length; off += 16) {
          var row = el("div", "hrow"), o = el("span", "hoff", ("00000000" + off.toString(16).toUpperCase()).slice(-8)), hx = el("span", "hhex"), as = el("span", "hasc");
          for (var i = 0; i < 16; i++) {
            var idx = off + i;
            if (idx < bytes.length) {
              var b = bytes[idx];
              var h = el("span", null, (b < 16 ? "0" : "") + b.toString(16).toUpperCase()); h.dataset.i = idx;
              var a = el("span", null, b >= 32 && b < 127 ? String.fromCharCode(b) : "."); a.dataset.i = idx;
              hx.appendChild(h); as.appendChild(a); spans[idx] = [h, a];
            } else hx.appendChild(el("span", null, "  "));
          }
          row.appendChild(o); row.appendChild(hx); row.appendChild(as); frag.appendChild(row);
        }
        view.appendChild(frag);
        st.textContent = "Showing " + bytes.length.toLocaleString("en-GB") + " of " + f.size.toLocaleString("en-GB") + " bytes" + (bytes.length < f.size ? " (first part of file only)" : "");
        view.scrollTop = 0;
      }
      function find() {
        spans.forEach(function (p) { p[0].classList.remove("hit"); p[1].classList.remove("hit"); });
        var t = q.value.trim(); if (!t) return;
        var pat, hexm = /^([0-9a-f]{2}[\s]*)+$/i.test(t) && t.replace(/\s/g, "").length % 2 === 0;
        pat = hexm ? t.replace(/\s/g, "").match(/../g).map(function (x) { return parseInt(x, 16); }) : t.split("").map(function (c) { return c.charCodeAt(0); });
        var n = 0, first = -1;
        for (var i = 0; i + pat.length <= bytes.length; i++) {
          var ok = true;
          for (var j = 0; j < pat.length; j++) { var bb = bytes[i + j]; if (hexm ? bb !== pat[j] : String.fromCharCode(bb).toLowerCase() !== String.fromCharCode(pat[j]).toLowerCase()) { ok = false; break; } }
          if (ok) { n++; if (first < 0) first = i; for (var j2 = 0; j2 < pat.length; j2++) { spans[i + j2][0].classList.add("hit"); spans[i + j2][1].classList.add("hit"); } i += pat.length - 1; }
        }
        st.textContent = n + " match" + (n === 1 ? "" : "es") + " for " + (hexm ? "hex " : "text ") + "“" + t + "” in the bytes shown";
        if (first >= 0) spans[first][0].scrollIntoView({ block: "center" });
      }
      sel.onchange = load; qb.onclick = find; q.addEventListener("keydown", function (e) { if (e.key === "Enter") find(); });
      win._hexLoad = function (f) { sel.value = f.path; load(); };
      load();
    });
    if (file && win._hexLoad) win._hexLoad(file);
  }

  /* ---------- Hash Calculator ---------- */
  function hash(file) {
    var files = allFiles();
    var win = tool("hash", "Hash Calculator", 760, 470, function (win) {
      var tb = toolbar(), sel = fileSelect(files), go = el("button", "btn pri", "Calculate hashes");
      var all = el("button", "btn", "Hash every file");
      sel.style.maxWidth = "300px";
      tb.appendChild(sel); tb.appendChild(go); tb.appendChild(all);
      var out = el("div", "hashout"), cmp = el("div", "hashcmp"), st = el("div", "status", "A hash is a fingerprint of a file's contents. If one byte changes, the hash changes completely.");
      var body = el("div"); body.style.cssText = "flex:1;overflow:auto;padding:14px 16px";
      body.appendChild(out); body.appendChild(cmp);
      win.body.appendChild(tb); win.body.appendChild(body); win.body.appendChild(st);
      var current = null;
      function compare() {
        cmp.innerHTML = "";
        if (!current) return;
        cmp.appendChild(el("div", "sect2", "Compare with a known hash"));
        var inp = el("input"); inp.type = "text"; inp.placeholder = "Paste a hash value here…"; inp.className = "mono"; inp.style.cssText = "width:100%;background:var(--navy);border:1px solid var(--line);color:var(--off);border-radius:5px;padding:7px 9px;font-size:13px";
        var res = el("div", null, ""); res.style.marginTop = "8px";
        inp.oninput = function () {
          var v = inp.value.trim().toLowerCase().replace(/\s/g, "");
          if (!v) { res.textContent = ""; return; }
          var algo = { 32: "MD5", 40: "SHA-1", 64: "SHA-256" }[v.length];
          if (!algo) { res.textContent = "That is not the length of an MD5 (32), SHA-1 (40) or SHA-256 (64) hash."; res.className = "badflag"; return; }
          var ok = current.hashes[algo] === v;
          res.textContent = ok ? "✔ MATCH – identical " + algo + " hash. The file is unchanged." : "✖ NO MATCH – the " + algo + " hash differs, so the contents are not the same.";
          res.className = ok ? "okflag" : "badflag";
        };
        cmp.appendChild(inp); cmp.appendChild(res);
      }
      function calc() {
        current = WS.find(sel.value); out.innerHTML = ""; cmp.innerHTML = "";
        out.appendChild(el("div", "pname mono", current.name));
        out.appendChild(el("div", "nometa", "Calculating…"));
        setTimeout(function () {
          out.innerHTML = "";
          out.appendChild(el("div", "pname mono", current.name));
          var dl = el("dl", "props"); dl.style.gridTemplateColumns = "90px 1fr";
          Object.keys(current.hashes).forEach(function (k) { dl.appendChild(el("dt", null, k)); dl.appendChild(el("dd", "mono hashval", current.hashes[k])); });
          out.appendChild(dl); compare();
        }, 450);
      }
      go.onclick = calc;
      all.onclick = function () {
        current = null; cmp.innerHTML = ""; out.innerHTML = "";
        var T = tbl(["File", "MD5"]);
        files.forEach(function (f) { var tr = el("tr", "f"); tr.appendChild(el("td", "mono", f.path.split("/").slice(1).join("/"))); tr.appendChild(el("td", "mono", f.hashes["MD5"])); T.body.appendChild(tr); });
        out.appendChild(T.table);
      };
      win._hashSet = function (f) { sel.value = f.path; calc(); };
    });
    if (file && win._hashSet) win._hashSet(file);
  }

  window.TOOLS = { timeline: timeline, search: keywords, logs: logs, comms: comms, hex: hex, hash: hash };
})();
