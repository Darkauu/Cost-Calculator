// Datos del dashboard de ingresos. Funciones puras, sin Firebase ni DOM.
//
// Ingresos = precio final de las cotizaciones marcadas como PO (sin ITBMS), en el mes de la
// fecha de la PO. La conversión usa las cotizaciones decididas (PO o perdidas) del periodo.

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const mkey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export const PERIODS = ['month', '3m', '12m', 'year', 'all'];

// Meses que cubre un periodo, del más antiguo al actual: ['2026-10', '2026-11', '2026-12'].
export function periodMonths(period, now = new Date()) {
  const n = { month: 1, '3m': 3, '12m': 12, year: now.getMonth() + 1 }[period];
  if (!n) return null; // 'all': sin límite
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(mkey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  return out;
}

const poMonth = (r) => String(r.poDate || r.day || '').slice(0, 7);
const quoteMonth = (r) => String(r.month || r.day || '').slice(0, 7);
export const poRevenue = (r) => r2(r.finalPrice ?? r.prices?.negotiated ?? r.prices?.recommended ?? 0);

// Ganancia real de una PO con sus costos guardados (solo admin).
function profitOf(r, priv) {
  if (!priv) return null;
  const price = poRevenue(r);
  return price * (1 - (priv.feePct || 0)) - (priv.extras || 0) - (priv.cost || 0);
}

// Agrupa las PO por una clave (tipo de cliente, categoría…), de mayor a menor ingreso.
function groupBy(pos, keyOf, empty) {
  const map = new Map();
  for (const r of pos) {
    const k = String(keyOf(r) || '').trim() || empty;
    const g = map.get(k) || { key: k, count: 0, revenue: 0 };
    g.count += 1;
    g.revenue += poRevenue(r);
    map.set(k, g);
  }
  const total = pos.reduce((a, r) => a + poRevenue(r), 0);
  return [...map.values()]
    .map((g) => ({ ...g, revenue: r2(g.revenue), avg: r2(g.revenue / g.count), share: total > 0 ? g.revenue / total : 0 }))
    .sort((a, b) => b.revenue - a.revenue || a.key.localeCompare(b.key));
}

/**
 * @param {object[]} rows    todas las cotizaciones (pub)
 * @param {object}   privs   { [number]: priv } o null (vendedor)
 * @param {object}   opt     { period, now, empty }  empty: etiqueta para "sin dato"
 */
export function dashboardData(rows, privs = null, { period = '12m', now = new Date(), empty = '—' } = {}) {
  const months = periodMonths(period, now);
  const inPeriod = (m) => !months || months.includes(m);
  const pos = rows.filter((r) => r.status === 'po' && inPeriod(poMonth(r)));
  const quotes = rows.filter((r) => inPeriod(quoteMonth(r)));
  const lost = quotes.filter((r) => r.status === 'lost').length;
  const wonQuoted = quotes.filter((r) => r.status === 'po').length;
  const revenue = r2(pos.reduce((a, r) => a + poRevenue(r), 0));

  let profit = null;
  if (privs) {
    const withCosts = pos.filter((r) => privs[r.number]);
    profit = withCosts.length ? r2(withCosts.reduce((a, r) => a + profitOf(r, privs[r.number]), 0)) : 0;
  }

  // Serie mensual: todos los meses del periodo (con ceros), o desde la primera PO en "todo".
  let series = months;
  if (!series) {
    const all = [...new Set(rows.filter((r) => r.status === 'po').map(poMonth).filter(Boolean))].sort();
    series = [];
    if (all.length) {
      let [y, m] = all[0].split('-').map(Number);
      const last = mkey(now) > all[all.length - 1] ? mkey(now) : all[all.length - 1];
      while (`${y}-${pad(m)}` <= last) { series.push(`${y}-${pad(m)}`); m += 1; if (m > 12) { m = 1; y += 1; } }
    }
  }
  const byMonth = series.map((m) => {
    const list = pos.filter((r) => poMonth(r) === m);
    return { month: m, count: list.length, revenue: r2(list.reduce((a, r) => a + poRevenue(r), 0)) };
  });

  return {
    period,
    months: series,
    count: pos.length,
    revenue,
    avgTicket: pos.length ? r2(revenue / pos.length) : 0,
    quotes: quotes.length,
    conversion: wonQuoted + lost ? wonQuoted / (wonQuoted + lost) : null,
    profit,
    margin: profit != null && revenue > 0 ? profit / revenue : null,
    byMonth,
    byType: groupBy(pos, (r) => r.client?.type, empty),
    byCategory: groupBy(pos, (r) => r.category, empty),
  };
}
