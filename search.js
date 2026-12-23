// Static, same-origin, DOM-only project search with autocomplete for FrontDoor Atlas, and the gathered view.
// Indexes only the elements already rendered on this page; makes zero network requests.
(function () {
  "use strict";

  var input = document.getElementById("fd-search");
  var list = document.getElementById("fd-search-list");
  var clearBtn = document.getElementById("fd-search-clear");
  if (!input || !list || !clearBtn) return;

  var box = input.closest(".srch");
  var kbdHint = box ? box.querySelector(".srch-k") : null;
  var MAX_ROWS = 14;

  function norm(s) {
    return String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function directTitle(bEl) {
    if (!bEl) return "";
    var out = "";
    for (var i = 0; i < bEl.childNodes.length; i++) {
      var n = bEl.childNodes[i];
      if (n.nodeType === 3) out += n.nodeValue;
    }
    return out.replace(/\s+/g, " ").trim();
  }

  function buildIndex() {
    var nodes = document.querySelectorAll('main article.pl[id^="i-"], main .st[id^="i-"]');
    var items = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var id = el.id;
      var domEl = el.closest("section.dom");
      var domH2 = domEl ? domEl.querySelector(".dh h2") : null;
      var domain = domH2 ? domH2.textContent.trim() : "";
      var hue = domEl ? (domEl.style.getPropertyValue("--d") || "").trim() : "";
      var shEl = el.closest("section.sh");
      var shLbl = shEl ? shEl.querySelector("h3 label") : null;
      var bEl = el.querySelector("b");
      var title = directTitle(bEl) || (bEl ? bEl.textContent.trim() : id);
      var pEl = el.tagName === "ARTICLE" ? el.querySelector(".tx p") : el.querySelector("span");
      var desc = pEl ? pEl.textContent.trim() : "";
      var mtEl = el.tagName === "ARTICLE" ? el.querySelector(".mt") : (bEl ? bEl.querySelector("small") : null);
      var metaRaw = mtEl ? mtEl.textContent.trim() : "";
      var shelf = shLbl ? shLbl.textContent.trim() : (metaRaw ? metaRaw.split(",")[0].trim() : "");
      var isPrivate = el.tagName === "ARTICLE" ? Boolean(el.querySelector(".lock")) : /,\s*private\b/i.test(metaRaw);
      var isIdea = el.classList.contains("idea");
      var tier = el.classList.contains("p1") ? 1 : el.classList.contains("p2") ? 2 : 3;

      var href = "";
      if (el.tagName === "ARTICLE") {
        var lnA = el.querySelector(".ln a[href]");
        if (lnA) href = lnA.getAttribute("href") || "";
      } else if (el.tagName === "A") {
        href = el.getAttribute("href") || "";
      }

      var bk = document.querySelector('a.bk[href="#' + id + '"]');
      var tNorm = norm(title);
      var dsNorm = norm(domain + " " + shelf);
      var restNorm = norm(metaRaw + " " + desc + " " + id.replace(/^i-/, "").replace(/-/g, " "));

      items.push({
        id: id,
        el: el,
        bk: bk,
        title: title,
        desc: desc,
        domain: domain,
        shelf: shelf,
        meta: metaRaw,
        hue: hue || "#4A5A63",
        isPrivate: isPrivate,
        isIdea: isIdea,
        tier: tier,
        href: href,
        tNorm: tNorm,
        dsNorm: dsNorm,
        allNorm: tNorm + " " + dsNorm + " " + restNorm,
      });
    }
    return items;
  }

  var items = buildIndex();
  var matches = [];
  var activeIdx = -1;
  var open = false;

  function scoreItem(it, q, tokens) {
    for (var i = 0; i < tokens.length; i++) {
      if (it.allNorm.indexOf(tokens[i]) === -1) return -1;
    }
    var s = 0;
    if (it.tNorm === q) s += 1000;
    else if (it.tNorm.indexOf(q) === 0) s += 600;
    else if ((" " + it.tNorm).indexOf(" " + q) !== -1) s += 420;
    else if (it.tNorm.indexOf(q) !== -1) s += 260;

    for (var j = 0; j < tokens.length; j++) {
      var tk = tokens[j];
      if (it.tNorm.indexOf(tk) === 0) s += 120;
      else if ((" " + it.tNorm).indexOf(" " + tk) !== -1) s += 90;
      else if (it.tNorm.indexOf(tk) !== -1) s += 55;
      else if (it.dsNorm.indexOf(tk) !== -1) s += 28;
      else s += 10;
    }

    if (it.tier === 1) s += 18;
    else if (it.tier === 2) s += 9;
    if (it.isIdea) s -= 6;
    return s;
  }

  function escapeReg(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function appendHighlighted(parent, text, tokens) {
    if (!tokens.length) {
      parent.textContent = text;
      return;
    }
    var uniq = [];
    for (var i = 0; i < tokens.length; i++) {
      var tk = tokens[i];
      if (tk && uniq.indexOf(tk) === -1) uniq.push(tk);
    }
    uniq.sort(function (a, b) { return b.length - a.length; });
    var re = new RegExp("(" + uniq.map(escapeReg).join("|") + ")", "ig");
    var last = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      var mk = document.createElement("mark");
      mk.textContent = m[0];
      parent.appendChild(mk);
      last = m.index + m[0].length;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function clearHighlights() {
    document.body.classList.remove("srch-on");
    for (var i = 0; i < items.length; i++) {
      items[i].el.classList.remove("srch-hit");
      if (items[i].bk) items[i].bk.classList.remove("srch-hit");
    }
  }

  function applyHighlights(hitList) {
    var set = Object.create(null);
    for (var i = 0; i < hitList.length; i++) set[hitList[i].id] = true;
    document.body.classList.add("srch-on");
    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      var hit = Boolean(set[it.id]);
      it.el.classList.toggle("srch-hit", hit);
      if (it.bk) it.bk.classList.toggle("srch-hit", hit);
    }
  }

  function closeList() {
    open = false;
    activeIdx = -1;
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function jumpToItem(it) {
    if (!it) return;
    closeList();
    reveal(it.el);
    var sh = it.el.closest("section.sh");
    if (sh) {
      var op = sh.querySelector("input.op");
      if (op) op.checked = true;
    }
    if (location.hash !== "#" + it.id) {
      location.hash = "#" + it.id;
    }
    it.el.scrollIntoView({ block: "center" });
  }

  function updateActive(idx) {
    var opts = list.querySelectorAll(".srch-opt");
    if (!opts.length) {
      activeIdx = -1;
      input.removeAttribute("aria-activedescendant");
      return;
    }
    if (idx < 0) idx = opts.length - 1;
    if (idx >= opts.length) idx = 0;
    activeIdx = idx;
    for (var i = 0; i < opts.length; i++) {
      var isAct = i === activeIdx;
      opts[i].classList.toggle("act", isAct);
      opts[i].setAttribute("aria-selected", isAct ? "true" : "false");
    }
    var cur = opts[activeIdx];
    input.setAttribute("aria-activedescendant", cur.id);
    if (cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
  }

  function renderResults(showDropdown) {
    var q = norm(input.value);
    var hasQ = q.length > 0;
    clearBtn.hidden = !hasQ;
    if (kbdHint) kbdHint.hidden = hasQ;

    while (list.firstChild) list.removeChild(list.firstChild);
    activeIdx = -1;
    input.removeAttribute("aria-activedescendant");

    if (!hasQ) {
      matches = [];
      clearHighlights();
      closeList();
      if (G.q) { G.q = false; gather({ stay: true }); }
      return;
    }

    var tokens = q.split(" ");
    var scored = [];
    for (var i = 0; i < items.length; i++) {
      var sc = scoreItem(items[i], q, tokens);
      if (sc >= 0) scored.push({ it: items[i], sc: sc });
    }
    scored.sort(function (a, b) {
      return b.sc - a.sc || a.it.tier - b.it.tier || a.it.title.localeCompare(b.it.title);
    });
    matches = scored.map(function (s) { return s.it; });
    applyHighlights(matches);
    if (G.q) gather({ stay: true });

    if (!showDropdown) return;

    var hd = document.createElement("div");
    hd.className = "srch-hd";
    var hdL = document.createElement("span");
    hdL.textContent = matches.length === 1 ? "1 match" : matches.length + " matches";
    var hdR = document.createElement("span");
    hdR.textContent = matches.length ? "↑↓ · Enter jump · Shift+Enter open" : "";
    hd.appendChild(hdL);
    hd.appendChild(hdR);
    list.appendChild(hd);
    if (strip && matches.length > 1) {
      var allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "srch-all";
      allBtn.textContent = "Show all " + matches.length + " together";
      allBtn.addEventListener("click", gatherSearch);
      list.appendChild(allBtn);
    }

    if (!matches.length) {
      var empty = document.createElement("div");
      empty.className = "srch-empty";
      empty.textContent = "No matching projects";
      list.appendChild(empty);
    } else {
      var shown = Math.min(MAX_ROWS, matches.length);
      for (var k = 0; k < shown; k++) {
        (function (it, idx) {
          var row = document.createElement("div");
          row.className = "srch-opt";
          row.id = "fd-opt-" + idx;
          row.setAttribute("role", "option");
          row.setAttribute("aria-selected", "false");

          var dot = document.createElement("span");
          dot.className = "srch-dot";
          dot.style.background = it.hue;
          row.appendChild(dot);

          var tEl = document.createElement("div");
          tEl.className = "srch-t";
          appendHighlighted(tEl, it.title, tokens);
          row.appendChild(tEl);

          var mEl = document.createElement("div");
          mEl.className = "srch-m";
          var parts = [];
          if (it.domain) parts.push(it.domain);
          if (it.shelf && it.shelf !== it.domain) parts.push(it.shelf);
          if (it.isIdea) parts.push("Idea");
          if (it.isPrivate) parts.push("Private");
          mEl.textContent = parts.join(" · ");
          row.appendChild(mEl);

          if (it.href) {
            var go = document.createElement("a");
            go.className = "srch-go";
            go.href = it.href;
            go.textContent = "Open ↗";
            go.addEventListener("click", function (ev) { ev.stopPropagation(); });
            row.appendChild(go);
          }

          row.addEventListener("click", function () { jumpToItem(it); });
          list.appendChild(row);
        })(matches[k], k);
      }
    }

    open = true;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function clearAll() {
    input.value = "";
    matches = [];
    clearBtn.hidden = true;
    if (kbdHint) kbdHint.hidden = false;
    clearHighlights();
    closeList();
    if (G.q) { G.q = false; gather({ stay: true }); }
    input.focus();
  }

  // Gather (pages that have #fd-gather): a chosen subject, kind, place or search pulls its tiles
  // into one packed block under the filter bar. Nothing is moved in the document: classes and grid areas only.
  var strip = document.getElementById("fd-gather");
  var G = { on: false, dom: null, q: false, y: 0, timer: 0, anims: [] };
  var GAP = 12, CELL = 212, ROW = 132;
  var calm = window.matchMedia ? window.matchMedia("(prefers-reduced-motion:reduce)") : { matches: false };

  function unitOf(it) { return it.el.tagName === "ARTICLE" ? it.el : it.el.parentNode; }
  function shown(el) { return el.getClientRects().length > 0; }
  function inView(r) { return r.height > 0 && r.bottom > 0 && r.top < window.innerHeight; }
  function radio(name) { return document.querySelector('.bar input[name="' + name + '"]:checked'); }
  function chosen(name) { var r = radio(name); return r && r.id !== name + "-all" ? r : null; }
  function labelOf(r) {
    var l = document.querySelector('label[for="' + r.id + '"]').cloneNode(true), e = l.querySelector("em");
    if (e) l.removeChild(e);
    return l.textContent.trim();
  }

  function selection() {
    var k = chosen("k"), p = chosen("p"), names = [], q = G.q ? norm(input.value) : "";
    if (G.dom) names.push(G.dom.querySelector(".sign span").textContent.trim());
    if (k) names.push(labelOf(k));
    if (p) names.push(labelOf(p));
    if (q) names.push("“" + input.value.trim() + "”");
    if (!names.length) return null;
    var sec = G.dom ? G.dom.querySelector(".sign").getAttribute("href").slice(1) : "";
    var hits = items.filter(function (it) {
      if (sec && it.el.closest("section.dom").id !== sec) return false;
      if (k && !it.el.classList.contains("f-" + k.id.slice(2))) return false;
      if (p && !it.el.classList.contains("r-" + p.id.slice(2))) return false;
      return !q || matches.indexOf(it) !== -1;
    });
    return { names: names, hits: hits };
  }

  // Shapes in cells, best first. Small studies are single cells, so they plug the holes the big ones leave.
  function shapes(it, n, C) {
    var pic = it.el.classList.contains("pic");
    if (it.el.tagName !== "ARTICLE") return [[1, 1]];
    if (!pic) return n % 3 === 2 && C > 2 ? [[2, 1], [1, 2]] : [[1, 2], [2, 1]];
    if (it.tier === 1) return C >= 5 ? [[3, 2], [2, 2]] : [[2, 2]];
    if (it.el.querySelectorAll(".ln a").length > 3) return [[2, 2]];
    return n % 3 === 1 ? [[1, 3], [2, 2]] : [[2, 2], [1, 3]];
  }

  function pack(hits, C) {
    var rest = hits.map(function (it, n) { return { it: it, n: n }; }), used = [], out = [], r = 0, c = 0;
    rest.sort(function (a, b) { return a.it.isIdea - b.it.isIdea || a.it.tier - b.it.tier || a.n - b.n; });
    rest.forEach(function (x, n) { x.sh = shapes(x.it, n, C); });
    function free(r0, c0, w, h) {
      if (c0 < 0 || c0 + w > C) return false;
      for (var i = r0; i < r0 + h; i++) for (var j = c0; j < c0 + w; j++) if (used[i] && used[i][j]) return false;
      return true;
    }
    function fill(r0, c0, w, h) {
      for (var i = r0; i < r0 + h; i++) { used[i] = used[i] || []; for (var j = c0; j < c0 + w; j++) used[i][j] = true; }
    }
    while (rest.length) {
      if (free(r, c, 1, 1)) {
        search: for (var i = 0; i < rest.length; i++) {
          for (var s = 0; s < rest[i].sh.length; s++) {
            var w = rest[i].sh[s][0], h = rest[i].sh[s][1];
            if (free(r, c, w, h)) { fill(r, c, w, h); out.push({ it: rest[i].it, r: r, c: c, w: w, h: h }); rest.splice(i, 1); break search; }
          }
        }
      }
      if (++c >= C) { c = 0; r++; }
    }
    // Close what is still open inside the block by letting a neighbour grow by one cell.
    var R = out.reduce(function (m, p) { return Math.max(m, p.r + p.h); }, 0);
    out.forEach(function (p) { if (p.c + p.w < C && free(p.r, p.c + p.w, 1, p.h)) { fill(p.r, p.c + p.w, 1, p.h); p.w++; } });
    out.forEach(function (p) { if (p.r + p.h < R && free(p.r + p.h, p.c, p.w, 1)) { fill(p.r + p.h, p.c, p.w, 1); p.h++; } });
    return out;
  }

  function textOf(it) { return it.el.querySelector(it.el.tagName === "ARTICLE" ? ".tx p" : ":scope > span"); }

  function layout(hits) {
    var main = document.querySelector("main"), cs = getComputedStyle(main);
    var W = main.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), C = Math.max(2, Math.floor((W + GAP) / (CELL + GAP)));
    main.style.gridTemplateColumns = "repeat(" + C + ",minmax(0,1fr))";
    main.style.gridAutoRows = ROW + "px";
    items.forEach(function (it) { var u = unitOf(it); u.classList.add("gone"); u.classList.remove("tile", "wide"); });
    var placed = pack(hits, C);
    placed.forEach(function (p) {
      var u = unitOf(p.it), t = textOf(p.it);
      u.classList.remove("gone");
      u.classList.add("tile");
      u.classList.toggle("wide", p.w > 1);
      u.style.gridArea = p.r + 1 + "/" + (p.c + 1) + "/span " + p.h + "/span " + p.w;
      if (t) { t.style.maxHeight = ""; t.style.webkitLineClamp = ""; t.style.visibility = ""; }
    });
    // Descriptions end on a whole line.
    placed.map(function (p) {
      var t = textOf(p.it);
      return t && shown(t) ? { t: t, lh: parseFloat(getComputedStyle(t).lineHeight), h: t.clientHeight } : null;
    }).forEach(function (m) {
      if (!m) return;
      var n = Math.floor((m.h + 1) / m.lh);
      m.t.style.maxHeight = n * m.lh + "px";
      m.t.style.webkitLineClamp = String(Math.max(1, n));
      if (!n) m.t.style.visibility = "hidden";
    });
    return placed;
  }

  function unlay() {
    var main = document.querySelector("main");
    main.style.gridTemplateColumns = main.style.gridAutoRows = "";
    items.forEach(function (it) {
      var u = unitOf(it), t = textOf(it);
      u.classList.remove("gone", "tile", "wide");
      u.style.gridArea = "";
      if (t) { t.style.maxHeight = ""; t.style.webkitLineClamp = ""; t.style.visibility = ""; }
    });
  }

  function barTop() {
    var prev = document.querySelector(".bar").previousElementSibling;
    return prev.getBoundingClientRect().bottom + window.pageYOffset;
  }

  function play(el, frames, opt) { if (el.animate) G.anims.push(el.animate(frames, opt)); }

  // change() swaps the layout; tiles then travel from where they were, or rise from below, and lock in row by row.
  function move(change, leaving, still) {
    clearTimeout(G.timer);
    G.anims.forEach(function (a) { a.cancel(); });
    G.anims = [];
    if (still || calm.matches) { change(); return; }
    var fade = leaving.map(unitOf).filter(function (u) { return shown(u) && inView(u.getBoundingClientRect()); });
    fade.forEach(function (u) { play(u, [{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: "forwards" }); });
    G.timer = setTimeout(function () {
      var bar = document.querySelector(".bar"), b0 = bar.getBoundingClientRect().top, was = new Map();
      items.forEach(function (it) { var u = unitOf(it); if (shown(u)) { var r = u.getBoundingClientRect(); if (inView(r)) was.set(u, r); } });
      G.anims.forEach(function (a) { a.cancel(); });
      G.anims = [];
      change();
      var slide = b0 - bar.getBoundingClientRect().top, H = window.innerHeight, ease = "cubic-bezier(.2,.85,.3,1.03)";
      if (slide) [".top", ".today", ".bar", ".gath"].forEach(function (s) {
        var el = document.querySelector(s);
        if (el) play(el, [{ transform: "translateY(" + slide + "px)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.3,.7,.3,1)" });
      });
      items.map(unitOf).filter(shown).map(function (u) { return { u: u, r: u.getBoundingClientRect() }; }).forEach(function (x) {
        if (!inView(x.r)) return;
        var o = was.get(x.u), wait = Math.min(520, Math.max(0, x.r.top) * 0.42 + x.r.left * 0.09);
        var from = o ? "translate(" + (o.left - x.r.left) + "px," + (o.top - x.r.top) + "px)" : "translateY(" + (H - x.r.top + 30) + "px)";
        play(x.u, [{ transform: from }, { transform: "none" }], { duration: 480, delay: wait, easing: ease, fill: "backwards" });
      });
    }, fade.length ? 130 : 0);
  }

  function mark() {
    var ds = document.querySelectorAll(".sky .dist");
    for (var i = 0; i < ds.length; i++) {
      ds[i].classList.toggle("sel", ds[i] === G.dom);
      if (ds[i] === G.dom) ds[i].querySelector(".sign").setAttribute("aria-current", "true");
      else ds[i].querySelector(".sign").removeAttribute("aria-current");
    }
    document.body.classList.toggle("sub-on", Boolean(G.dom));
  }

  function gather(opt) {
    if (!strip) return;
    opt = opt || {};
    var sel = selection();
    mark();
    if (!sel) { if (G.on) scatter(opt); return; }
    if (!G.on) G.y = window.pageYOffset;
    G.on = true;
    var ideas = sel.hits.filter(function (it) { return it.isIdea; }).length, n = sel.hits.length - ideas;
    strip.querySelector("b").textContent = sel.names.join(" + ");
    strip.querySelector("span").textContent = n + (n === 1 ? " project" : " projects") + (ideas ? " and " + ideas + (ideas === 1 ? " idea" : " ideas") : "");
    move(function () {
      strip.hidden = false;
      document.body.classList.add("gather");
      var bar = document.querySelector(".bar");
      strip.style.top = getComputedStyle(bar).position === "sticky" ? bar.offsetHeight + "px" : "0px";
      layout(sel.hits);
      if (!opt.stay) window.scrollTo(0, getComputedStyle(bar).position === "sticky" ? barTop() : strip.previousElementSibling.getBoundingClientRect().bottom + window.pageYOffset);
    }, items.filter(function (it) { return sel.hits.indexOf(it) === -1; }), opt.still);
  }

  // Back to the full page. By default the reader returns to where they were before the first choice.
  function scatter(opt) {
    opt = opt || {};
    G.on = false; G.dom = null; G.q = false;
    ["k", "p"].forEach(function (n) { var all = document.getElementById(n + "-all"); if (all) all.checked = true; });
    if (opt.wipe && input.value) { input.value = ""; matches = []; clearBtn.hidden = true; if (kbdHint) kbdHint.hidden = false; clearHighlights(); closeList(); }
    mark();
    move(function () {
      strip.hidden = true;
      document.body.classList.remove("gather");
      unlay();
      if (!opt.stay) window.scrollTo(0, G.y);
    }, [], opt.still);
  }

  function gatherSearch() { G.q = true; closeList(); input.blur(); gather(); }

  // A jump to something the gathered view hides brings the full page back first.
  function reveal(el) { if (G.on && el && !shown(el)) scatter({ still: true, stay: true }); }

  if (strip) {
    strip.querySelector("button").addEventListener("click", function () { scatter({ wipe: true }); });
    document.querySelector(".bar form").addEventListener("change", function () { gather(); });
    document.querySelector(".bar form").addEventListener("submit", function (ev) { ev.preventDefault(); });
    document.addEventListener("click", function (ev) {
      var a = ev.target.closest ? ev.target.closest('a[href^="#"]') : null;
      if (!a || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return;
      if (a.classList.contains("sign")) {
        ev.preventDefault();
        var d = a.closest(".dist");
        G.dom = G.dom === d ? null : d;
        gather();
      } else reveal(document.getElementById(a.getAttribute("href").slice(1)));
    });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && G.on && !ev.defaultPrevented) scatter({ wipe: true }); });
    var lastW = window.innerWidth, rz = 0;
    window.addEventListener("resize", function () {
      if (window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      clearTimeout(rz);
      rz = setTimeout(function () { if (G.on) gather({ still: true, stay: true }); }, 120);
    });
    if (chosen("k") || chosen("p")) gather({ still: true, stay: true });
  }

  input.addEventListener("input", function () { renderResults(true); });
  input.addEventListener("focus", function () {
    if (norm(input.value)) renderResults(true);
  });
  input.addEventListener("keydown", function (ev) {
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (!open && norm(input.value)) renderResults(true);
      updateActive(activeIdx + 1);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!open && norm(input.value)) renderResults(true);
      updateActive(activeIdx - 1);
    } else if (ev.key === "Enter") {
      if (!matches.length) return;
      ev.preventDefault();
      var chosen = activeIdx >= 0 && activeIdx < matches.length ? matches[activeIdx] : matches[0];
      if ((ev.shiftKey || ev.ctrlKey || ev.metaKey) && chosen.href) {
        location.href = chosen.href;
      } else {
        jumpToItem(chosen);
      }
    } else if (ev.key === "Escape") {
      if (open) {
        ev.preventDefault();
        closeList();
      } else if (input.value) {
        ev.preventDefault();
        clearAll();
      }
    }
  });

  clearBtn.addEventListener("click", clearAll);

  document.addEventListener("click", function (ev) {
    if (open && box && !box.contains(ev.target)) closeList();
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "/" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (ev.target && ev.target.isContentEditable)) return;
    ev.preventDefault();
    input.focus();
    input.select();
  });
})();
