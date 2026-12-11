// The site's event beacon (owner-accounts.md, "Events" and "The selling funnel").
// One script, served as a same-origin hashed file (scripts/emit-static-assets.mjs) and linked in every
// built page's head by scripts/link-event-beacon.mjs, so it ships with the HTML and passes script-src 'self'.
// Nothing here keeps anything in the browser
// (the site measures in the "aggregate" mode): no cookie, no storage.

/** "production" on the production build, "preview" on any other. */
export const EVENT_ENVIRONMENT = process.env.NEXT_PUBLIC_BUILD_ENV === "production" ? "production" : "preview";

/** The selling funnel's delegate, copied unchanged from owner-accounts.md. */
const FUNNEL_DELEGATE = `function installShipsiteFunnel(track) {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  if (window.__shipsiteFunnel) return window.__shipsiteFunnel;
  var MOMENTS = ["wait","limit","result","export","return","page"];
  var TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;
  var VARIANT = /^(?:[a-z0-9][a-z0-9_.-]{0,39}|[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7}(?:,[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7})*)$/;
  var ref = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  var state = { version: "selling-funnel.v1", ref: ref, events: [] };
  window.__shipsiteFunnel = state;
  function own(el) {
    var out = {};
    var moment = el.getAttribute("data-shipsite-moment");
    if (moment && MOMENTS.indexOf(moment) >= 0) out.moment = moment;
    var offer = el.getAttribute("data-shipsite-offer");
    if (offer && TAG.test(offer)) out.offer_id = offer;
    var variant = el.getAttribute("data-shipsite-variant");
    if (variant && variant.length <= 80 && VARIANT.test(variant)) out.variant = variant;
    // The contract's delegate keeps moment, offer and variant. This site also names why the offer is shown
    // (data-shipsite-reason), and the conversion check reads that reason off the recorded paywall_shown event.
    var reason = el.getAttribute("data-shipsite-reason");
    if (reason && TAG.test(reason)) out.reason = reason;
    return out;
  }
  function tagsOf(el) {
    var out = own(el);
    var wall = el.closest("[data-shipsite-paywall]");
    if (wall && wall !== el) { var w = own(wall); for (var key in w) if (!(key in out)) out[key] = w[key]; }
    return out;
  }
  function report(name, props) {
    var body = Object.assign({}, props, { ref: ref });
    state.events.push({ name: name, props: body, at: new Date().toISOString() });
    try { track(name, body); } catch (e) {}
  }
  function decorate(a) {
    if (!a || !a.getAttribute || !a.getAttribute("href")) return;
    try {
      var url = new URL(a.getAttribute("href"), location.href);
      if (url.origin !== location.origin) return;
      var t = tagsOf(a);
      url.searchParams.set("sfr", ref);
      if (t.offer_id) url.searchParams.set("offer", t.offer_id);
      if (t.variant) url.searchParams.set("variant", t.variant);
      if (t.moment) url.searchParams.set("moment", t.moment);
      var next = url.pathname + url.search + url.hash;
      if (a.getAttribute("href") !== next) a.setAttribute("href", next);
    } catch (e) {}
  }
  function shown(el) {
    if (el.closest("[hidden]") || el.closest("[aria-hidden=true]")) return false;
    var r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    var s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity || 1) > 0;
  }
  var showing = new WeakSet();
  function scan() {
    document.querySelectorAll("[data-shipsite-paywall]").forEach(function (el) {
      var now = shown(el);
      if (now && !showing.has(el)) { showing.add(el); report("paywall_shown", tagsOf(el)); }
      else if (!now && showing.has(el)) showing.delete(el);
    });
    document.querySelectorAll("a[data-shipsite-cta]").forEach(decorate);
  }
  document.addEventListener("click", function (event) {
    var el = event.target && event.target.closest ? event.target.closest("[data-shipsite-cta]") : null;
    if (!el) return;
    var a = el.closest("a[href]");
    if (a) decorate(a);
    report("cta_click", tagsOf(el));
  }, true);
  var pending = false;
  function later() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; scan(); });
  }
  new MutationObserver(later).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "style", "open", "data-state", "aria-hidden"] });
  // A card that fades or grows in becomes visible after its last mutation: read it again when the motion ends.
  document.addEventListener("transitionend", later, true);
  document.addEventListener("animationend", later, true);
  window.addEventListener("load", later);
  scan();
  return state;
}`;

