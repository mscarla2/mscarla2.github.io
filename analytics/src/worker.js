// Collector and dashboard for the site's first-party analytics.
//
//   POST /collect     visit events from javascript/analytics.js (public)
//   GET  /api/stats   aggregated numbers (needs the ADMIN_KEY secret)
//   GET  /            dashboard page (data loads only with the key)

import DASHBOARD from "./dashboard.html";
// Bundled as text and served from this Worker, so the dashboard (which holds
// the key in the browser) never runs a script from a third-party CDN.
import CHART_JS from "chart.js/dist/chart.umd.min.js";

// The dashboard may only load scripts and data from this Worker itself.
const DASHBOARD_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const EVENT_TYPES = new Set(["pageview", "outbound", "file_view", "download"]);
const BOT_UA =
  /bot|crawl|spider|slurp|headless|lighthouse|preview|monitor|scan|curl|wget|python|node-fetch|axios|go-http/i;
const MAX_BODY = 2048;
const MAX_RANGE_DAYS = 366;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (!env.ADMIN_KEY) return text("ADMIN_KEY secret is not set", 500);
      if (url.pathname === "/collect") return await collect(request, env);
      if (url.pathname === "/api/stats") return await stats(request, env, url);
      if (url.pathname === "/") {
        return new Response(DASHBOARD, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "x-robots-tag": "noindex",
            "content-security-policy": DASHBOARD_CSP,
            "referrer-policy": "no-referrer",
            "x-content-type-options": "nosniff",
          },
        });
      }
      if (url.pathname === "/chart.js") {
        return new Response(CHART_JS, {
          headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=86400" },
        });
      }
      return text("Not found", 404);
    } catch (err) {
      console.error(err);
      return text("Server error", 500);
    }
  },
};

// ---------------------------------------------------------------- collect

