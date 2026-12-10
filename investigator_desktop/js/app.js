/* Investigator workstation. Plain JS, no dependencies, works from file:// */
(function () {
  "use strict";
  var ROOT = window.EVIDENCE;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }

  /* ---------- helpers ---------- */
  var TYPE_NAMES = { text: "Text document", image: "JPEG image", sheet: "Microsoft Excel worksheet", doc: "Microsoft Word document", folder: "File folder", other: "File" };
  function typeName(n) {
    if (n.kind === "image" && n.ext === ".png") return "PNG image";
    return TYPE_NAMES[n.kind] || "File";
  }
  function fmtSize(b) {
    if (b == null) return "";
    if (b < 1024) return b + " bytes";
    return (b / 1024).toFixed(b < 10240 ? 1 : 0) + " KB";
  }
  function find(path, n) {
    n = n || ROOT;
    if (n.path === path) return n;
    for (var i = 0; n.children && i < n.children.length; i++) {
      var r = find(path, n.children[i]);
      if (r) return r;
    }
    return null;
  }
  function parentOf(path) { var i = path.lastIndexOf("/"); return i < 0 ? null : path.slice(0, i); }

  /* ---------- window manager ---------- */
  var layer = $("#windows"), tasks = $("#tasks"), z = 10, wins = [], offset = 0;

  function openWindow(opts) {
    var w = el("div", "win");
    var tb = el("div", "tbar");
    var ttl = el("span", "ttl", opts.title);
    var bMin = el("button", "tbtn", "–"), bMax = el("button", "tbtn", "□"), bX = el("button", "tbtn x", "✕");
    bMin.title = "Minimise"; bMax.title = "Maximise"; bX.title = "Close";
    tb.appendChild(ttl);
    if (!opts.dialog) { tb.appendChild(bMin); tb.appendChild(bMax); }
    tb.appendChild(bX);
    var body = el("div", "wbody");
    w.appendChild(tb); w.appendChild(body);
    var dw = layer.clientWidth, dh = layer.clientHeight;
    var W = Math.min(opts.w || 640, dw - 20), H = Math.min(opts.h || 420, dh - 20);
    offset = (offset + 28) % 140;
    w.style.width = W + "px"; w.style.height = H + "px";
    w.style.left = Math.max(4, Math.min(dw - W - 4, 130 + offset + (opts.dx || 0))) + "px";
    w.style.top = Math.max(4, Math.min(dh - H - 4, 20 + offset + (opts.dy || 0))) + "px";
    layer.appendChild(w);

    var btn = el("button", "task", opts.title);
    tasks.appendChild(btn);
    var win = { el: w, body: body, btn: btn, ttl: ttl, key: opts.key };
    wins.push(win);

    function focus() {
      wins.forEach(function (x) { x.el.classList.remove("active"); x.btn.classList.remove("on"); });
      w.classList.remove("min"); w.classList.add("active"); btn.classList.add("on");
      w.style.zIndex = ++z;
    }
    function close() {
      w.remove(); btn.remove();
      wins = wins.filter(function (x) { return x !== win; });
      if (win.onclose) win.onclose();
    }
    win.focus = focus; win.close = close;
    w.addEventListener("mousedown", focus);
    bX.onclick = close;
    bMin.onclick = function (e) { e.stopPropagation(); w.classList.add("min"); w.classList.remove("active"); btn.classList.remove("on"); };
    bMax.onclick = function () { w.classList.toggle("max"); };
    tb.addEventListener("dblclick", function (e) { if (!opts.dialog && (e.target === tb || e.target === ttl)) w.classList.toggle("max"); });
    btn.onclick = function () {
      if (w.classList.contains("min") || !w.classList.contains("active")) focus();
      else { w.classList.add("min"); w.classList.remove("active"); btn.classList.remove("on"); }
    };
    drag(tb, w);
    focus();
    return win;
  }

  function drag(handle, w) {
    handle.addEventListener("mousedown", function (e) {
      if (e.target.tagName === "BUTTON" || w.classList.contains("max")) return;
      var sx = e.clientX, sy = e.clientY, ox = w.offsetLeft, oy = w.offsetTop;
      function mv(ev) {
        var nx = ox + ev.clientX - sx, ny = oy + ev.clientY - sy;
        w.style.left = Math.max(-w.offsetWidth + 80, Math.min(layer.clientWidth - 80, nx)) + "px";
        w.style.top = Math.max(0, Math.min(layer.clientHeight - 34, ny)) + "px";
      }
      function up() { document.removeEventListener("mousemove", mv); document.removeEventListener("mouseup", up); }
      document.addEventListener("mousemove", mv);
      document.addEventListener("mouseup", up);
      e.preventDefault();
    });
  }

  function singleton(key, make) {
    var ex = wins.filter(function (x) { return x.key === key; })[0];
    if (ex) { ex.focus(); return ex; }
    return make();
  }

  /* ---------- context menu ---------- */
  var ctx = $("#ctx");
  function showCtx(x, y, items) {
    ctx.innerHTML = "";
    items.forEach(function (it) {
      var b = el("button", null, it[0]);
      b.onclick = function () { hideCtx(); it[1](); };
      ctx.appendChild(b);
    });
    ctx.classList.remove("hidden");
    ctx.style.left = Math.min(x, window.innerWidth - 170) + "px";
    ctx.style.top = Math.min(y, window.innerHeight - 100) + "px";
  }
  function hideCtx() { ctx.classList.add("hidden"); }
  document.addEventListener("mousedown", function (e) { if (!ctx.contains(e.target)) hideCtx(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideCtx(); });
  document.addEventListener("contextmenu", function (e) { if (!e.target.closest("[data-ctx]")) e.preventDefault(); });

  /* ---------- notes store ---------- */
  var NOTES_KEY = "loadout.casenotes.v1";
  function getNotes() { return safe(function () { return localStorage.getItem(NOTES_KEY) || ""; }, ""); }
  function setNotes(v) { safe(function () { localStorage.setItem(NOTES_KEY, v); }); }
  var memNotes = null;
  var notesTA = null;
  function addToNotes(text, source) {
    text = (text || "").trim();
    if (!text) return false;
    var entry = "[" + source + "]\n" + text + "\n\n";
    if (notesTA) { notesTA.value += entry; setNotes(notesTA.value); notesTA.scrollTop = notesTA.scrollHeight; }
    else { setNotes(getNotes() + entry); }
    openNotes();
    return true;
  }

  function openNotes() {
    var win = singleton("notes", function () {
      var w = openWindow({ key: "notes", title: "Case Notes", w: 480, h: 420, dx: 160 });
      var tb = el("div", "toolbar");
      var dl = el("button", "btn pri", "Download notes (.txt)");
      var clr = el("button", "btn", "Clear");
      var hint = el("span", null, "Saved in this browser only.");
      hint.style.color = "var(--slate)"; hint.style.fontSize = "12px";
      tb.appendChild(dl); tb.appendChild(clr); tb.appendChild(hint);
      var ta = el("textarea", "notes");
      ta.placeholder = "Record findings here: what you found, which file it came from, and what it tells you.";
      ta.value = getNotes();
      ta.addEventListener("input", function () { setNotes(ta.value); });
      dl.onclick = function () {
        var blob = new Blob([ta.value], { type: "text/plain" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = "case_notes.txt";
        document.body.appendChild(a); a.click(); a.remove();
      };
      clr.onclick = function () { if (ta.value && confirm("Clear all case notes?")) { ta.value = ""; setNotes(""); } };
      w.body.appendChild(tb); w.body.appendChild(ta);
      notesTA = ta;
      w.onclose = function () { notesTA = null; };
      return w;
    });
    return win;
  }

  /* ---------- viewers ---------- */
  function openFile(n) {
    if (n.kind === "folder") return openExplorer(n.path);
    var key = "file:" + n.path;
    singleton(key, function () {
      var win = openWindow({ key: key, title: n.name, w: n.kind === "image" ? 560 : 680, h: 460 });
      var viewers = { text: viewText, image: viewImage, sheet: viewSheet, doc: viewDoc };
      (viewers[n.kind] || viewOther)(win, n);
      return win;
    });
  }

  function selToolbar(tb, getRoot, n) {
    var b = el("button", "btn", "Add selection to notes");
    b.onclick = function () {
      var s = window.getSelection();
      var t = s && s.toString();
      if (!t || !getRoot().contains(s.anchorNode)) { alert("Select some text in the file first."); return; }
      addToNotes(t, n.path);
    };
    tb.appendChild(b);
  }

  function highlight(root, term) {
    // remove old marks
    root.querySelectorAll("mark").forEach(function (m) { m.replaceWith(document.createTextNode(m.textContent)); });
    root.normalize();
    if (!term) return 0;
    var re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), count = 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [], t;
    while ((t = walker.nextNode())) nodes.push(t);
    nodes.forEach(function (tn) {
      if (!re.test(tn.nodeValue)) return;
      re.lastIndex = 0;
      var frag = document.createDocumentFragment(), last = 0, m, s = tn.nodeValue;
      while ((m = re.exec(s))) {
        frag.appendChild(document.createTextNode(s.slice(last, m.index)));
        var mk = el("mark", null, m[0]); frag.appendChild(mk); count++;
        last = m.index + m[0].length;
        if (m[0].length === 0) re.lastIndex++;
      }
      frag.appendChild(document.createTextNode(s.slice(last)));
      tn.replaceWith(frag);
    });
    return count;
  }

  function searchBox(tb, root, status) {
    var s = el("input"); s.type = "search"; s.placeholder = "Find in file…";
    s.addEventListener("input", function () {
      var c = highlight(root, s.value.trim());
      status.textContent = s.value.trim() ? c + " match" + (c === 1 ? "" : "es") : "";
    });
    tb.appendChild(s);
  }

  function viewText(win, n) {
    var tb = el("div", "toolbar"), pre = el("pre", "tv", n.content), st = el("div", "status", "");
    searchBox(tb, pre, st); selToolbar(tb, function () { return pre; }, n);
    win.body.appendChild(tb); win.body.appendChild(pre); win.body.appendChild(st);
  }

  function viewImage(win, n) {
    var tb = el("div", "toolbar"), box = el("div", "iv"), img = el("img"), st = el("div", "status", "Loading…");
    img.alt = n.name; img.src = n.src;
    img.onload = function () { st.textContent = img.naturalWidth + " × " + img.naturalHeight + " pixels"; };
    img.onerror = function () { st.textContent = "Image could not be loaded."; };
    var zb = el("button", "btn", "Actual size");
    zb.onclick = function () { box.classList.toggle("actual"); zb.textContent = box.classList.contains("actual") ? "Fit to window" : "Actual size"; };
    tb.appendChild(zb);
    box.appendChild(img);
    win.body.appendChild(tb); win.body.appendChild(box); win.body.appendChild(st);
  }

  function viewSheet(win, n) {
    var sheet = n.sheets[0], rows = sheet.rows;
    var tb = el("div", "toolbar"), box = el("div", "sv"), st = el("div", "status", "");
    var tbl = el("table", "sheet"), thead = el("thead"), tbody = el("tbody");
    var hr = el("tr"); hr.appendChild(el("th", "rn", ""));
    rows[0].forEach(function (h) { hr.appendChild(el("th", null, h)); });
    thead.appendChild(hr);
    rows.slice(1).forEach(function (r, i) {
      var tr = el("tr"); tr.appendChild(el("td", "rn", String(i + 2)));
      r.forEach(function (c) { tr.appendChild(el("td", null, c)); });
      tr.onclick = function () { tr.classList.toggle("hl"); count(); };
      tbody.appendChild(tr);
    });
    tbl.appendChild(thead); tbl.appendChild(tbody); box.appendChild(tbl);
    var f = el("input"); f.type = "search"; f.placeholder = "Filter rows…";
    function count() {
      var vis = 0, hl = 0;
      Array.prototype.forEach.call(tbody.rows, function (r) { if (r.style.display !== "none") vis++; if (r.classList.contains("hl")) hl++; });
      st.textContent = "Sheet: " + sheet.name + "  |  " + vis + " of " + (rows.length - 1) + " rows shown  |  " + hl + " highlighted (click a row to highlight it)";
    }
    f.addEventListener("input", function () {
      var q = f.value.trim().toLowerCase();
      Array.prototype.forEach.call(tbody.rows, function (r) { r.style.display = !q || r.textContent.toLowerCase().indexOf(q) >= 0 ? "" : "none"; });
      count();
    });
    var nb = el("button", "btn", "Add highlighted rows to notes");
    nb.onclick = function () {
      var out = [];
      Array.prototype.forEach.call(tbody.rows, function (r) {
        if (r.classList.contains("hl")) out.push(Array.prototype.slice.call(r.cells, 1).map(function (c) { return c.textContent; }).join(" | "));
      });
      if (!out.length) { alert("Click one or more rows to highlight them first."); return; }
      addToNotes(out.join("\n"), n.path);
    };
    tb.appendChild(f); tb.appendChild(nb);
    win.body.appendChild(tb); win.body.appendChild(box); win.body.appendChild(st);
    count();
  }

  function viewDoc(win, n) {
    var tb = el("div", "toolbar"), box = el("div", "dv"), page = el("div", "page"), st = el("div", "status", "Read-only view");
    n.paragraphs.forEach(function (p, i) {
      var e = el("p", p.bold ? "h" + (i === 0 ? " t" : "") : "", p.text);
      page.appendChild(e);
    });
    box.appendChild(page);
    searchBox(tb, page, st); selToolbar(tb, function () { return page; }, n);
    var pb = el("button", "btn", "Properties");
    pb.onclick = function () { openProps(n); };
    tb.appendChild(pb);
    win.body.appendChild(tb); win.body.appendChild(box); win.body.appendChild(st);
  }

  function viewOther(win, n) {
    win.body.appendChild(el("div", "empty", "No preview is available for this file type."));
  }

  /* ---------- properties ---------- */
  function openProps(n) {
    var key = "props:" + n.path;
    singleton(key, function () {
      var win = openWindow({ key: key, title: n.name + " Properties", w: 400, h: 470, dialog: true, dx: 60 });
      win.body.classList.add("dlg");
      var tabs = el("div", "tabs"), pane = el("div", "pbody");
      var tg = el("button", "tab on", "General"), td = el("button", "tab", "Details");
      tabs.appendChild(tg); tabs.appendChild(td);
      function general() {
        pane.innerHTML = "";
        var head = el("div", "pname");
        head.appendChild(el("span", "ficon big " + (n.kind || "other")));
        head.appendChild(el("span", null, n.name));
        pane.appendChild(head);
        var dl = el("dl", "props");
        function row(k, v) { dl.appendChild(el("dt", null, k)); dl.appendChild(el("dd", null, v)); }
        row("Type of file", typeName(n) + (n.ext ? " (" + n.ext + ")" : ""));
        row("Location", n.path.slice(0, n.path.lastIndexOf("/")).replace(/\//g, " › "));
        if (n.kind !== "folder") row("Size", fmtSize(n.size) + (n.size >= 1024 ? " (" + n.size.toLocaleString("en-GB") + " bytes)" : ""));
        pane.appendChild(dl);
      }
      function details() {
        pane.innerHTML = "";
        var p = n.properties;
        if (!p || !Object.keys(p).length) {
          pane.appendChild(el("p", "nometa", "No embedded metadata was recovered from this file."));
          return;
        }
        var dl = el("dl", "props");
        function sect(t) { dl.appendChild(el("div", "sect", t)); }
        function row(k, v) { if (!v) return; dl.appendChild(el("dt", null, k)); dl.appendChild(el("dd", null, v)); }
        sect("Description");
        row("Title", p["Title"]); row("Comments", p["Comments"]);
        sect("Origin");
        row("Authors", p["Author"]); row("Last saved by", p["Last modified by"]);
        row("Revision number", p["Revision number"]);
        row("Date created", p["Created"]); row("Date last saved", p["Modified"]);
        pane.appendChild(dl);
        var note = el("p", "nometa", "Times shown in UK local time.");
        note.style.fontSize = "12px"; note.style.marginTop = "14px";
        pane.appendChild(note);
      }
      function pick(which) {
        tg.classList.toggle("on", which === 0); td.classList.toggle("on", which === 1);
        (which === 0 ? general : details)();
      }
      tg.onclick = function () { pick(0); }; td.onclick = function () { pick(1); };
      win.body.appendChild(tabs); win.body.appendChild(pane);
      var close = el("div", "toolbar"); close.style.justifyContent = "flex-end"; close.style.borderTop = "1px solid var(--line)"; close.style.borderBottom = "0";
      var ok = el("button", "btn", "Close"); ok.onclick = function () { win.close(); };
      close.appendChild(ok); win.body.appendChild(close);
      pick(0);
      return win;
    });
  }

  /* ---------- explorer ---------- */
  function openExplorer(startPath) {
    var existing = wins.filter(function (x) { return x.key === "explorer"; })[0];
    if (existing) { existing.focus(); if (startPath) existing.nav(startPath); return; }
    var win = openWindow({ key: "explorer", title: "File Explorer — Digital_Evidence", w: 760, h: 460, dx: -90 });
    var cur = startPath || ROOT.path, sel = null;
    var xp = el("div", "xp"), tree = el("div", "xp-tree"), main = el("div", "xp-main");
    var crumbs = el("div", "crumbs"), list = el("div", "flist"), st = el("div", "status", "");
    main.appendChild(crumbs); main.appendChild(list);
    xp.appendChild(tree); xp.appendChild(main);
    win.body.appendChild(xp); win.body.appendChild(st);

    function drawTree() {
      tree.innerHTML = "";
      (function add(n, depth) {
        if (n.kind !== "folder") return;
        var row = el("div", "tnode" + (n.path === cur ? " sel" : ""));
        row.style.paddingLeft = (8 + depth * 14) + "px";
        row.appendChild(el("span", "ficon folder"));
        row.appendChild(el("span", null, n.name));
        row.onclick = function () { nav(n.path); };
        tree.appendChild(row);
        n.children.forEach(function (c) { add(c, depth + 1); });
      })(ROOT, 0);
    }
    function drawCrumbs() {
      crumbs.innerHTML = "";
      var parts = cur.split("/"), acc = "";
      parts.forEach(function (p, i) {
        acc = acc ? acc + "/" + p : p;
        var path = acc;
        var a = el("a", null, p); a.onclick = function () { nav(path); };
        if (i) crumbs.appendChild(document.createTextNode("  ›  "));
        crumbs.appendChild(a);
      });
    }
    function drawList() {
      list.innerHTML = "";
      var folder = find(cur);
      if (!folder.children.length) { list.appendChild(el("div", "empty", "This folder is empty.")); return; }
      var t = el("table", "fl"), h = el("thead"), hr = el("tr");
      ["Name", "Type", "Size"].forEach(function (x) { hr.appendChild(el("th", null, x)); });
      h.appendChild(hr); t.appendChild(h);
      var tb = el("tbody");
      folder.children.forEach(function (c) {
        var tr = el("tr", "f"); tr.setAttribute("data-ctx", "1");
        var td = el("td");
        td.appendChild(el("span", "ficon " + c.kind));
        td.appendChild(el("span", "mono", c.name));
        tr.appendChild(td);
        tr.appendChild(el("td", null, typeName(c)));
        tr.appendChild(el("td", null, c.kind === "folder" ? "" : fmtSize(c.size)));
        tr.onclick = function () { select(tr, c); };
        tr.ondblclick = function () { c.kind === "folder" ? nav(c.path) : openFile(c); };
        tr.oncontextmenu = function (e) {
          e.preventDefault(); select(tr, c);
          var items = [["Open", function () { c.kind === "folder" ? nav(c.path) : openFile(c); }]];
          if (c.kind !== "folder" && window.TOOLS) {
            items.push(["Open in Hex Viewer", function () { window.TOOLS.hex(c); }]);
            items.push(["Calculate hash", function () { window.TOOLS.hash(c); }]);
          }
          items.push(["Properties", function () { openProps(c); }]);
          showCtx(e.clientX, e.clientY, items);
        };
        tb.appendChild(tr);
      });
      t.appendChild(tb); list.appendChild(t);
      st.textContent = folder.children.length + " item" + (folder.children.length === 1 ? "" : "s") + "  |  double-click to open, right-click for Properties";
    }
    function select(tr, c) {
      if (sel) sel.classList.remove("sel");
      sel = tr; tr.classList.add("sel");
    }
    function nav(path) {
      var n = find(path);
      if (!n) return;
      if (n.kind !== "folder") { path = parentOf(path); }
      cur = path; sel = null;
      drawTree(); drawCrumbs(); drawList();
    }
    win.nav = nav;
    nav(cur);
  }

  /* ---------- desktop wiring ---------- */
  document.querySelectorAll(".dicon").forEach(function (b) {
    b.addEventListener("dblclick", function () { launch(b.getAttribute("data-open")); });
    b.addEventListener("keydown", function (e) { if (e.key === "Enter") launch(b.getAttribute("data-open")); });
    b.addEventListener("click", function (e) { if (e.detail === 0) launch(b.getAttribute("data-open")); });
  });
  function launch(what) {
    if (what === "explorer") openExplorer();
    else if (what === "notes") openNotes();
    else if (window.TOOLS && window.TOOLS[what]) window.TOOLS[what]();
  }
  window.WS = { el: el, find: find, openWindow: openWindow, singleton: singleton, openFile: openFile,
    openProps: openProps, addToNotes: addToNotes, ROOT: ROOT, fmtSize: fmtSize };

  function tick() {
    var d = new Date();
    $("#clock").textContent = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) + "  " +
      d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  tick(); setInterval(tick, 20000);

  openExplorer();
})();