/** Task events for the tool: read from [data-capability][data-state], once per page-load attempt. */
const TASK_OBSERVER = `(function () {
  function hex() { return Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return b.toString(16).padStart(2, "0"); }).join(""); }
  var seen = new WeakMap();
  function read(el) {
    var s = el.getAttribute("data-state");
    if (!s) return;
    var attempt = seen.get(el);
    if (s === "working") {
      if (attempt && attempt.running) return;
      // A start after an error or a cancel keeps its attempt and is a retry; a start after a result is a new attempt.
      attempt = attempt || { id: hex() };
      attempt.running = true;
      seen.set(el, attempt);
      var start = { attempt_id: attempt.id, tool: el.getAttribute("data-capability") || "" };
      if (arguments.length > 1 && arguments[1]) start.retry = true;
      window.__shipsiteTrack("tool_start", start);
      window.__shipsiteTrack("task_start", start);
    } else if (s === "success" || s === "result") {
      if (attempt) { attempt.running = false; window.__shipsiteTrack("result", { attempt_id: attempt.id }); window.__shipsiteTrack("task_complete", { attempt_id: attempt.id }); seen.delete(el); }
    } else if (s === "error") {
      if (attempt) { attempt.running = false; window.__shipsiteTrack("task_error", { attempt_id: attempt.id, reason: el.getAttribute("data-error-code") || "error" }); }
    } else if (s === "idle" && attempt) { attempt.running = false; }
  }
  function scan(root) {
    var list;
    try { list = (root || document.documentElement).querySelectorAll("[data-capability][data-state]"); } catch (e) { return; }
    Array.prototype.forEach.call(list, read);
  }
  new MutationObserver(function (m) { m.forEach(function (x) { if (x.type === "attributes") read(x.target); else scan(x.target); }); }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
  // A download of the result (button or link with data-shipsite-export="<format>"), once per click.
  document.addEventListener("click", function (event) {
    var el = event.target && event.target.closest ? event.target.closest("[data-shipsite-export]") : null;
    if (!el) return;
    window.__shipsiteTrack("export", { format: (el.getAttribute("data-shipsite-export") || "").slice(0, 40) });
  }, true);
  scan(document);
})();`;

/**
 * The beacon script. track(name, props) reports to window.__shipsiteEvents and POSTs to /api/_site/events
 * (navigator.sendBeacon with a JSON Blob; fetch keepalive otherwise). The selling funnel's delegate and the
 * task observer are installed here, and the page_view goes out as the page loads.
 * The string is baked at build time; keep it one plain string (emit-static-assets.mjs hashes it).
 */
export const EVENT_BEACON_SCRIPT = `(function () {
  var environment = "${EVENT_ENVIRONMENT}";
  var queue = window.__shipsiteEvents = window.__shipsiteEvents || [];
  function post(name, body) {
    var url = "/api/_site/events";
    var text = JSON.stringify(body);
    if (navigator.sendBeacon) {
      try { if (navigator.sendBeacon(url, new Blob([text], { type: "application/json" }))) return; } catch (e) {}
    }
    try { fetch(url, { method: "POST", body: text, keepalive: true, headers: { "Content-Type": "application/json" } }).then(function (r) { if (r.body) r.body.cancel(); }).catch(function () {}); } catch (e) {}
  }
  function track(name, props) {
    var body = { name: name, path: location.pathname, props: Object.assign({}, props || {}, { environment: environment }) };
    body.at = new Date().toISOString();
    queue.push(body);
    post(name, body);
    // Microsoft Clarity: the event name and the funnel step, so recordings can be found by what the visitor did.
    try { window.clarity?.("event", name); window.clarity?.("set", "funnel_step", name); } catch (e) {}
  }
  window.__shipsiteTrack = track;
  ${FUNNEL_DELEGATE}
  installShipsiteFunnel(track);
  ${TASK_OBSERVER}
  (function () {
    var nav = null;
    try { nav = (performance.getEntriesByType("navigation") || [])[0] || null; } catch (e) {}
    var referrer = document.referrer || "";
    var other = false;
    try { other = referrer ? new URL(referrer).hostname !== location.hostname : true; } catch (e) {}
    var props = { entrance: other && (!nav || nav.type !== "reload"), environment: environment };
    if (other && referrer) { try { props.referrer = new URL(referrer).hostname; } catch (e) {} }
    var utm = new URLSearchParams(location.search).get("utm_source");
    if (utm) props.utm_source = utm.slice(0, 100);
    track("page_view", props);
    // A client-side move to another page (the router changes the URL without a load) is a page_view too, never an entrance.
    var pushed = 0;
    function moved() { if (pushed++ > 0) track("page_view", { entrance: false, environment: environment }); }
    if (history && history.pushState) {
      var original = history.pushState;
      history.pushState = function () { original.apply(this, arguments); moved(); };
      window.addEventListener("popstate", moved);
    }
  })();
})();`;