async function collect(request, env) {
  const allowed = allowedHosts(env);
  const origin = request.headers.get("Origin") || "";
  if (!allowed.has(hostOf(origin))) return text("Forbidden", 403);

  const cors = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
  if (request.method !== "POST") return text("Method not allowed", 405, cors);

  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (await rateLimited(env, ip)) return text("Too many requests", 429, cors);

  const ua = request.headers.get("User-Agent") || "";
  if (!ua || BOT_UA.test(ua)) return new Response(null, { status: 204, headers: cors });

  const raw = await request.text();
  if (raw.length > MAX_BODY) return text("Too large", 413, cors);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return text("Bad request", 400, cors);
  }

  const type = body.t;
  const path = normalizePath(clean(body.p, 200));
  if (!EVENT_TYPES.has(type) || !path) return text("Bad request", 400, cors);

  // Only an external site counts as a referrer; moving between our own
  // pages is not a traffic source.
  let referrer = hostOf(clean(body.r, 500)).replace(/^www\./, "");
  if (!referrer || allowed.has(referrer) || allowed.has("www." + referrer)) referrer = null;

  const cf = request.cf || {};
  const now = new Date();
  // The raw IP is never stored. Visitors are recognised by the random ID
  // their browser sends; when storage is blocked there, fall back to a hash
  // of network + browser, which holds only while both stay the same.
  const visitor = /^[a-f0-9]{32}$/.test(body.v)
    ? body.v
    : (await sha256(`${env.ADMIN_KEY}|${ip}|${ua}`)).slice(0, 32);
  // Anyone can invent visitor IDs, so also keep a daily-rotating hash of
  // the sender's IP: a flood of fake visits shares one and can be deleted.
  const ipHash = (await sha256(`${env.ADMIN_KEY}|${now.toISOString().slice(0, 10)}|${ip}`)).slice(0, 16);

  await env.DB.prepare(
    `INSERT INTO events (ts, type, path, target, referrer, source, country, region, city, device, visitor, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      Math.floor(now.getTime() / 1000),
      type,
      path,
      type === "pageview" ? null : clean(body.x, 300) || null,
      referrer,
      clean(body.s, 60).toLowerCase() || null,
      cf.country || null,
      cf.region || null,
      cf.city || null,
      deviceOf(ua, Number(body.w) || 0),
      visitor,
      ipHash
    )
    .run();

  return new Response(null, { status: 204, headers: cors });
}

// ------------------------------------------------------------------ stats

async function stats(request, env, url) {
  // Also slows down guessing the key.
  if (await rateLimited(env, request.headers.get("CF-Connecting-IP") || "")) {
    return json({ error: "too many requests" }, 429);
  }
  const auth = request.headers.get("Authorization") || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if ((await sha256(given)) !== (await sha256(env.ADMIN_KEY))) {
    return json({ error: "unauthorized" }, 401);
  }

  const days = clamp(parseInt(url.searchParams.get("days"), 10) || 30, 1, MAX_RANGE_DAYS);
  // Viewer's UTC offset in minutes, so "a day" means their local day.
  const offset = clamp(parseInt(url.searchParams.get("tz"), 10) || 0, -840, 840) * 60;
  const now = Math.floor(Date.now() / 1000);
  const todayStart = Math.floor((now + offset) / 86400) * 86400 - offset;
  const since = todayStart - (days - 1) * 86400;

  const db = env.DB;
  const [totals, series, pages, referrers, locations, clicks, recent, returning, profiles] = await db.batch([
    db
      .prepare(
        `SELECT
           SUM(type = 'pageview') AS pageviews,
           COUNT(DISTINCT CASE WHEN type = 'pageview' THEN visitor END) AS visitors,
           SUM(type = 'file_view') AS file_views,
           SUM(type = 'download') AS downloads,
           SUM(type = 'outbound') AS outbound
         FROM events WHERE ts >= ?`
      )
      .bind(since),
    db
      .prepare(
        `SELECT date(ts + ?, 'unixepoch') AS day, COUNT(*) AS pageviews, COUNT(DISTINCT visitor) AS visitors
         FROM events WHERE ts >= ? AND type = 'pageview' GROUP BY day ORDER BY day`
      )
      .bind(offset, since),
    db
      .prepare(
        `SELECT path AS name, COUNT(*) AS pageviews, COUNT(DISTINCT visitor) AS visitors
         FROM events WHERE ts >= ? AND type = 'pageview'
         GROUP BY path ORDER BY pageviews DESC LIMIT 25`
      )
      .bind(since),
    // One source per visitor: whatever external referrer or ?ref= tag they
    // arrived with; visitors with neither are direct.
    db
      .prepare(
        `SELECT COALESCE(src, '') AS name, COUNT(*) AS visitors FROM (
           SELECT visitor, MAX(COALESCE(source, referrer)) AS src
           FROM events WHERE ts >= ? AND type = 'pageview' GROUP BY visitor
         ) GROUP BY name ORDER BY visitors DESC LIMIT 25`
      )
      .bind(since),
    db
      .prepare(
        `SELECT country, region, city, COUNT(DISTINCT visitor) AS visitors
         FROM events WHERE ts >= ? AND type = 'pageview'
         GROUP BY country, region, city ORDER BY visitors DESC LIMIT 25`
      )
      .bind(since),
    db
      .prepare(
        `SELECT type, target AS name, COUNT(*) AS clicks, COUNT(DISTINCT visitor) AS visitors
         FROM events WHERE ts >= ? AND type != 'pageview'
         GROUP BY type, target ORDER BY clicks DESC LIMIT 25`
      )
      .bind(since),
    db
      .prepare(
        `SELECT ts, type, path, target, referrer, source, country, region, city, device, visitor, ip_hash
         FROM events WHERE ts >= ? ORDER BY ts DESC LIMIT 600`
      )
      .bind(since),
    // Returning: active in this range and seen on more than one day, ever.
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM (
           SELECT visitor FROM events WHERE type = 'pageview' GROUP BY visitor
           HAVING MAX(ts) >= ? AND COUNT(DISTINCT date(ts + ?, 'unixepoch')) > 1
         )`
      )
      .bind(since, offset),
    // All-time history for the visitors in the recent feed.
    db
      .prepare(
        `SELECT visitor, MIN(ts) AS first_seen, COUNT(DISTINCT date(ts + ?, 'unixepoch')) AS days_seen,
                SUM(type = 'pageview') AS pageviews
         FROM events
         WHERE visitor IN (SELECT visitor FROM (SELECT visitor, ts FROM events WHERE ts >= ? ORDER BY ts DESC LIMIT 600))
         GROUP BY visitor`
      )
      .bind(offset, since),
  ]);

  return json({
    days,
    since,
    offset,
    totals: { ...(totals.results[0] || {}), returning: returning.results[0]?.n || 0 },
    profiles: profiles.results,
    series: series.results,
    pages: pages.results,
    referrers: referrers.results,
    locations: locations.results,
    clicks: clicks.results,
    recent: recent.results,
  });
}

// ---------------------------------------------------------------- helpers

// Approximate per-IP cap (counted per Cloudflare location). Skipped if the
// LIMITER binding is missing from wrangler.toml.
async function rateLimited(env, ip) {
  if (!env.LIMITER) return false;
  const { success } = await env.LIMITER.limit({ key: ip || "unknown" });
  return !success;
}

function allowedHosts(env) {
  return new Set(
    String(env.ALLOWED_HOSTS || "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
}

function hostOf(value) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function clean(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}

// "/index.html" and "/" are the same page.
function normalizePath(path) {
  if (!path.startsWith("/")) return "";
  return path.replace(/\/index\.html$/, "/");
}

function deviceOf(ua, width) {
  if (/ipad|tablet/i.test(ua)) return "tablet";
  if (/mobi|iphone|android/i.test(ua)) return "mobile";
  if (width && width < 600) return "mobile";
  return "desktop";
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function text(message, status, headers = {}) {
  return new Response(message, { status, headers });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
