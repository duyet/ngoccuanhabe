// Parses the "Bảng Giá Vàng" table out of ngoccuanhabe.com HTML.
// Page text is treated purely as data. Returns {visible:false} when the table is absent,
// {visible:true, error} when it is present but unreadable, else {visible:true, siteAt, prices}.

const fold = (s) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

export function htmlToLines(html) {
  const t = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
  return t.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const PRODUCTS = [
  ["nt", /nhan tron\s*9999/],
  ["y980", /vang y\s*980/],
  ["k18", /vang tay\s*18\s*k/],
  ["k10", /vang trang\s*10\s*k/],
];
const NUM = /\d{1,3}(?:[.,\s]\d{3})+|\d{4,}/g;

function toVnd(raw) {
  let v = Number(raw.replace(/[.,\s]/g, ""));
  if (v > 0 && v < 100000) v *= 1000; // shown in thousands
  return v;
}

export function parseGoldTable(html) {
  const lines = htmlToLines(html);
  const f = lines.map(fold);
  const h = f.findIndex((l) => l.includes("bang gia vang"));
  if (h < 0) return { visible: false };
  const end = Math.min(lines.length, h + 120);
  const sec = f.slice(h, end), raw = lines.slice(h, end);

  // Update time ("Cập Nhật Ngày ...")
  const u = sec.findIndex((l) => l.includes("cap nhat ngay"));
  if (u < 0) return { visible: true, error: "no update time" };
  const near = sec.slice(u, u + 4).join(" ");
  const d = near.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  const tm = near.match(/(\d{1,2})\s*(?::|h|g)\s*(\d{2})/);
  if (!d) return { visible: true, error: "no update date" };
  const p2 = (n) => String(n).padStart(2, "0");
  const siteAt = `${d[3]}-${p2(d[2])}-${p2(d[1])}T${p2(tm ? tm[1] : 0)}:${p2(tm ? tm[2] : 0)}:00+07:00`;

  // Column order: default Mua vào then Bán ra, unless header says otherwise.
  const head = sec.slice(0, 15).join(" ");
  const iBuy = head.indexOf("mua vao"), iSell = head.indexOf("ban ra");
  const sellFirst = iBuy >= 0 && iSell >= 0 && iSell < iBuy;

  const starts = PRODUCTS.map(([k, re]) => {
    for (let i = 0; i < sec.length; i++) if (re.test(sec[i])) return { k, i, m: sec[i].match(re) };
    return { k, i: -1 };
  });
  const prices = {};
  for (const s of starts) {
    if (s.i < 0) return { visible: true, error: `missing row ${s.k}` };
    const nextI = Math.min(...starts.filter((o) => o.i > s.i).map((o) => o.i), s.i + 8);
    const chunk = [raw[s.i].slice(s.m.index + s.m[0].length), ...raw.slice(s.i + 1, nextI)].join(" | ");
    const nums = (chunk.match(NUM) || []).map(toVnd).filter((n) => n >= 100000 && n <= 1e9);
    if (nums.length < 2) return { visible: true, error: `no prices for ${s.k}` };
    const [a, b] = nums;
    const buy = sellFirst ? b : a, sell = sellFirst ? a : b;
    if (sell < buy) return { visible: true, error: `sell<buy for ${s.k}` };
    prices[`${s.k}_buy`] = buy;
    prices[`${s.k}_sell`] = sell;
  }
  return { visible: true, siteAt, prices };
}

// The table sits ~40 KB into a ~500 KB page: stop reading once it has arrived, so the Worker
// neither decodes nor parses the rest. Falls back to the whole page when the table is absent.
export async function readTable(res) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let html = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return html;
    html += value;
    const i = html.indexOf("wrap-table-price");
    const j = i < 0 ? -1 : html.indexOf("</table>", i);
    if (j >= 0) {
      reader.cancel();
      return html.slice(html.lastIndexOf("<", i), j + "</table>".length);
    }
  }
}

// Firecrawl JSON rows, re-rendered as table text so the same parser validates them
// (row names, VND ranges, sell >= buy, update time).
export function parseFirecrawl(json) {
  const rows = json?.table;
  if (!Array.isArray(rows) || !rows.length) return { visible: true, error: "no rows" };
  const lines = ["Bảng Giá Vàng", "Mua vào | Bán ra", "Cập Nhật Ngày " + rows[0].updated_at,
    ...rows.map((r) => [r.loai_vang, r.mua_vao, r.ban_ra].join("\n"))];
  return parseGoldTable(lines.join("\n"));
}
