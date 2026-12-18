// bipixie-source: files 26cf93244c9d
/* BI Pixie page script for a published Fabric app (REQ-FABRIC-APPS-PIXIES, #6979).
   Records an app's activity as the event types report Pixies send (D-40, D-41):
   - a page opening: one Page and one Sense for the page, as a report page sends.
     The Page carries the page's own title, the document title the app sets,
     trimmed and cut to 200 characters (D-72, #12633). Single-page apps set it
     a moment after the route changes, so it is read again a second later. A
     title holding an address is never kept;
   - a click on a visual: VizClick, with the visual and the label shown on what
     was clicked, cut to 20 characters, as a report records a selected value;
   - visuals drawing again after a click or a choice: one Sense, a recalculation;
   - a choice in a dropdown, checkbox or option list: Slicer, with the control's
     label and the chosen option. Nothing a person types is ever read;
   - a link followed: Link, without its query or fragment, named by the name
     shown on it, cut to 20 characters, as a report names a link;
   - a button or menu item pressed outside any visual: Bookmark, the event a
     report's bookmark button sends, keyed on the label shown on it, cut to 20
     characters (Gil, 2026-11-21). The dashboard calls it a button click;
   - a detail page opened with an id in the app's route: Drillthru, with the id
     cut to 20 characters, then the page's Page and Sense. The address's query
     string and any fragment that is not a route are never read;
   - the query text a visual sends, without its text values: Query, for field
     lineage only. No data a query returns is read.
   Each batch carries the reader's sign-in name; the usage function keeps it only
   when the account identifies viewers by email address. Sends batches of up to
   50 events, or every 5 seconds, to the app's own BI Pixie usage function. Fails
   quietly: nothing here may break the app or show anything to the person using it. */
