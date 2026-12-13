import { DurableObject } from "cloudflare:workers";
import puppeteer from "@cloudflare/puppeteer";
import { ogHtml } from "./og.js";
import { dayStart, holding } from "./portfolio.js";
import { parseFirecrawl, parseGoldTable, readTable } from "./parse.js";
import page from "./page.html";

const SOURCE = "https://ngoccuanhabe.com/";
const COLS = ["nt_buy", "nt_sell", "y980_buy", "y980_sell", "k18_buy", "k18_sell", "k10_buy", "k10_sell"];

const FIRECRAWL_REQUEST = {
  url: SOURCE,
  onlyMainContent: true,
  includeTags: [".table-price", ".date-update-table-price"],
  maxAge: 0, // live prices: never accept Firecrawl's cache
  formats: [{
    type: "json",
    schema: {
      type: "object",
      properties: {
        table: {
          type: "array",
          items: {
            type: "object",
            required: ["loai_vang", "mua_vao", "ban_ra", "updated_at"],
            properties: { loai_vang: { type: "string" }, mua_vao: { type: "string" }, ban_ra: { type: "string" }, updated_at: { type: "string" } },
          },
        },
      },
    },
    // no example prices here: on a failed extraction an LLM can echo them back as real data
    prompt: "Extract every row of the gold price table (.table-price > table). loai_vang: product name exactly as shown. " +
      "mua_vao and ban_ra: the 'Mua vào' and 'Bán ra' prices exactly as shown. updated_at: the 'Cập Nhật Ngày' text from " +
      ".date-update-table-price, the same for every row. Return an empty table if there is no price table.",
  }],
};

async function firecrawl(env) {
  const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(env.FIRECRAWL_API_KEY && { authorization: "Bearer " + env.FIRECRAWL_API_KEY }),
    },
    body: JSON.stringify(FIRECRAWL_REQUEST),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new Error("HTTP " + res.status + (body?.error ? " " + body.error : ""));
  return parseFirecrawl(body.data?.json);
}

