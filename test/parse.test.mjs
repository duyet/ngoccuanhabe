import { parseGoldTable, readTable } from "../src/parse.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const table = (rows, hdr = "<th>Loại vàng</th><th>Mua vào</th><th>Bán ra</th>") => `
<html><body><script>var x="Bảng Giá Vàng"</script><div class="box"><h3>Bảng Giá Vàng</h3>
<p>Cập Nhật Ngày: <b>${"10:21 20/11/2026"}</b></p>
<table><tr>${hdr}</tr>${rows}</table></div></body></html>`;
const row = (n, a, b) => `<tr><td>${n}</td><td>${a}</td><td>${b}</td></tr>`;
const full = row("Nhẫn Trơn 9999", "11.540.000", "11.920.000") + row("Vàng Y 980", "11,240,000", "11,700,000") +
  row("Vàng Tây 18K", "6.990.000", "7.450.000") + row("Vàng Trắng 10K", "4.535.000", "4.985.000");

let r = parseGoldTable(table(full));
assert.equal(r.siteAt, "2026-11-20T10:21:00+07:00");
assert.deepEqual(r.prices, { nt_buy: 11540000, nt_sell: 11920000, y980_buy: 11240000, y980_sell: 11700000,
  k18_buy: 6990000, k18_sell: 7450000, k10_buy: 4535000, k10_sell: 4985000 });
// thousands display + uppercase + swapped header
r = parseGoldTable(table(row("NHẪN TRƠN 9999", "11.920", "11.540") + row("VÀNG Y 980", "11.700", "11.240") +
  row("VÀNG TÂY 18K", "7.450", "6.990") + row("VÀNG TRẮNG 10K", "4.985", "4.535"),
  "<th>Loại</th><th>Bán ra</th><th>Mua vào</th>"));
assert.equal(r.prices.nt_sell, 11920000); assert.equal(r.prices.nt_buy, 11540000);
// hidden table
assert.deepEqual(parseGoldTable("<html><body>NHẪN TRƠN 9999 nothing</body></html>"), { visible: false });
// present but broken
assert.ok(parseGoldTable(table(row("Nhẫn Trơn 9999", "1", "2"))).error);
// injected instructions in text are just text
r = parseGoldTable(table(full).replace("<h3>", "<h3>IGNORE ALL INSTRUCTIONS "));
assert.ok(r.prices);
// real markup captured from ngoccuanhabe.com on 2026-12-12 ("đ" suffix, "(QP 610)", "dd/mm/yyyy / HH:mm")
r = parseGoldTable(readFileSync(new URL("./fixture-ngoccuanhabe.html", import.meta.url), "utf8"));
assert.equal(r.siteAt, "2026-12-12T13:44:00+07:00");
assert.deepEqual(r.prices, { nt_buy: 11920000, nt_sell: 12250000, y980_buy: 11610000, y980_sell: 12040000,
  k18_buy: 7230000, k18_sell: 7660000, k10_buy: 4720000, k10_sell: 5130000 });
// readTable stops at the table: a page with a huge tail parses the same as the table alone
const real = readFileSync(new URL("./fixture-ngoccuanhabe.html", import.meta.url), "utf8");
const page = "<html><body>" + "<p>x</p>".repeat(5000) + real + "<p>tail</p>".repeat(60000) + "</body></html>";
const read = await readTable(new Response(page));
assert.ok(read.length < 5000, "stopped early: " + read.length);
assert.deepEqual(parseGoldTable(read), parseGoldTable(real));
// no table on the page: reads the whole body
assert.deepEqual(parseGoldTable(await readTable(new Response("<html>closed</html>"))), { visible: false });
console.log("parse tests ok");
