// FrontDoor: search, the gathered view, the project preview and the live counts beside the choices.
// One static, same-origin, DOM-only script. It works only on what this page already holds: no requests, no storage.
// Everything it adds has a plain link behind it, so the page also works without it.
(function () {
  "use strict";

  var doc = document, body = doc.body;
  var input = doc.getElementById("fd-search"), list = doc.getElementById("fd-search-list"), clearBtn = doc.getElementById("fd-search-clear");
  if (!input || !list || !clearBtn) return;

  function one(sel, el) { return (el || doc).querySelector(sel); }
  function all(sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); }
  function text(el) { return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; }
  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
  // Lower case, no accents, punctuation as spaces; the leading space lets " word" mean the start of a word.
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim(); }

  var box = input.closest(".srch"), keyHint = one(".srch-k", box);
  var strip = doc.getElementById("fd-gather"), peek = doc.getElementById("fd-peek"), sky = one(".sky");
  var chips = all(".subj a[data-d]"), dists = all(".sky .dist"), cols = all(".sky .bld");
  var MAX_ROWS = 14, SIZE = ["Original research", "Long-running", "Topic project", "Quick study"];

  // ---- what is on the page -------------------------------------------------------------------------------------
  function directTitle(b) {
    var out = "";
    for (var n = b.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) out += n.nodeValue;
    return out.replace(/\s+/g, " ").trim() || text(b);
  }
  var shelfName = {}, blocks = {}, byId = {};
  all(".sky .pz").forEach(function (z) { shelfName[z.parentNode.getAttribute("data-s")] = z.getAttribute("aria-label").replace(/, \d+$/, ""); });
  all(".sky .bk[data-i]").forEach(function (b) { blocks["i-" + b.getAttribute("data-i")] = b; });
  var items = all('main article.pl[id^="i-"], main .st[id^="i-"]').map(function (el) {
    var card = el.tagName === "ARTICLE", dom = el.closest("section.dom"), b = one("b", el), link = card ? one("a", b) : el;
    var s = (card ? el : el.closest("section.sh")).getAttribute("data-s"), has = el.classList, size = 2;
    for (var z = 0; z < 4; z++) if (has.contains("z" + z)) size = z;
    var it = {
      id: el.id, el: el, unit: card ? el : el.parentNode, bk: blocks[el.id] || null, card: card, s: s, d: s.slice(0, 3), size: size,
      title: directTitle(b), idea: has.contains("idea"), prv: has.contains("prv"), support: has.contains("zs"),
      ask: text(card ? one(".q", el) : one(":scope > span", el)), found: card ? text(one(".f", el)) : el.getAttribute("title") || "",
      domain: text(one(".dh h2", dom)), shelf: shelfName[s] || "", deep: dom.style.getPropertyValue("--d"), lit: dom.style.getPropertyValue("--l"),
      href: (link && link.getAttribute("href")) || "",
    };
    it.nTitle = " " + norm(it.title);
    it.nPlace = " " + norm(it.domain + " " + it.shelf);
    it.nAll = it.nTitle + it.nPlace + " " + norm([text(card ? one(".mt", el) : one("small", b)), it.ask, it.found, el.id.slice(2)].join(" "));
    byId[it.id] = it;
    return it;
  });

  // ---- one choice, wherever it is made: subject, shelf, size, kind, place, who can see it, search -----------------
  var KEYS = ["d", "s", "t", "k", "p", "a", "q"], RADIO = ["t", "k", "p", "a"], S = { d: "", s: "", t: "", k: "", p: "", a: "", q: "" };
  var G = { on: false, y: 0, timer: 0, anims: [], leaving: false, next: null }, matches = [], isMatch = Object.create(null);
  var GAP = 12, CELL = 212, ROW = 132;
  var calm = window.matchMedia ? window.matchMedia("(prefers-reduced-motion:reduce)") : { matches: false };

  function passes(it, key, v) {
    if (key === "d" || key === "s") return it[key] === v;
    if (key === "a") return it.prv === (v === "prv");
    if (key === "q") return Boolean(isMatch[it.id]);
    return it.el.classList.contains({ t: "z", k: "f-", p: "r-" }[key] + v);
  }
  function fits(it, skip) {
    for (var i = 0; i < KEYS.length; i++) if (S[KEYS[i]] && skip.indexOf(KEYS[i]) === -1 && !passes(it, KEYS[i], S[KEYS[i]])) return false;
    return true;
  }
  function some(c) { return KEYS.some(function (k) { return c[k]; }); }
  function same(a, b) { return KEYS.every(function (k) { return (a[k] || "") === (b[k] || ""); }); }

  // "d=HEA&p=africa": the grammar of the address and of every data-g. Values this page does not know are dropped.
  function parse(str) {
    var c = {};
    str.replace(/^#/, "").split("&").forEach(function (part) {
      var at = part.indexOf("="), k = part.slice(0, at), v = "";
      if (at < 1 || KEYS.indexOf(k) === -1) return;
      try { v = decodeURIComponent(part.slice(at + 1)); } catch (e) { return; }
      if (k === "d" ? chips.some(function (x) { return x.getAttribute("data-d") === v; }) : k === "s" ? v in shelfName : k === "q" ? norm(v) : doc.getElementById(k + "-" + v) && v !== "all") c[k] = v.slice(0, 80);
    });
    return c;
  }
  function address() {
    return "#" + KEYS.filter(function (k) { return S[k]; }).map(function (k) { return k + "=" + encodeURIComponent(S[k]).replace(/%2F/g, "/"); }).join("&");
  }

  function labelFor(id) { return one('label[for="' + id + '"]'); }
  function names() {
    return KEYS.filter(function (k) { return S[k]; }).map(function (k) {
      if (k === "d") return text(chips.filter(function (c) { return c.getAttribute("data-d") === S.d; })[0]);
      if (k === "s") return shelfName[S.s];
      if (k === "q") return "“" + S.q + "”";
      var l = labelFor(k + "-" + S[k]).cloneNode(true), e = one("em", l);
      if (e) l.removeChild(e);
      return text(l);
    });
  }

  // Marks the choice in the filter rows, the subject row and the drawing, and counts what each other choice would leave.
  function paint() {
    var d = S.d || S.s.slice(0, 3);
    RADIO.forEach(function (key) {
      var on = doc.getElementById(key + "-" + (S[key] || "all")), pool = items.filter(function (it) { return !it.idea && fits(it, key); });
      if (on) on.checked = true;
      all('.flt input[name="' + key + '"]').forEach(function (r) {
        var v = r.id.slice(key.length + 1), l = labelFor(r.id), n = v === "all" ? pool.length : pool.filter(function (it) { return passes(it, key, v); }).length, e = one("em", l);
        if (e) e.textContent = n;
        l.classList.toggle("none", !n && !r.checked);
      });
    });
    var left = items.filter(function (it) { return fits(it, "ds"); });
    chips.forEach(function (c) {
      var v = c.getAttribute("data-d");
      if (v === d) c.setAttribute("aria-current", "true"); else c.removeAttribute("aria-current");
      c.classList.toggle("none", Boolean(v) && v !== d && !left.some(function (it) { return it.d === v; }));
    });
    dists.forEach(function (x) {
      var on = Boolean(d) && x.getAttribute("data-d") === d, sign = one(".sign", x);
      x.classList.toggle("sel", on);
      if (on) sign.setAttribute("aria-current", "true"); else sign.removeAttribute("aria-current");
    });
    cols.forEach(function (c) { var s = c.getAttribute("data-s"); c.classList.toggle("sel", S.s ? s === S.s : Boolean(d) && s.slice(0, 3) === d); });
    body.classList.toggle("sub-on", Boolean(d));
  }

  // The first choice adds a step to the browser's history, so Back brings the full page back; later ones replace it.
  function choose(next, opt) {
    opt = opt || {};
    if (!strip) return;
    if (G.leaving && !opt.address) { G.next = next; return; } // a step back is under way: take this up when it is done
    if (!some(next) && G.on && !opt.address) { clear(); return; }
    var first = !G.on, y = window.pageYOffset; // read before anything below changes the page
    KEYS.forEach(function (k) { S[k] = next[k] || ""; });
    if (S.q && !opt.typed) { input.value = S.q; find(); }
    paint();
    if (!some(S)) { if (G.on) scatter(opt); return; }
    if (first) G.y = opt.address ? (history.state && history.state.y) || 0 : y;
    if (!opt.address) {
      if (first) history.pushState({ fd: 1, y: G.y }, "", address());
      else history.replaceState(history.state, "", address());
    }
    gather(opt);
  }
  function clear() {
    if (G.leaving) return; // pressed twice: one step back is enough
    wipe();
    if (history.state && history.state.fd) { G.leaving = true; history.back(); return; }
    history.replaceState(null, "", location.pathname + location.search);
    choose({}, { address: true });
  }
  // The address decides what is shown: a shared link, Back and Forward, and jumps to a place on the page all come through here.
  function sync(opt) {
    var next = parse(location.hash), hit = !some(next) && location.hash.length > 1 ? doc.getElementById(location.hash.slice(1)) : null;
    if (!same(next, S) || some(next) !== G.on) {
      if (!next.q && S.q) wipe();
      choose(next, { address: true, still: opt.still || Boolean(hit), stay: Boolean(hit) || opt.stay });
    }
    if (hit && opt.jump) hit.scrollIntoView(hit.classList.contains("it") ? { block: "center" } : undefined);
  }

  // ---- the gathered view: chosen tiles packed into one block. Nothing is moved in the document: classes and grid areas only.
  function visible(el) { return el.getClientRects().length > 0; }
  function inView(r) { return r.height > 0 && r.bottom > 0 && r.top < window.innerHeight; }

  // Shapes in cells, best first. Quick studies are single cells, so they plug the holes the big ones leave.
  function shapes(it, n, C) {
    if (!it.card) return [[1, 1]];
    if (it.size < 2) return C >= 5 ? [[3, 2], [2, 2]] : [[2, 2]];
    if (!one(".im img", it.el) || it.el.classList.contains("rest")) return n % 3 === 2 && C > 2 ? [[2, 2], [1, 2]] : [[1, 2], [2, 2]];
    if (all(".ln a", it.el).length > 3) return [[2, 2]];
    return n % 3 === 1 ? [[1, 3], [2, 2]] : [[2, 2], [1, 3]];
  }

  function pack(hits, C) {
    var rest = hits.map(function (it, n) { return { it: it, n: n }; }), used = [], out = [], r = 0, c = 0;
    rest.sort(function (a, b) { return a.it.idea - b.it.idea || b.it.card - a.it.card || a.it.size - b.it.size || a.n - b.n; });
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

  function clamped(it) { return one(it.card ? ".f" : ":scope > span", it.el); }
  function unclamp(t) { if (t) t.style.maxHeight = t.style.webkitLineClamp = t.style.visibility = ""; }

  function layout(hits) {
    var main = one("main"), cs = getComputedStyle(main);
    var W = main.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), C = Math.max(2, Math.floor((W + GAP) / (CELL + GAP)));
    main.style.gridTemplateColumns = "repeat(" + C + ",minmax(0,1fr))";
    main.style.gridAutoRows = ROW + "px";
    items.forEach(function (it) { it.unit.classList.add("gone"); it.unit.classList.remove("tile", "wide"); });
    var placed = pack(hits, C);
    placed.forEach(function (p) {
      var u = p.it.unit;
      u.classList.remove("gone");
      u.classList.add("tile");
      u.classList.toggle("wide", p.w > 1);
      u.style.gridArea = p.r + 1 + "/" + (p.c + 1) + "/span " + p.h + "/span " + p.w;
      unclamp(clamped(p.it));
    });
    // Descriptions end on a whole line.
    placed.map(function (p) {
      var t = clamped(p.it);
      return t && visible(t) ? { t: t, lh: parseFloat(getComputedStyle(t).lineHeight), h: t.clientHeight } : null;
    }).forEach(function (m) {
      if (!m) return;
      var n = Math.floor((m.h + 1) / m.lh);
      m.t.style.maxHeight = n * m.lh + "px";
      m.t.style.webkitLineClamp = String(Math.max(1, n));
      if (!n) m.t.style.visibility = "hidden";
    });
  }
  function unlay() {
    var main = one("main");
    main.style.gridTemplateColumns = main.style.gridAutoRows = "";
    items.forEach(function (it) { it.unit.classList.remove("gone", "tile", "wide"); it.unit.style.gridArea = ""; unclamp(clamped(it)); });
  }

  function play(el, frames, opt) { if (el.animate) G.anims.push(el.animate(frames, opt)); }
  function halt() { G.anims.forEach(function (a) { a.cancel(); }); G.anims = []; }
  // change() swaps the layout; tiles then travel from where they were, or rise from below, and lock in row by row.
  function move(change, leaving, still) {
    clearTimeout(G.timer);
    halt();
    if (still || calm.matches) { change(); return; }
    var fade = leaving.map(function (it) { return it.unit; }).filter(function (u) { return visible(u) && inView(u.getBoundingClientRect()); });
    fade.forEach(function (u) { play(u, [{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: "forwards" }); });
    G.timer = setTimeout(function () {
      var frame = all(".top, .now, .subj, .flt, .gath"), before = frame.map(function (el) { return el.getBoundingClientRect().top; }), was = new Map(), H = window.innerHeight;
      items.forEach(function (it) { if (visible(it.unit)) { var r = it.unit.getBoundingClientRect(); if (inView(r)) was.set(it.unit, r); } });
      halt();
      change();
      frame.forEach(function (el, i) {
        var r = el.getBoundingClientRect(), by = Math.max(-H / 2, Math.min(H, before[i] - r.top));
        if (by && inView(r)) play(el, [{ transform: "translateY(" + by + "px)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.3,.7,.3,1)" });
      });
      items.map(function (it) { return it.unit; }).filter(visible).map(function (u) { return { u: u, r: u.getBoundingClientRect() }; }).forEach(function (x) {
        if (!inView(x.r)) return;
        var o = was.get(x.u), wait = Math.min(520, Math.max(0, x.r.top) * 0.42 + x.r.left * 0.09);
        var from = o ? "translate(" + (o.left - x.r.left) + "px," + (o.top - x.r.top) + "px)" : "translateY(" + (H - x.r.top + 30) + "px)";
        play(x.u, [{ transform: from }, { transform: "none" }], { duration: 480, delay: wait, easing: "cubic-bezier(.2,.85,.3,1.03)", fill: "backwards" });
      });
    }, fade.length ? 130 : 0);
  }

  function gather(opt) {
    var hits = items.filter(function (it) { return fits(it, ""); }), ideas = hits.filter(function (it) { return it.idea; }).length;
    G.on = true;
    one("b", strip).textContent = names().join(" + ");
    one("span", strip).textContent = hits.length ? plural(hits.length - ideas, "project") + (ideas ? " and " + plural(ideas, "idea") : "") : "Nothing here yet. Take one choice away to see more.";
    move(function () {
      var bar = one(".topbar"), above = one(".subj").previousElementSibling;
      strip.hidden = false;
      body.classList.add("gather");
      layout(hits);
      if (!opt.stay) window.scrollTo(0, above.getBoundingClientRect().bottom + window.pageYOffset - (getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0));
    }, items.filter(function (it) { return hits.indexOf(it) === -1; }), opt.still);
  }
  // Back to the full page, to where the reader was before the first choice.
  function scatter(opt) {
    G.on = false;
    move(function () {
      strip.hidden = true;
      body.classList.remove("gather");
      unlay();
      if (!opt.stay) window.scrollTo(0, G.y);
    }, [], opt.still);
  }

  // ---- the preview card: whichever block is pointed at or reached with the arrow keys ------------------------------
  function swap(el, node) { while (el.firstChild) el.removeChild(el.firstChild); if (node) el.appendChild(node); }
  function show(bk) {
    var it = byId["i-" + bk.getAttribute("data-i")], was = one(".sky .bk.on");
    if (!it || !peek || bk === was) return;
    if (was) { was.classList.remove("on"); was.tabIndex = -1; }
    bk.classList.add("on");
    bk.tabIndex = 0;
    var pic = one(".im img", it.el) || one(".g", it.el), go = one(".go1", peek), name = one("b a", peek);
    peek.style.setProperty("--d", it.deep);
    peek.style.setProperty("--l", it.lit);
    swap(one(".im", peek), pic && pic.cloneNode(true));
    one(".k em", peek).textContent = it.idea ? "Idea, not built" : it.support ? "Support" : SIZE[it.size];
    one(".k span", peek).textContent = text(chips.filter(function (c) { return c.getAttribute("data-d") === it.d; })[0]) + ", " + it.shelf;
    name.textContent = it.title;
    one(".q", peek).textContent = it.ask || it.found;
    one(".f", peek).textContent = it.ask ? it.found : "";
    [name, go].forEach(function (a) { if (it.href) a.setAttribute("href", it.href); else a.removeAttribute("href"); });
    go.hidden = !it.href;
    one(".pk-l", peek).setAttribute("href", "#" + it.id);
  }
  if (sky && peek) {
    var touch = false, start = one(".bk.on", sky);
    if (start) start.tabIndex = 0;
    doc.addEventListener("pointerdown", function (ev) { touch = ev.pointerType === "touch"; }, true);
    sky.addEventListener("pointerover", function (ev) { var b = ev.target.closest(".bk"); if (b && ev.pointerType !== "touch") show(b); });
    sky.addEventListener("focusin", function (ev) { var b = ev.target.closest(".bk"); if (b && !touch) show(b); });
    // On a touch screen the first tap shows the project, the second opens it.
    sky.addEventListener("click", function (ev) { var b = ev.target.closest(".bk"); if (b && touch && !b.classList.contains("on")) { ev.preventDefault(); show(b); } });
    sky.addEventListener("keydown", function (ev) {
      touch = false;
      var b = ev.target.closest(".bk"), side = { ArrowLeft: -1, ArrowRight: 1 }[ev.key], up = { ArrowUp: -1, ArrowDown: 1 }[ev.key], to = null;
      if (!b || !(side || up)) return;
      var stack = all(".bk", b.parentNode), n = stack.indexOf(b), next = side ? cols[cols.indexOf(b.parentNode) + side] : null;
      if (up) to = stack[n + up];
      else if (next) { var other = all(".bk", next); to = other[Math.max(0, other.length - (stack.length - n))]; } // same height above the ground
      ev.preventDefault();
      if (to) to.focus({ preventScroll: true });
    });
  }

  // ---- search ------------------------------------------------------------------------------------------------
  var active = -1, open = false, tokens = [];
  // Short words must start a word ("ai" is not "rail"); longer ones may sit inside one.
  function inText(hay, tk) { return hay.indexOf(" " + tk) !== -1 || (tk.length > 3 && hay.indexOf(tk) !== -1); }
  function score(it, q) {
    var s = 0;
    for (var i = 0; i < tokens.length; i++) if (!inText(it.nAll, tokens[i])) return -1;
    if (it.nTitle === " " + q) s += 1000;
    else if (it.nTitle.indexOf(" " + q) === 0) s += 600;
    else if (it.nTitle.indexOf(" " + q) !== -1) s += 420;
    else if (it.nTitle.indexOf(q) !== -1) s += 260;
    tokens.forEach(function (tk) { s += it.nTitle.indexOf(" " + tk) !== -1 ? 90 : inText(it.nTitle, tk) ? 55 : inText(it.nPlace, tk) ? 28 : 10; });
    return s + [24, 18, 9, 0][it.size] - (it.idea ? 6 : 0);
  }
  // Reads the search box and marks what matches; everything else on the page steps back.
  function find() {
    var q = norm(input.value), scored = [];
    tokens = q ? q.split(" ") : [];
    if (q) items.forEach(function (it) { var s = score(it, q); if (s >= 0) scored.push({ it: it, s: s }); });
    scored.sort(function (a, b) { return b.s - a.s || a.it.size - b.it.size || a.it.title.localeCompare(b.it.title); });
    matches = scored.map(function (x) { return x.it; });
    isMatch = Object.create(null);
    matches.forEach(function (it) { isMatch[it.id] = true; });
    body.classList.toggle("srch-on", Boolean(q));
    items.forEach(function (it) {
      it.el.classList.toggle("srch-hit", Boolean(isMatch[it.id]));
      if (it.bk) it.bk.classList.toggle("srch-hit", Boolean(isMatch[it.id]));
    });
    clearBtn.hidden = !q;
    if (keyHint) keyHint.hidden = Boolean(q);
    return q;
  }
  function wipe() { input.value = ""; find(); closeList(); }
  function closeList() {
    open = false;
    active = -1;
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function marked(el, s) {
    if (!tokens.length) { el.textContent = s; return el; }
    var re = new RegExp("(" + tokens.slice().sort(function (a, b) { return b.length - a.length; }).map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")", "ig");
    s.split(re).forEach(function (part, i) {
      if (!part) return;
      if (i % 2) { var m = doc.createElement("mark"); m.textContent = part; el.appendChild(m); } else el.appendChild(doc.createTextNode(part));
    });
    return el;
  }
  function make(tag, cls, s) { var el = doc.createElement(tag); el.className = cls; if (s) el.textContent = s; return el; }

  function pick(n) {
    var opts = all(".srch-opt", list);
    if (!opts.length) return;
    active = n < 0 ? opts.length - 1 : n >= opts.length ? 0 : n;
    opts.forEach(function (o, i) { o.classList.toggle("act", i === active); o.setAttribute("aria-selected", i === active ? "true" : "false"); });
    input.setAttribute("aria-activedescendant", opts[active].id);
    opts[active].scrollIntoView({ block: "nearest" });
  }
  function jump(it) {
    var op = !it.card && one("input.op", it.el.closest("section.sh"));
    closeList();
    input.blur();
    if (op) op.checked = true;
    if (location.hash === "#" + it.id) it.el.scrollIntoView({ block: "center" });
    else location.hash = "#" + it.id; // the address change lifts the gathered view and scrolls (sync)
  }
  function go(it) { if (it.href) location.href = it.href; else jump(it); }
  function gatherSearch() {
    var next = { q: input.value.trim() };
    closeList();
    input.blur();
    choose(next, { typed: true });
  }

  function results() {
    var q = find();
    swap(list);
    active = -1;
    input.removeAttribute("aria-activedescendant");
    if (S.q) choose({ d: S.d, s: S.s, t: S.t, k: S.k, p: S.p, a: S.a, q: input.value.trim() }, { stay: true, still: true, typed: true });
    if (!q) { closeList(); return; }
    var head = make("div", "srch-hd");
    head.appendChild(make("span", "", plural(matches.length, "match").replace("matchs", "matches")));
    head.appendChild(make("span", "", !matches.length ? "" : matches.length === 1 ? "Enter opens it" : strip ? "Enter shows all, ↑↓ picks one" : "↑↓ picks one"));
    list.appendChild(head);
    if (strip && matches.length > 1) {
      var every = make("button", "srch-all", "Show all " + matches.length + " together");
      every.type = "button";
      every.addEventListener("click", gatherSearch);
      list.appendChild(every);
    }
    if (!matches.length) list.appendChild(make("div", "srch-empty", "No project mentions that. Try a shorter word, a place or a subject."));
    matches.slice(0, MAX_ROWS).forEach(function (it, i) {
      var row = make("div", "srch-opt"), dot = make("span", "srch-dot"), name = marked(make("a", "srch-t"), it.title);
      row.id = "fd-opt-" + i;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", "false");
      dot.style.background = it.deep;
      name.href = it.href || "#" + it.id;
      name.tabIndex = -1;
      row.appendChild(dot);
      row.appendChild(name);
      if (it.href) {
        var where = make("a", "srch-go", "On this page");
        where.href = "#" + it.id;
        where.tabIndex = -1;
        row.appendChild(where);
      }
      var about = make("div", "srch-m");
      about.appendChild(make("b", "", [it.shelf || it.domain, it.idea ? "idea" : "", it.prv ? "private" : ""].filter(Boolean).join(", ")));
      about.appendChild(doc.createTextNode(it.ask || it.found));
      row.appendChild(about);
      row.addEventListener("click", function (ev) {
        var a = ev.target.closest("a");
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
        if ((a && a.className === "srch-go") || !it.href) { ev.preventDefault(); jump(it); }
        else if (!a) go(it);
      });
      list.appendChild(row);
    });
    open = true;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  input.addEventListener("input", results);
  input.addEventListener("focus", function () { if (norm(input.value) && !open) results(); });
  input.addEventListener("keydown", function (ev) {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!open && norm(input.value)) results();
      pick(ev.key === "ArrowDown" ? active + 1 : active - 1);
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      if (!matches.length) return;
      if (active >= 0) { if (ev.shiftKey) jump(matches[active]); else go(matches[active]); }
      else if (matches.length === 1 || !strip) go(matches[0]);
      else gatherSearch();
    } else if (ev.key === "Escape") {
      if (open) { ev.preventDefault(); closeList(); }
      else if (input.value) { ev.preventDefault(); input.value = ""; results(); }
    }
  });
  clearBtn.addEventListener("click", function () { input.value = ""; results(); input.focus(); });
  doc.addEventListener("click", function (ev) { if (open && !box.contains(ev.target)) closeList(); });
  doc.addEventListener("keydown", function (ev) {
    var t = ev.target;
    if (ev.key !== "/" || ev.ctrlKey || ev.metaKey || ev.altKey || (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== "radio" && t.type !== "checkbox" || t.isContentEditable))) return;
    ev.preventDefault();
    input.focus();
    input.select();
  });

  // ---- choices ------------------------------------------------------------------------------------------------
  if (!strip) return;
  one("button", strip).addEventListener("click", clear);
  one(".flt form").addEventListener("submit", function (ev) { ev.preventDefault(); });
  one(".flt form").addEventListener("change", function (ev) {
    var key = ev.target.name, next = {};
    KEYS.forEach(function (k) { next[k] = S[k]; });
    next[key] = ev.target.id === key + "-all" ? "" : ev.target.id.slice(key.length + 1);
    choose(next);
  });
  doc.addEventListener("click", function (ev) {
    var a = ev.target.closest ? ev.target.closest("a[data-g],a[data-d]") : null;
    if (!a || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return;
    ev.preventDefault();
    if (a.hasAttribute("data-g")) { var c = parse(a.getAttribute("data-g")); choose(G.on && same(c, S) ? {} : c); return; }
    var d = a.getAttribute("data-d"), next = {};
    KEYS.forEach(function (k) { next[k] = S[k]; });
    next.d = S.d === d && !S.s ? "" : d;
    next.s = "";
    if (some(next) || G.on) choose(next);
    else window.scrollTo(0, one(".flt").getBoundingClientRect().top + window.pageYOffset - one(".subj").offsetHeight - 60);
  });
  doc.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && G.on && !ev.defaultPrevented) clear(); });
  window.addEventListener("popstate", function () {
    var next = G.next;
    G.leaving = false;
    G.next = null;
    sync({ jump: true });
    if (next) choose(next);
  });
  window.addEventListener("hashchange", function () { sync({ jump: false }); });
  var lastW = window.innerWidth, wait = 0;
  window.addEventListener("resize", function () {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(wait);
    wait = setTimeout(function () { if (G.on) gather({ still: true, stay: true }); }, 120);
  });

  // The subject being read is underlined in the subject row, and the row scrolls to it where it is wider than the screen.
  if ("IntersectionObserver" in window) {
    var here = new IntersectionObserver(function (seen) {
      seen.forEach(function (e) {
        var c = chips.filter(function (x) { return "d-" + x.getAttribute("data-d") === e.target.id; })[0], row = c && c.parentNode;
        if (!c) return;
        c.classList.toggle("here", e.isIntersecting);
        if (e.isIntersecting && row.scrollWidth > row.clientWidth) row.scrollLeft = c.offsetLeft - row.offsetLeft - (row.clientWidth - c.offsetWidth) / 2;
      });
    }, { rootMargin: "-30% 0px -65% 0px" });
    all("main section.dom").forEach(function (d) { here.observe(d); });
  }

  body.classList.add("js");
  paint();
  if (some(parse(location.hash))) sync({ still: true });
})();
