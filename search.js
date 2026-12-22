// Static, same-origin, DOM-only project search with autocomplete for FrontDoor Atlas.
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
    input.focus();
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