// Firecrawl JSON extraction first; own parser (~7 ms CPU) when Firecrawl fails or returns no
// usable table, or when forced with via=site. A hidden table is a valid answer, not a failure.
// FIRECRAWL_API_KEY is optional: without it Firecrawl serves keyless requests at lower rate limits.
async function extract(env, via) {
  const errs = [];
  if (via !== "site") {
    try {
      const parsed = await firecrawl(env);
      if (!parsed.error) return { parsed, source: "firecrawl" };
      errs.push("Firecrawl: " + parsed.error);
    } catch (e) {
      errs.push("Firecrawl: " + e.message);
    }
  }
  if (errs.length) console.warn("firecrawl failed, using own parser:", errs[0]);
  try {
    const res = await fetch(SOURCE, { headers: { "user-agent": "Mozilla/5.0 (compatible; ngoc-cua-gold-tracker)", "accept-language": "vi" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const parsed = parseGoldTable(await readTable(res));
    if (!parsed.error) return { parsed, source: "site", note: errs[0] ?? null };
    errs.push("Không đọc được bảng giá: " + parsed.error);
  } catch (e) {
    errs.push("Lỗi tải trang: " + e.message);
  }
  return { note: errs.join("; ") };
}

async function crawl(env, via) {
  const now = new Date().toISOString();
  const { parsed, source, note } = await extract(env, via);
  const prev = await env.DB.prepare("SELECT * FROM status WHERE id=1").first();
  if (!parsed) {
    const fails = (prev?.fail_count || 0) + 1;
    await env.DB.prepare(
      `INSERT INTO status(id,checked_at,visible,site_at,fail_count,note,source) VALUES(1,?1,?2,?3,?4,?5,NULL)
       ON CONFLICT(id) DO UPDATE SET checked_at=?1,fail_count=?4,note=?5,source=NULL`
    ).bind(now, prev?.visible ?? 0, prev?.site_at ?? null, fails, note).run();
    return { ok: false };
  }
  if (!parsed.visible) {
    await env.DB.prepare(
      `INSERT INTO status(id,checked_at,visible,site_at,fail_count,note,source) VALUES(1,?1,0,NULL,0,?2,?3)
       ON CONFLICT(id) DO UPDATE SET checked_at=?1,visible=0,fail_count=0,note=?2,source=?3`
    ).bind(now, note ?? "Bảng giá không có trên trang (ngoài giờ mở cửa).", source).run();
    // keep the previous site_at so the banner still shows the last known update
    return { ok: true, visible: false, source };
  }
  const last = await env.DB.prepare("SELECT * FROM readings ORDER BY id DESC LIMIT 1").first();
  const changed = !last || COLS.some((c) => last[c] !== parsed.prices[c]);
  if (changed) {
    await env.DB.prepare(
      `INSERT INTO readings(site_at,checked_at,${COLS.join(",")}) VALUES(?1,?2,${COLS.map((_, i) => "?" + (i + 3)).join(",")})`
    ).bind(parsed.siteAt, now, ...COLS.map((c) => parsed.prices[c])).run();
  }
  await env.DB.prepare(
    `INSERT INTO status(id,checked_at,visible,site_at,fail_count,note,source) VALUES(1,?1,1,?2,0,?3,?4)
     ON CONFLICT(id) DO UPDATE SET checked_at=?1,visible=1,site_at=?2,fail_count=0,note=?3,source=?4`
  ).bind(now, parsed.siteAt, note, source).run();
  return { ok: true, visible: true, changed, source };
}

const MIN = 60e3;
// The shop updates prices during the day (ICT): poll every 10 min 06:00–21:00, hourly otherwise.
const nextDelay = (now = Date.now()) => {
  const h = (new Date(now).getUTCHours() + 7) % 24;
  return h >= 6 && h < 21 ? 10 * MIN : 60 * MIN;
};

// One instance owns all crawling: a self-rearming alarm replaces cron triggers (the account is at
// the Free cron limit), and running in a single actor means two crawls never overlap.
export class Crawler extends DurableObject {
  async alarm() {
    await this.ctx.storage.setAlarm(Date.now() + nextDelay());
    let changed = false;
    try {
      changed = !!(await crawl(this.env)).changed;
    } catch (e) {
      console.error("crawl failed", e);
    }
    // Re-render the share image on a price change, and every 3 h so the 7-day window keeps sliding.
    const ogAt = (await this.ctx.storage.get("og_at")) ?? 0;
    if (changed || Date.now() - ogAt > 3 * 60 * MIN) await this.renderOg().catch((e) => console.error("og render failed", e));
  }
  async renderOg() {
    const html = await ogPage(this.env);
    if (!html) return null;
    const browser = await puppeteer.launch(this.env.BROWSER);
    try {
      const page = await browser.newPage();
      await page.setViewport({ width: 1200, height: 630 });
      await page.setContent(html, { waitUntil: "networkidle0" });
      const png = await page.screenshot({ type: "png" });
      await this.ctx.storage.put({ og: png, og_at: Date.now() });
      return png;
    } finally {
      await browser.close();
    }
  }
  async ogImage() {
    return (await this.ctx.storage.get("og")) ?? (await this.renderOg());
  }
  async ensureAlarm() {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + 5000);
  }
  async crawlNow(via) {
    await this.ensureAlarm();
    const s = await this.env.DB.prepare("SELECT checked_at FROM status WHERE id=1").first();
    if (s && Date.now() - Date.parse(s.checked_at) < 5 * MIN) return { skipped: "checked recently" };
    return crawl(this.env, via);
  }
}
const crawler = (env) => env.CRAWLER.get(env.CRAWLER.idFromName("main"));

async function readData(env, days) {
  const status = await env.DB.prepare("SELECT * FROM status WHERE id=1").first();
  const lastRow = await env.DB.prepare("SELECT site_at FROM readings ORDER BY id DESC LIMIT 1").first();
  let rows;
  if (days === null) {
    rows = (await env.DB.prepare("SELECT * FROM readings ORDER BY site_at, id").all()).results;
  } else {
    const since = new Date(Date.now() - days * 864e5).toISOString();
    // the row in effect at window start (carry-in) plus everything after
    rows = (await env.DB.prepare(
      `SELECT * FROM readings WHERE id >= COALESCE(
         (SELECT id FROM readings WHERE datetime(site_at) < datetime(?1) ORDER BY datetime(site_at) DESC, id DESC LIMIT 1), 0)
       ORDER BY site_at, id`
    ).bind(since).all()).results;
  }
  const two = (await env.DB.prepare("SELECT * FROM readings ORDER BY datetime(site_at) DESC, id DESC LIMIT 2").all()).results;
  // yesterday's close: the reading in effect at today's 00:00 ICT
  const dayStart = new Date(Math.floor((Date.now() + 7 * 36e5) / 864e5) * 864e5 - 7 * 36e5).toISOString();
  const yesterday = await env.DB.prepare(
    "SELECT * FROM readings WHERE datetime(site_at) < datetime(?1) ORDER BY datetime(site_at) DESC, id DESC LIMIT 1"
  ).bind(dayStart).first();
  return { status, rows, latest: two[0] ?? null, previous: two[1] ?? null, yesterday: yesterday ?? null,
    last_update: status?.site_at ?? lastRow?.site_at ?? null };
}

async function ogPage(env) {
  const d = await readData(env, 7);
  return d.latest && ogHtml({ latest: d.latest, yesterday: d.yesterday, rows: d.rows, updated: d.last_update });
}

async function api(env, url, ctx) {
  const r = url.searchParams.get("range") || "7";
  const days = r === "all" ? null : Math.min(Math.max(parseInt(r, 10) || 7, 1), 3650);
  const { status, ...d } = await readData(env, days);
  // Self-heal: if the alarm chain ever stops, the next page view re-arms it.
  if (!status || Date.now() - Date.parse(status.checked_at) > 2 * 60 * MIN) ctx.waitUntil(crawler(env).ensureAlarm());
  return Response.json(
    { latest: d.latest, previous: d.previous, yesterday: d.yesterday, status: status && { checked_at: status.checked_at, visible: !!status.visible, fail_count: status.fail_count, note: status.note, source: status.source },
      last_update: d.last_update, rows: d.rows },
    { headers: { "cache-control": "public, max-age=60" } }
  );
}

// ?code=a,b → each holder's purchases, totals and margin series. Unknown codes are left out.
async function holdings(env, url) {
  const codes = [...new Set((url.searchParams.get("code") || "").toLowerCase().split(",").map((c) => c.trim()).filter(Boolean))].slice(0, 10);
  if (!codes.length) return Response.json({ holders: [] });
  const found = (await env.DB.prepare(`SELECT * FROM holders WHERE code IN (${codes.map((_, i) => "?" + (i + 1)).join(",")})`)
    .bind(...codes).all()).results;
  const holders = codes.map((c) => found.find((h) => h.code === c)).filter(Boolean);
  if (!holders.length) return Response.json({ holders: [] });
  const purchases = (await env.DB.prepare(
    `SELECT * FROM purchases WHERE code IN (${holders.map((_, i) => "?" + (i + 1)).join(",")}) ORDER BY bought_at, id`
  ).bind(...holders.map((h) => h.code)).all()).results;
  const first = purchases[0]?.bought_at;
  // readings from the one in effect on the first purchase day onward
  const rows = first ? (await env.DB.prepare(
    `SELECT site_at, nt_buy, y980_buy, k18_buy, k10_buy FROM readings WHERE id >= COALESCE(
       (SELECT id FROM readings WHERE datetime(site_at) <= datetime(?1) ORDER BY datetime(site_at) DESC, id DESC LIMIT 1), 0)
     ORDER BY datetime(site_at), id`
  ).bind(new Date(dayStart(first)).toISOString()).all()).results : [];
  const latest = await env.DB.prepare("SELECT * FROM readings ORDER BY datetime(site_at) DESC, id DESC LIMIT 1").first();
  return Response.json(
    { latest_at: latest?.site_at ?? null,
      holders: holders.map((h) => holding(h, purchases.filter((p) => p.code === h.code), rows, latest)) },
    { headers: { "cache-control": "private, no-store", "x-robots-tag": "noindex" } }
  );
}

const dots = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// Share tags; the version query busts social caches when the price or the day changes.
async function withMeta(env, url) {
  const r = await env.DB.prepare("SELECT id, nt_buy, nt_sell FROM readings ORDER BY id DESC LIMIT 1").first();
  if (!r) return page;
  const day = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  const img = `${url.origin}/og.png?v=${r.id}-${day}`;
  const title = "Giá vàng Ngọc Của Nhà Bè";
  const desc = `Nhẫn Trơn 9999 · Bán ra ${dots(r.nt_sell)}đ · Mua vào ${dots(r.nt_buy)}đ/chỉ`;
  const tags = [
    ["property", "og:type", "website"], ["property", "og:url", url.origin + "/"], ["property", "og:title", title],
    ["property", "og:description", desc], ["property", "og:image", img], ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"], ["name", "twitter:card", "summary_large_image"], ["name", "description", desc],
  ].map(([k, n, v]) => `<meta ${k}="${n}" content="${esc(v)}">`).join("\n");
  return page.replace("</title>", "</title>\n" + tags);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/api/data") return api(env, url, ctx);
    if (url.pathname === "/api/holdings") return holdings(env, url);
    if (url.pathname === "/api/crawl") {
      if (req.method !== "POST") return new Response("POST only", { status: 405 });
      // Manual trigger and watchdog (GitHub Actions). Throttled inside the Crawler so it can't hammer the shop's site.
      return Response.json(await crawler(env).crawlNow(url.searchParams.get("via")));
    }
    if (url.pathname === "/og") {
      const html = await ogPage(env);
      return html ? new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }) : new Response("No data", { status: 404 });
    }
    if (url.pathname === "/og.png") {
      const png = await crawler(env).ogImage();
      return png ? new Response(png, { headers: { "content-type": "image/png", "cache-control": "public, max-age=900" } }) : new Response("No data", { status: 404 });
    }
    if (url.pathname === "/") return new Response(await withMeta(env, url), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60" } });
    return new Response("Not found", { status: 404 });
  },
};