(function () {
  "use strict";
  if (window.__bipixiePixies) { return; }
  window.__bipixiePixies = true;

  var FN = "bipixieUsage", MAX = 50, EVERY = 5000, TEXT = 4000, VALUE = 20, REDRAW_MS = 3000;
  var TITLE = 200, TITLE_MS = 1000;
  var NAMED = "[data-bipixie-visual],[data-visual-id]", DRAWN = "svg,canvas";
  var ARIA_CHOICE = "[role=option],[role=radio],[role=checkbox],[role=switch],"
    + "[role=menuitemradio],[role=menuitemcheckbox]";
  // A menu's items are buttons too: Export, then CSV, is a press on "CSV".
  var BUTTON = "button,[role=button],[role=menuitem]";
  // An input drawn as a button: its label is the app's own text, never typed.
  var INPUT_BUTTON = "input[type=button],input[type=submit],input[type=reset]";
  // A button that only opens a dropdown or a menu: the choice made in it is
  // what is recorded, as a Slicer, never the opening.
  var OPENER = "[role=combobox],[aria-haspopup]:not([aria-haspopup=false])";
  var ARIA_GROUP = "[role=listbox],[role=radiogroup],[role=group],[role=menu],[role=combobox],fieldset";
  // Never a source of a recorded value: anything a person types into.
  var TYPED = "input,select,textarea,option,label,[contenteditable],[contenteditable=true]";
  // Element ids a framework generates afresh on every mount, never a stable key.
  var GENERATED_ID = /^:|[:«»]|\d{3,}$|^(fluent|radix|mui|headlessui|react-aria|rc_|downshift)/i;
  var queue = [], cfg = null, cfgTried = false, page = "", value = "", pageIndex = 0, armedUntil = 0;
  // The app's own field names, written beside this script at Add or Update
  // Pixies (D-101): the name a chart shows for a field, lowercased, to its
  // Table[Column]. Read once; without it a click records no field.
  var FIELDS = {}, SELF = (document.currentScript && document.currentScript.src) || "";
  var FIELD_RE = /^[^\[\]\t\r\n]{1,128}\[[^\[\]\t\r\n]{1,128}\]$/;
  var lastChoice = { key: "", at: 0 };
  var realFetch = window.fetch ? window.fetch.bind(window) : null;

  function quiet(fn) { return function () { try { return fn.apply(this, arguments); } catch (e) { return undefined; } }; }

  function session() {
    try { var s = JSON.parse(localStorage.getItem("authSession") || "null"); return s && s.accessToken ? s : null; }
    catch (e) { return null; }
  }

  function config() {
    if (cfg || cfgTried || !realFetch) { return Promise.resolve(cfg); }
    cfgTried = true;
    return realFetch("/rayfin.config.json").then(function (r) {
      var ct = (r.headers.get("content-type") || "").toLowerCase();
      return r.ok && ct.indexOf("html") < 0 ? r.json() : null;
    }).then(function (c) {
      if (c && c.apiUrl && c.publishableKey) { cfg = c; } else { cfgTried = false; }
      return cfg;
    }).catch(function () { cfgTried = false; return null; });
  }

  function push(evt) {
    evt.p = page;
    evt.i = String(pageIndex);
    queue.push(evt);
    if (queue.length >= MAX) { send(false); }
  }

  // Who is reading, from the app's own sign-in (D-12). Sent with every batch;
  // the usage function alone decides, from the account's identity setting,
  // whether it is written, and never this page.
  function reader(sess) {
    var u = sess && sess.user;
    return u && typeof u.email === "string" ? u.email.slice(0, 256) : "";
  }

  // The reader's Entra object id, for the per-person anonymous id the usage
  // function keys when the account does not collect names (S5).
  function readerId(sess) {
    var u = sess && sess.user;
    return u && typeof u.id === "string" ? u.id.slice(0, 64) : "";
  }

  function send(leaving) {
    if (!queue.length || !realFetch) { return; }
    var sess = session();
    if (!sess) { return; }
    config().then(function (c) {
      if (!c) { return; }
      var batch = queue.splice(0, MAX);
      var base = String(c.apiUrl).replace(/\/+$/, "");
      var moniker = c.itemId || (base.match(/[0-9a-f-]{36}/gi) || []).pop() || "";
      realFetch(base + "/functions/" + FN + "/invoke", {
        method: "POST",
        keepalive: !!leaving,
        headers: {
          "Content-Type": "application/json",
          "X-Publishable-Key": c.publishableKey,
          "x-ms-workload-resource-moniker": moniker,
          "Authorization": "Bearer " + sess.accessToken
        },
        body: JSON.stringify({ batch: JSON.stringify({ ua: navigator.userAgent, r: reader(sess), o: readerId(sess), events: batch }) })
      }).catch(function () { /* quiet */ });
    }).catch(function () { /* quiet */ });
  }

  // A visual's id is 20 hexadecimal characters, the length of a report visual's
  // id, which is what Clicks by Visual keys on (D-41). The same element id always
  // gives the same 20 characters.
  function h32(s, seed) {
    var h = (seed ^ s.length) >>> 0;
    for (var k = 0; k < s.length; k++) {
      h = Math.imul(h ^ s.charCodeAt(k), 2654435761);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ("00000000" + ((h ^ (h >>> 16)) >>> 0).toString(16)).slice(-8);
  }

  function id20(s) { return (h32(s, 1) + h32(s, 2) + h32(s, 3)).slice(0, 20); }

  function squash(s) { return String(s || "").replace(/\s+/g, " ").trim(); }

  function label(el) {
    return squash(el.getAttribute("data-bipixie-visual") || el.getAttribute("aria-label")
      || el.getAttribute("title") || el.getAttribute("data-visual-name") || "").slice(0, 200);
  }

  // What a visual is keyed on, most stable first: the id the app gives it, its
  // name, an element id the app chose, and only then its place among the
  // charts of its kind on the page. One visual keeps one id across redraws.
  function rawId(el) {
    var tag = el.tagName.toLowerCase();
    var given = el.getAttribute("data-visual-id") || el.getAttribute("data-bipixie-visual");
    if (given) { return given; }
    var named = label(el);
    if (named) { return tag + ":" + named; }
    if (el.id && !GENERATED_ID.test(el.id)) { return "#" + el.id; }
    var all = document.querySelectorAll(tag), k = 0, n = 0;
    for (; k < all.length && all[k] !== el; k++) { if (isChart(all[k])) { n++; } }
    return tag + "-" + n;
  }

  function described(el, type) {
    return { id: id20(rawId(el)), name: label(el), type: type || el.getAttribute("data-visual-type") || el.tagName.toLowerCase() };
  }

  function size(el, name) {
    var v = parseFloat(el.getAttribute(name) || "");
    return isNaN(v) ? 0 : v;
  }

  // A drawn element is a chart when it is chart-sized, so an icon, a chevron
  // or a close button is never a visual.
  function isChart(el) {
    if (el.matches && el.matches(NAMED)) { return true; }
    var r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    var w = r && r.width ? r.width : size(el, "width"), h = r && r.height ? r.height : size(el, "height");
    return w >= 80 && h >= 40;
  }

  function visualElement(node) {
    var el = node && node.nodeType === 1 ? node : node && node.parentElement;
    if (!el || !el.closest) { return null; }
    var named = el.closest(NAMED);
    if (named) { return named; }
    for (var hit = el.closest(DRAWN); hit; hit = hit.parentElement ? hit.parentElement.closest(DRAWN) : null) {
      if (isChart(hit)) { return hit; }
    }
    return null;
  }

  function visualOf(node) {
    var hit = visualElement(node);
    return hit ? described(hit) : null;
  }

  // The label shown on what was clicked: the innermost element, up to the
  // visual, that carries an accessible name, a title, or text of its own.
  function shownLabel(target, stop) {
    for (var el = target; el && el.nodeType === 1; el = el.parentElement) {
      var own = el.getAttribute("aria-label") || el.getAttribute("title");
      if (!own && el.firstElementChild && el.firstElementChild.tagName.toLowerCase() === "title") {
        own = el.firstElementChild.textContent;
      }
      if (!own && !el.firstElementChild) { own = el.textContent; }
      own = squash(own);
      if (own) { return own.slice(0, VALUE); }
      if (el === stop) { break; }
    }
    return "";
  }

  // A chart mark's accessible label names what it shows, as "<title>:
  // <value>; <title>: <value>" (Vega-Lite's description, which Rayfin charts
  // carry on every mark). The first pair is the field clicked and its value.
  function markOf(target, stop) {
    for (var el = target; el && el.nodeType === 1; el = el.parentElement) {
      var m = /^\s*([^:;]{1,128}):\s*([^;]{0,400})/.exec(el.getAttribute("aria-label") || "");
      if (m && squash(m[1]) && squash(m[2])) { return { title: squash(m[1]), value: squash(m[2]) }; }
      if (el === stop) { break; }
    }
    return null;
  }

  function fieldFor(title) {
    var f = FIELDS[squash(title).toLowerCase()];
    return typeof f === "string" && FIELD_RE.test(f) ? f : undefined;
  }

  // A chart a keyboard user entered: its options sit in the chart's own group,
  // beside the drawn chart, and are a click on it rather than a dropdown.
  function chartOfChoice(choice) {
    var host = choice.closest("[role=group]");
    var drawn = host && host.querySelectorAll ? host.querySelectorAll(DRAWN) : [];
    for (var k = 0; k < drawn.length; k++) { if (isChart(drawn[k])) { return drawn[k]; } }
    return null;
  }

  function textOf(el) {
    return squash(el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent);
  }

  function labelledBy(el) {
    var ids = (el.getAttribute("aria-labelledby") || "").split(/\s+/), out = [];
    for (var k = 0; k < ids.length; k++) {
      var ref = ids[k] && document.getElementById(ids[k]);
      if (ref) { out.push(squash(ref.textContent)); }
    }
    return out.join(" ");
  }

  // A control's own label: its accessible name, its <label>, or the text beside it.
  function ownLabel(el) {
    var named = squash(el.getAttribute("aria-label")) || labelledBy(el);
    if (named) { return named; }
    if (el.id) {
      var lab = document.querySelector("label[for=\"" + (window.CSS && CSS.escape ? CSS.escape(el.id) : el.id) + "\"]");
      if (lab) { return squash(lab.textContent); }
    }
    var wrap = el.closest ? el.closest("label") : null;
    if (wrap) {
      // The label's own words, without the options of a control inside it.
      var copy = wrap.cloneNode(true), inner = copy.querySelectorAll("select,input,textarea,option");
      for (var k = 0; k < inner.length; k++) { inner[k].parentNode.removeChild(inner[k]); }
      return squash(copy.textContent);
    }
    return squash(el.getAttribute("title") || el.getAttribute("name") || "");
  }

  // The label of the group a checkbox, radio button or option belongs to.
  function groupLabel(el) {
    var group = el.parentElement && el.parentElement.closest ? el.parentElement.closest(ARIA_GROUP) : null;
    if (!group) { return ""; }
    if (group.tagName.toLowerCase() === "fieldset") {
      var legend = group.querySelector("legend");
      if (legend) { return squash(legend.textContent); }
    }
    return squash(group.getAttribute("aria-label")) || labelledBy(group);
  }

  // A control is keyed on its label, so the same dropdown is one visual however
  // often the app mounts it. A choice reported twice in a moment (a styled
  // dropdown that also updates a hidden native one) is recorded once.
  function slicer(el, control, option, count) {
    var name = (control || option || "").slice(0, 200);
    var value = String(option || "").slice(0, VALUE);
    var key = name + "\n" + value + "\n" + count, now = Date.now();
    if (lastChoice.key === key && now - lastChoice.at < 500) { return; }
    lastChoice = { key: key, at: now };
    push({ e: "Slicer", v: { id: id20("slicer:" + (name || rawId(el))), name: name, type: "slicer" },
      c: name, s: value, n: count, f: fieldFor(name) });
    armedUntil = now + REDRAW_MS;
  }

  // Native controls report the choice after it is made, on change. A text box
  // never reaches here: only a dropdown, a checkbox or a radio button does. A
  // control hidden from assistive technology is a styled dropdown's hidden
  // twin; the visible one has already reported the choice.
  var onChange = quiet(function (ev) {
    var el = ev.target;
    if (!el || !el.tagName || (el.closest && el.closest("[aria-hidden=true]"))) { return; }
    var tag = el.tagName.toLowerCase(), type = String(el.type || "").toLowerCase();
    if (tag === "select") {
      var picked = el.selectedOptions ? Array.prototype.slice.call(el.selectedOptions) : [];
      var names = [];
      for (var k = 0; k < picked.length; k++) { names.push(squash(picked[k].textContent)); }
      slicer(el, ownLabel(el), names.join(", "), picked.length);
    } else if (tag === "input" && (type === "checkbox" || type === "radio")) {
      var own = ownLabel(el);
      slicer(el, groupLabel(el) || own, own, el.checked ? 1 : 0);
    }
  });

  function linkTarget(a) {
    var href = a.getAttribute("href") || "";
    if (!href || href.charAt(0) === "#" || /^javascript:/i.test(href)) { return ""; }
    try {
      var u = new URL(href, location.href);
      if (!/^https?:$/.test(u.protocol)) { return ""; }
      return ((u.origin === location.origin ? "" : u.origin) + route(u.pathname).page).slice(0, TEXT);
    } catch (e) { return ""; }
  }

  // A link outside any visual is named as a report names a link it records: by
  // the name shown on it, cut to 20 characters (Gil, 2026-11-21, "Yes, record
  // the name"). It is keyed on that name, so each link on a page is its own row
  // however the app builds it, and on where it goes when it shows no name. A
  // name holding an address (a person's, say) is not kept.
  function linkVisual(a, to) {
    var given = a.getAttribute("data-visual-id") || a.getAttribute("data-bipixie-visual");
    var shown = squash(labelledBy(a) || textOf(a)).slice(0, VALUE);
    if (shown.indexOf("@") >= 0) { shown = ""; }
    return { id: id20(given || (shown ? "link:" + shown : "link-to:" + to)), name: shown, type: "link" };
  }

  var onClick = quiet(function (ev) {
    var t = ev.target && ev.target.nodeType === 1 ? ev.target : ev.target && ev.target.parentElement;
    if (!t || !t.closest) { return; }
    var input = t.closest(INPUT_BUTTON);
    if (input) {
      if (!visualElement(input)) { pressed(input, input.getAttribute("aria-label") || input.value); }
      return;
    }
    if (t.closest(TYPED)) { return; } // native controls report through onChange
    var choice = t.closest(ARIA_CHOICE);
    var chart = choice && choice.getAttribute("role") === "option" ? chartOfChoice(choice) : null;
    if (chart) {
      chartClick(choice, chart);
      return;
    }
    if (choice) {
      var role = choice.getAttribute("role");
      var toggles = role === "checkbox" || role === "switch" || role === "menuitemcheckbox";
      setTimeout(quiet(function () {
        var own = ownLabel(choice) || textOf(choice);
        var on = toggles ? (choice.getAttribute("aria-checked") === "true" ? 1 : 0) : 1;
        slicer(choice, groupLabel(choice) || own, own, on);
      }), 0);
      return;
    }
    var a = t.closest("a[href]");
    if (a) {
      var to = linkTarget(a);
      if (to) {
        var hit = visualElement(a);
        push({ e: "Link", v: hit ? described(hit) : linkVisual(a, to), l: to });
      }
      return;
    }
    var visual = visualElement(t);
    if (visual) {
      chartClick(t, visual);
      return;
    }
    var button = t.closest(BUTTON);
    if (button && !button.matches(OPENER)) { pressed(button, labelledBy(button) || textOf(button)); }
  });

  // A click on a chart: the mark's value, and its field when the app's own
  // field names know the mark's title (D-101); else the label shown, as before.
  function chartClick(target, visual) {
    var mark = markOf(target, visual);
    push({ e: "VizClick", v: described(visual), s: (mark ? mark.value : shownLabel(target, visual)).slice(0, VALUE),
      n: 1, f: mark ? fieldFor(mark.title) : undefined });
    armedUntil = Date.now() + REDRAW_MS;
  }

  // A button outside any visual is what a bookmark button is in a report (Gil,
  // 2026-11-21): Bookmark, with the label shown on it cut to 20 characters. A
  // button inside a chart is part of the chart, recorded as a click on it. A
  // button is keyed on that label, so each button on a page is its own row
  // however the app builds it, and two buttons that read the same are one. A
  // disabled button, one with no label, and one whose label holds an address
  // (a chip echoing what a person typed) record nothing.
  function pressed(button, text) {
    if (button.disabled || button.getAttribute("aria-disabled") === "true") { return; }
    var shown = squash(text).slice(0, VALUE);
    if (!shown || shown.indexOf("@") >= 0) { return; }
    var given = button.getAttribute("data-visual-id") || button.getAttribute("data-bipixie-visual");
    push({ e: "Bookmark", v: { id: id20(given || "button:" + shown), name: shown, type: "button" }, b: shown });
    armedUntil = Date.now() + REDRAW_MS;
  }

  // One recalculation per interaction: the first time visuals draw again after
  // a click or a choice, and never for the drawing that opens a page.
  function touchesVisual(node) {
    if (!node || node.nodeType !== 1) { return false; }
    if (visualElement(node)) { return true; }
    var inside = node.querySelectorAll ? node.querySelectorAll(NAMED + "," + DRAWN) : [];
    for (var k = 0; k < inside.length; k++) { if (isChart(inside[k])) { return true; } }
    return false;
  }

  var onMutations = quiet(function (list) {
    if (!armedUntil) { return; }
    if (Date.now() > armedUntil) { armedUntil = 0; return; }
    for (var n = 0; n < list.length; n++) {
      var m = list[n];
      var hit = m.type === "attributes" ? touchesVisual(m.target) : false;
      for (var k = 0; !hit && k < m.addedNodes.length; k++) { hit = touchesVisual(m.addedNodes[k]); }
      if (hit) { armedUntil = 0; push({ e: "Sense" }); return; }
    }
  });

  // A page is its route: the path, and a fragment only when it is a route
  // ("#/..." or "#!/..."). No query string and no other fragment is ever read,
  // since that is where a sign-in code, a token or a search a person typed
  // sits. A number, a GUID or a long hexadecimal id in the route is a
  // drill-through value (D-40), and the page is the same page whatever the
  // value. A segment that could name a person or carry typed text (an address,
  // an encoded character, a space, or anything long) is set aside unread.
  function route(raw) {
    var found = "";
    var hash = raw.indexOf("#");
    var path = hash < 0 ? raw : raw.slice(0, hash), frag = hash < 0 ? "" : raw.slice(hash);
    if (!/^#!?\//.test(frag)) { frag = ""; }
    frag = frag.split("?")[0].split("&")[0];
    var parts = (path.split("?")[0] + frag).split("/");
    for (var k = 0; k < parts.length; k++) {
      var seg = parts[k];
      if (/^\d+$/.test(seg) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg)
          || /^[0-9a-f]{24,64}$/i.test(seg)) {
        if (!found) { found = seg; }
        parts[k] = ":id";
      } else if (seg.length > 40 || /[@%\s=;,+]/.test(seg)) {
        parts[k] = ":value";
      }
    }
    return { page: parts.join("/").slice(0, 400), value: found.slice(0, VALUE) };
  }

  // The page's own title (D-72, #12633): the document title the app sets.
  // An address in it (an app that titles a page with the reader's name) is
  // never kept, as a link's or a button's name is not.
  function pageTitle() {
    var t = squash(document.title).slice(0, TITLE);
    return t.indexOf("@") >= 0 ? "" : t;
  }

  var pageView = quiet(function () {
    var where = route(location.pathname + location.hash);
    if (where.page === page && where.value === value && pageIndex) { return; }
    page = where.page;
    value = where.value;
    pageIndex++;
    armedUntil = 0;
    if (where.value) { push({ e: "Drillthru", s: where.value, n: 1 }); }
    var opened = { e: "Page", t: pageTitle() }, at = pageIndex;
    push(opened);
    push({ e: "Sense" });
    // The title an app sets once the new route has drawn, read while the Page
    // event still waits to be sent and the reader is still on that page.
    // A later read that finds no usable title keeps the first one.
    setTimeout(quiet(function () {
      var later = at === pageIndex ? pageTitle() : "";
      if (later) { opened.t = later; }
    }), TITLE_MS);
  });

  // A query keeps the fields it names and loses every text value in it, which
  // is where a value a person typed into a search box lands. In DAX a text
  // value is in double quotes (single quotes name a table); in SQL it is in
  // single quotes (double quotes name a column).
  function withoutLiterals(q) {
    var dax = /\b(EVALUATE|DEFINE)\b/i.test(q) || /'[^']*'\[|\w\[[^\]]+\]/.test(q);
    return dax ? q.replace(/"(?:[^"]|"")*"/g, "\"\"") : q.replace(/'(?:[^']|'')*'/g, "''");
  }

  function queryText(body) {
    if (typeof body !== "string" || body.charAt(0) !== "{") { return ""; }
    try {
      var b = JSON.parse(body);
      // A Rayfin connector sends { operation, input: { query } } (#14637).
      var input = b && b.input && typeof b.input === "object" ? b.input : null;
      var q = b && (b.query || b.sql || b.dax || b.statement || (b.queries && b.queries[0] && b.queries[0].query)
        || (input && (input.query || input.sql || input.dax)));
      return typeof q === "string" ? withoutLiterals(q).slice(0, TEXT) : "";
    } catch (e) { return ""; }
  }

  // The query a visual sends goes through the app's own client to its API.
  // Only the request's query text is read; the response is never touched.
  if (realFetch) {
    window.fetch = function (input, init) {
      try {
        var url = typeof input === "string" ? input : (input && input.url) || "";
        if (cfg && url.indexOf(String(cfg.apiUrl).replace(/\/+$/, "")) === 0
            && url.indexOf("/functions/" + FN + "/") < 0) {
          var q = queryText(init && init.body);
          if (q) { push({ e: "Query", q: q, v: visualOf(document.activeElement) || undefined }); }
        }
      } catch (e) { /* quiet */ }
      return realFetch(input, init);
    };
  }

  // The field names come from this script's own folder in the published app.
  var loadFields = quiet(function () {
    if (!realFetch || !SELF) { return; }
    realFetch(new URL("bipixie-fields.json", SELF).href, { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && typeof j === "object" && !Array.isArray(j)) { FIELDS = j; } })
      .catch(function () { /* quiet: clicks record no field */ });
  });

  var start = quiet(function () {
    config();
    loadFields();
    pageView();
    ["pushState", "replaceState"].forEach(function (name) {
      var orig = history[name];
      if (typeof orig !== "function") { return; }
      history[name] = function () { var out = orig.apply(this, arguments); setTimeout(pageView, 0); return out; };
    });
    window.addEventListener("popstate", pageView);
    window.addEventListener("hashchange", pageView);
    document.addEventListener("click", onClick, true);
    document.addEventListener("change", onChange, true);
    if (window.MutationObserver) {
      new MutationObserver(onMutations).observe(document.body, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ["d", "points", "height", "width", "src"]
      });
    }
    setInterval(function () { send(false); }, EVERY);
    window.addEventListener("pagehide", function () { send(true); });
  });

  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); } else { start(); }
})();
