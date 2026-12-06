// First-party visit tracker. Sends pageviews and outbound-link clicks to
// the Worker in /analytics, and routes links to files (the resume PDF)
// through it so every fetch of them is counted, including right-click
// saves. No third parties; one random visitor ID in localStorage.
//
// To exclude your own visits on a device, open any page once with
// ?notrack=1 (undo with ?notrack=0).
(function () {
  // URL of the deployed collector Worker, no trailing slash.
  // Tracking stays off while this is empty.
  var ENDPOINT = "https://site-api.marcoscarlata.workers.dev";

  var FILE_EXT = /\.(pdf|zip|docx?|xlsx?|pptx?|csv)$/i;

  var params = new URLSearchParams(location.search);
  try {
    if (params.get("notrack") === "1") localStorage.setItem("notrack", "1");
    if (params.get("notrack") === "0") localStorage.removeItem("notrack");
    if (localStorage.getItem("notrack")) return;
  } catch (e) {
    // Storage blocked: carry on without the opt-out.
  }

  var host = location.hostname;
  if (!ENDPOINT || !/^https?:$/.test(location.protocol)) return;
  if (!host || host === "localhost" || host === "127.0.0.1") return;
  if (navigator.webdriver) return;

  // A random ID kept in this browser's storage, so a returning visitor is
  // recognised across days and networks. It carries no personal data.
  function visitorId() {
    try {
      var id = localStorage.getItem("vid");
      if (!id) {
        var bytes = crypto.getRandomValues(new Uint8Array(16));
        id = Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
        localStorage.setItem("vid", id);
      }
      return id;
    } catch (e) {
      return ""; // storage blocked: the Worker falls back to a network-based ID
    }
  }

  function send(type, target) {
    var body = JSON.stringify({
      t: type,
      p: location.pathname,
      x: target || "",
      r: document.referrer || "",
      s: params.get("utm_source") || params.get("ref") || "",
      w: window.innerWidth || 0,
      v: visitorId(),
    });
    var url = ENDPOINT + "/api/sync";
    // sendBeacon survives the page unloading, which is exactly when
    // click-away events fire.
    if (navigator.sendBeacon && navigator.sendBeacon(url, body)) return;
    fetch(url, { method: "POST", body: body, keepalive: true, mode: "no-cors" }).catch(function () {});
  }

  var apiHost = new URL(ENDPOINT).hostname;

  // Point a link to one of the site's files at the Worker instead, which
  // serves the same file and records the fetch. Left untouched when this
  // script does not run, so the plain link always still works.
  function routeFileLink(link) {
    var url;
    try {
      url = new URL(link.href, location.href);
    } catch (e) {
      return;
    }
    if (url.hostname !== host || !FILE_EXT.test(url.pathname)) return;
    link.href =
      ENDPOINT + "/f" + url.pathname +
      "?v=" + visitorId() +
      "&p=" + encodeURIComponent(location.pathname) +
      (link.hasAttribute("download") ? "&d=1" : "");
  }

  // Links added after load (rendered markdown, injected nav) are caught
  // just before they are used: on press, right-click or keyboard focus.
  function onLinkTouched(event) {
    var link = event.target.closest && event.target.closest("a[href]");
    if (link) routeFileLink(link);
  }

  function onClick(event) {
    if (event.type === "auxclick" && event.button !== 1) return;
    var link = event.target.closest && event.target.closest("a[href]");
    if (!link) return;

    var url;
    try {
      url = new URL(link.href, location.href);
    } catch (e) {
      return;
    }
    if (!/^https?:$/.test(url.protocol)) return;

    // File links go through the Worker, which records them itself.
    if (url.hostname === host || url.hostname === apiHost) return;
    send("outbound", url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, ""));
  }

  send("pageview");
  document.querySelectorAll("a[href]").forEach(routeFileLink);
  document.addEventListener("pointerdown", onLinkTouched, true);
  document.addEventListener("contextmenu", onLinkTouched, true);
  document.addEventListener("focusin", onLinkTouched, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);
})();
