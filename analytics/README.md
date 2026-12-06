# Site analytics

First-party visit tracking for marcoscarlata.com. GitHub Pages only serves
static files, so the data is collected by a small Cloudflare Worker and stored
in a Cloudflare D1 (SQLite) database. Both fit in Cloudflare's free tier.

| Piece | File |
|---|---|
| Tracker loaded by every page | `../javascript/page.js` |
| Collector, file route, stats API and dashboard | `src/worker.js`, `src/dashboard.html` |
| Database table | `schema.sql` |

## What is recorded

One row per event: time, event type (`pageview`, `outbound`, `file_view`,
`download`), the page, the click target, the external referrer or
`?ref=` / `?utm_source=` tag, country / region / city (supplied by Cloudflare),
device class, and a visitor hash.

No cookies are set and raw IP addresses are never stored. Each browser gets a
random ID in its `localStorage`, so a returning visitor is recognised across
days and networks until they clear site data or switch browser or device. The
dashboard shows how many visitors are returning and each one's history. A
persistent ID like this generally needs consent from visitors in the EU/UK.

## Files

Links to the files listed in `TRACKED_FILES` (`wrangler.toml`) are routed
through the Worker at `/f/<path>`, which serves the same file from the site and
records the fetch. That covers ordinary clicks, right-click "Save link as",
and anyone opening the Worker link directly. A fetch that did not start on one
of the site's pages shows as "(direct link)" with its referrer. To count
another file, add its path to `TRACKED_FILES` and redeploy.

If the tracker script does not run (opted out, blocked, scripts off), the
links stay pointed at the site's own copy, which always works but is not
counted.

Not visible: who a visitor is, visitors who block the request, fetches of the
site's own copy of a file (for example an old direct link to the PDF), and
saves made from inside the browser's PDF viewer after it has opened.

## Abuse

`/api/sync` and `/f/` are public by necessity, and the `Origin` check only stops other
websites, not scripts. Each IP is capped at 30 requests a minute, bodies at
2 KB, and every field is validated and length-limited. Queries are
parameterised and the dashboard inserts values as text, so junk events can
skew the numbers but cannot run code or read data. Every row carries a
daily-rotating hash of the sender's IP (`ip_hash`); to purge a flood:

```bash
npx wrangler d1 execute site-analytics --remote --command "SELECT ip_hash, COUNT(*) n FROM events GROUP BY ip_hash ORDER BY n DESC LIMIT 10"
```

```bash
npx wrangler d1 execute site-analytics --remote --command "DELETE FROM events WHERE ip_hash = 'PASTE_HASH'"
```

## Deploy (once)

Needs a free Cloudflare account. Run every command from this `analytics/`
folder of the site's repository, not from another project.

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler d1 create site-analytics
```

Copy the `database_id` it prints into `wrangler.toml`, then:

```bash
npx wrangler d1 execute site-analytics --remote --file=schema.sql
```

```bash
npx wrangler secret put ADMIN_KEY
```

That prompts for the dashboard key. Use a long random string; it is the only
thing protecting the numbers.

```bash
npx wrangler deploy
```

The deploy prints the Worker URL (`https://site-api.<you>.workers.dev`).
Put it in `ENDPOINT` at the top of `../javascript/page.js`, commit, and
push. Tracking is off until that is set.

The dashboard is the Worker URL itself; it asks for the key.

If the domain's DNS is on Cloudflare, attaching the Worker to a subdomain such
as `stats.marcoscarlata.com` (Worker → Settings → Domains & Routes) makes the
tracker first-party, which fewer ad blockers stop.

## Day to day

- Exclude your own visits on a device: open `https://marcoscarlata.com/?notrack=1` once
  (`?notrack=0` undoes it).
- Tag a link you share to see it as its own source: `https://marcoscarlata.com/?ref=linkedin-post`.
- Query the raw data: `npx wrangler d1 execute site-analytics --remote --command "SELECT * FROM events ORDER BY ts DESC LIMIT 20"`.

## Run locally

```bash
echo "ADMIN_KEY=test-key" > .dev.vars
```

```bash
npx wrangler d1 execute site-analytics --local --file=schema.sql
```

```bash
npx wrangler dev
```
