// Portfolio math for /api/holdings. Value = what the shop pays now (its "Mua vào" price).
export const cost = (p) => Math.round(p.qty * (p.price * p.weight_phan / 10 + p.fee));
export const valueAt = (p, reading) => Math.round(p.qty * reading[p.kind + "_buy"] * p.weight_phan / 10);

// Start of a purchase day in ICT, as epoch ms.
// bought_at is YYYY-MM-DD, or YYYY-MM when only the month is known (counted from the 1st).
export const dayStart = (d) => Date.parse((d.length === 7 ? d + "-01" : d) + "T00:00:00+07:00");

// rows: readings sorted by time; include the one in effect at the first purchase when there is one.
// Returns [[t, margin]] at each price change and each purchase day, counting only purchases made by then.
// Starts at the first purchase, or at the first reading when the purchase predates the price history.
export function marginSeries(purchases, rows) {
  if (!purchases.length || !rows.length) return [];
  const ts = rows.map((r) => Date.parse(r.site_at));
  const days = purchases.map((p) => dayStart(p.bought_at));
  const start = Math.max(Math.min(...days), ts[0]);
  const times = [...new Set([start, ...ts, ...days])].filter((t) => t >= start).sort((a, b) => a - b);
  return times.map((t) => {
    let i = ts.length - 1;
    while (ts[i] > t) i--;
    return [t, purchases.reduce((s, p, j) => (days[j] <= t ? s + valueAt(p, rows[i]) - cost(p) : s), 0)];
  });
}

export function holding(holder, purchases, rows, latest) {
  const items = purchases.map((p) => ({ ...p, cost: cost(p), price_now: latest ? latest[p.kind + "_buy"] : null,
    value_now: latest ? valueAt(p, latest) : null }));
  const total_cost = items.reduce((s, p) => s + p.cost, 0);
  const total_value = latest ? items.reduce((s, p) => s + p.value_now, 0) : null;
  return { code: holder.code, name: holder.name, purchases: items, total_cost, total_value,
    margin: total_value == null ? null : total_value - total_cost, series: marginSeries(purchases, rows) };
}
