import { cost, holding, marginSeries } from "../src/portfolio.js";
import assert from "node:assert/strict";

const R = (site_at, nt_buy) => ({ site_at, nt_buy, y980_buy: 0, k18_buy: 0, k10_buy: 0 });
// 2 pieces of 1 phân 9999 at 12.250.000đ/chỉ, 15.000đ phí gia công each
const small = { code: "a", bought_at: "2026-12-12", kind: "nt", weight_phan: 1, qty: 2, price: 12250000, fee: 15000 };
// 1 chỉ, no fee
const chi = { code: "a", bought_at: "2026-12-13", kind: "nt", weight_phan: 10, qty: 1, price: 12300000, fee: 0 };

// the fee is part of the cost: 2 × (1.225.000 + 15.000)
assert.equal(cost(small), 2480000);
assert.equal(cost(chi), 12300000);

const rows = [R("2026-12-11T10:00:00+07:00", 11800000), R("2026-12-12T15:00:00+07:00", 11920000), R("2026-12-13T09:00:00+07:00", 12000000)];
const s = marginSeries([small, chi], rows);
// starts on the first purchase day with the price in effect then, not before
assert.deepEqual(s[0], [Date.parse("2026-12-12T00:00:00+07:00"), 2 * 1180000 - 2480000]);
// the second purchase counts only from its own day
assert.deepEqual(s.find(([t]) => t === Date.parse("2026-12-13T00:00:00+07:00")), [Date.parse("2026-12-13T00:00:00+07:00"), (2 * 1192000 - 2480000) + (11920000 - 12300000)]);
assert.equal(s.at(-1)[1], (2 * 1200000 - 2480000) + (12000000 - 12300000));
// a purchase older than the price history starts at the first reading
const old = marginSeries([{ ...chi, bought_at: "2026-01-01" }], rows);
assert.equal(old[0][0], Date.parse(rows[0].site_at));

// value now is what the shop pays (its buy price), margin = value − cost
const h = holding({ code: "a", name: "A" }, [small, chi], rows, rows.at(-1));
assert.equal(h.total_cost, 2480000 + 12300000);
assert.equal(h.total_value, 2400000 + 12000000);
assert.equal(h.margin, h.total_value - h.total_cost);
assert.equal(h.purchases[0].price_now, 12000000);
// month-only dates count from the 1st of the month
assert.equal(marginSeries([{ ...chi, bought_at: "2026-12" }], rows)[0][0], Date.parse(rows[0].site_at));
assert.equal(marginSeries([{ ...chi, bought_at: "2026-12" }], [R("2026-11-20T10:00:00+07:00", 1)])[0][0], Date.parse("2026-12-01T00:00:00+07:00"));
// empty holder
assert.deepEqual(holding({ code: "b", name: "B" }, [], rows, rows.at(-1)).series, []);
console.log("portfolio tests ok");
