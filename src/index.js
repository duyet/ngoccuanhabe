import { parseGoldTable } from "./parse.js";
import page from "./page.html";

const SOURCE = "https://ngoccuanhabe.com/";
const COLS = ["nt_buy", "nt_sell", "y980_buy", "y980_sell", "k18_buy", "k18_sell", "k10_buy", "k10_sell"];

async function crawl(env) {
  const now = new Date().toISOString();
  let res, note = null, parsed = null;
  try {
    res = await fetch(SOURCE, { headers: { "user-agent": "Mozilla/5.0 (compatible; ngoc-cua-gold-tracker)", "accept-language": "vi" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    parsed = parseGoldTable(await res.text());
  } catch (e) {
    note = "Lỗi tải trang: " + e.message;
  }
  const prev = await env.DB.prepare("SELECT * FROM status WHERE id=1").first();
  if (!parsed || parsed.error) {
    const fails = (prev?.fail_count || 0) + 1;
    await env.DB.prepare(
      `INSERT INTO status(id,checked_at,visible,site_at,fail_count,note) VALUES(1,?1,?2,?3,?4,?5)
       ON CONFLICT(id) DO UPDATE SET checked_at=?1,fail_count=?4,note=?5`
    ).bind(now, parsed ? 1 : (prev?.visible ?? 0), prev?.site_at ?? null, fails, note || "Không đọc được bảng giá: " + parsed.error).run();
    return { ok: false };
  }
  if (!parsed.visible) {
    await env.DB.prepare(
      `INSERT INTO status(id,checked_at,visible,site_at,fail_count,note) VALUES(1,?1,0,NULL,0,?2)
       ON CONFLICT(id) DO UPDATE SET checked_at=?1,visible=0,fail_count=0,note=?2`
    ).bind(now, "Bảng giá không có trên trang (ngoài giờ mở cửa).").run();
    // keep the previous site_at so the banner still shows the last known update
    return { ok: true, visible: false };
  }
  const last = await env.DB.prepare("SELECT * FROM readings ORDER BY id DESC LIMIT 1").first();
  const changed = !last || COLS.some((c) => last[c] !== parsed.prices[c]);
  if (changed) {
    await env.DB.prepare(
      `INSERT INTO readings(site_at,checked_at,${COLS.join(",")}) VALUES(?1,?2,${COLS.map((_, i) => "?" + (i + 3)).join(",")})`
    ).bind(parsed.siteAt, now, ...COLS.map((c) => parsed.prices[c])).run();
  }
  await env.DB.prepare(
    `INSERT INTO status(id,checked_at,visible,site_at,fail_count,note) VALUES(1,?1,1,?2,0,NULL)
     ON CONFLICT(id) DO UPDATE SET checked_at=?1,visible=1,site_at=?2,fail_count=0,note=NULL`
  ).bind(now, parsed.siteAt).run();
  return { ok: true, visible: true, changed };
}

async function api(env, url) {
  const r = url.searchParams.get("range") || "7";
  const days = r === "all" ? null : Math.min(Math.max(parseInt(r, 10) || 7, 1), 3650);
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
  return Response.json(
    { latest: two[0] ?? null, previous: two[1] ?? null, status: status && { checked_at: status.checked_at, visible: !!status.visible, fail_count: status.fail_count, note: status.note },
      last_update: lastRow?.site_at ?? null, rows },
    { headers: { "cache-control": "public, max-age=60" } }
  );
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(crawl(env));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/api/data") return api(env, url);
    if (url.pathname === "/api/crawl") {
      if (req.method !== "POST") return new Response("POST only", { status: 405 });
      // Triggered by GitHub Actions every 30 min. Throttled so it can't be used to hammer the shop's site.
      const s = await env.DB.prepare("SELECT checked_at FROM status WHERE id=1").first();
      if (s && Date.now() - Date.parse(s.checked_at) < 10 * 60 * 1000) return Response.json({ skipped: "checked recently" });
      return Response.json(await crawl(env));
    }
    if (url.pathname === "/") return new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60" } });
    return new Response("Not found", { status: 404 });
  },
};
