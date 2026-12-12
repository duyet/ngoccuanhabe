// 1200x630 share image: big Nhẫn Trơn prices on the left, 7-day step chart on the right.
// Rendered to PNG by Browser Run; must stay self-contained apart from the web fonts.
const W = 1200, H = 630;
const dots = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const tr = (n) => (n / 1e6).toFixed(2).replace(".", ",") + "tr";
const ict = (iso) => new Date(Date.parse(iso) + 7 * 36e5).toISOString();

function delta(now, then) {
  if (then == null) return "";
  const d = now - then;
  if (d === 0) return '<span class="d flat">không đổi so với hôm qua</span>';
  return `<span class="d ${d > 0 ? "up" : "down"}">${d > 0 ? "▲" : "▼"} ${dots(Math.abs(d))}</span> <span class="d flat">so với hôm qua</span>`;
}

function chart(rows, now, w, h) {
  const t0 = now - 7 * 864e5;
  const pts = rows.map((r) => ({ t: Math.max(Date.parse(r.site_at), t0), buy: r.nt_buy, sell: r.nt_sell }));
  if (!pts.length) return "";
  const vals = pts.flatMap((p) => [p.buy, p.sell]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.12, 50000);
  lo -= pad; hi += pad;
  const L = 74, R = w - 8, T = 10, B = h - 34;
  const x = (t) => L + ((t - t0) / (now - t0)) * (R - L);
  const y = (v) => B - ((v - lo) / (hi - lo)) * (B - T);
  const path = (k) => {
    let d = `M${x(pts[0].t).toFixed(1)},${y(pts[0][k]).toFixed(1)}`;
    for (const p of pts.slice(1)) d += `H${x(p.t).toFixed(1)}V${y(p[k]).toFixed(1)}`;
    return d + `H${R}`;
  };
  const grid = [0, 1, 2, 3, 4].map((i) => {
    const v = lo + ((hi - lo) * i) / 4, yy = y(v).toFixed(1);
    return `<line x1="${L}" x2="${R}" y1="${yy}" y2="${yy}" class="g"/><text x="${L - 12}" y="${yy}" class="yl">${tr(v)}</text>`;
  }).join("");
  const days = [6, 4, 2, 0].map((k) => {
    const t = now - k * 864e5, s = ict(new Date(t).toISOString());
    return `<text text-anchor="${k === 0 ? "end" : "middle"}" x="${x(t).toFixed(1)}" y="${h - 6}" class="xl">${s.slice(8, 10)}-${s.slice(5, 7)}</text>`;
  }).join("");
  const sell = path("sell");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs><linearGradient id="fs" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e08a6b" stop-opacity=".28"/><stop offset="1" stop-color="#e08a6b" stop-opacity="0"/></linearGradient>
    <linearGradient id="fb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8fb4d8" stop-opacity=".22"/><stop offset="1" stop-color="#8fb4d8" stop-opacity="0"/></linearGradient></defs>
    ${grid}${days}
    <path d="${path("buy")}V${B}H${L}Z" fill="url(#fb)"/>
    <path d="${sell}V${B}H${L}Z" fill="url(#fs)"/>
    <path d="${path("buy")}" class="ln" stroke="#8fb4d8"/>
    <path d="${sell}" class="ln" stroke="#e08a6b"/>
    <circle cx="${R}" cy="${y(pts.at(-1).sell).toFixed(1)}" r="6" fill="#e08a6b"/>
    <circle cx="${R}" cy="${y(pts.at(-1).buy).toFixed(1)}" r="6" fill="#8fb4d8"/>
  </svg>`;
}

export function ogHtml({ latest, yesterday, rows, updated, now = Date.now() }) {
  const at = updated ? updated.slice(11, 16) + " · " + updated.slice(8, 10) + "/" + updated.slice(5, 7) + "/" + updated.slice(0, 4) : "";
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600&family=Lora:wght@500;600&display=block&subset=vietnamese" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{background:#191715;color:#f0eee6;font:20px/1.4 "Be Vietnam Pro",sans-serif;position:relative;-webkit-font-smoothing:antialiased}
.glow{position:absolute;border-radius:50%;filter:blur(90px)}
.g1{width:560px;height:420px;left:-140px;top:-160px;background:#c15f3c;opacity:.38}
.g2{width:620px;height:460px;right:-180px;bottom:-220px;background:#5b8bb8;opacity:.34}
.g3{width:360px;height:280px;left:420px;top:240px;background:#d9a54a;opacity:.12}
.wrap{position:relative;display:grid;grid-template-columns:480px 560px;gap:40px;height:100%;padding:54px 56px 46px}
.brand{font-size:17px;letter-spacing:.14em;text-transform:uppercase;color:#a8a59b}
.brand b{color:#e8c48a;font-weight:600}
h1{font:600 52px/1.1 Lora,serif;margin:18px 0 30px;letter-spacing:-.01em}
.lab{font-size:15px;letter-spacing:.16em;text-transform:uppercase;color:#a8a59b;font-weight:500}
.big{font:600 86px/1 Lora,serif;letter-spacing:-.02em;margin:6px 0 10px;color:#e8906f}
.mid{font:600 54px/1 Lora,serif;letter-spacing:-.01em;margin:6px 0 10px;color:#9cc0e2}
.u{font:500 22px "Be Vietnam Pro",sans-serif;color:#a8a59b;margin-left:10px;letter-spacing:0}
.d{font-size:19px;font-weight:500}.up{color:#a3c585}.down{color:#ef8b76}.flat{color:#a8a59b;font-weight:400}
.sp{height:26px}
.card{align-self:stretch;display:flex;flex-direction:column;border-radius:28px;padding:26px 28px 20px;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.1);box-shadow:0 30px 80px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.08);backdrop-filter:blur(24px)}
.ch{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.pill{font-size:15px;font-weight:600;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.1);color:#f0eee6}
.lg{font-size:15px;color:#a8a59b;display:flex;gap:18px}.lg i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:7px}
.foot{display:flex;justify-content:space-between;color:#8d8a80;font-size:16px;margin-top:auto;padding-top:10px}
.foot b{color:#f0eee6;font-weight:500}
.left{display:flex;flex-direction:column}
svg text{font:500 14px "Be Vietnam Pro",sans-serif;fill:#8d8a80}
.yl{text-anchor:end;dominant-baseline:middle}
.g{stroke:rgba(255,255,255,.08);stroke-width:1}
.ln{fill:none;stroke-width:3.5;stroke-linejoin:round;stroke-linecap:round}
</style></head><body>
<div class="glow g1"></div><div class="glow g2"></div><div class="glow g3"></div>
<div class="wrap">
  <div class="left">
    <div class="brand"><b>Ngọc Của Nhà Bè</b> · Giá vàng</div>
    <h1>Nhẫn Trơn 9999</h1>
    <div class="lab">Bán ra</div>
    <div class="big">${dots(latest.nt_sell)}<span class="u">đ</span></div>
    <div>${delta(latest.nt_sell, yesterday?.nt_sell)}</div>
    <div class="sp"></div>
    <div class="lab">Mua vào</div>
    <div class="mid">${dots(latest.nt_buy)}<span class="u">đ</span></div>
    <div>${delta(latest.nt_buy, yesterday?.nt_buy)}</div>
    <div class="foot"><span>Cập nhật <b>${at}</b></span></div>
  </div>
  <div class="card">
    <div class="ch"><span class="pill">7 ngày</span><span class="lg"><span><i style="background:#e08a6b"></i>Bán ra</span><span><i style="background:#8fb4d8"></i>Mua vào</span></span></div>
    ${chart(rows, now, 518, 392)}
    <div class="foot"><span>Giá tham khảo · VNĐ/chỉ</span><b>ngoccuanhabe.duyet.net</b></div>
  </div>
</div></body></html>`;
}
