// Reparto del margen de los pedidos (PO). Funciones puras, sin Firebase ni DOM.
//
// Orden del reparto de cada PO:
//   1. Costos del pedido: lo que costó hacerlo (filamento, luz, desgaste, mano de obra,
//      riesgo, insumos, packaging, envío y comisión de pago). Se guardan al cotizar.
//   2. Fondo del negocio: fundPct del margen (por defecto 20 %). De ahí salen los pagos fijos
//      de cada mes.
//   3. Recuperación de inversión: si la PO usó un activo (impresora) que financió un
//      integrante y todavía no está pagado, recoveryPct de lo que queda (por defecto 15 %) va
//      a quien lo financió, hasta llegar al monto + financingPremium (por defecto 5 %).
//      Solo se financian activos, no materiales ni consumibles. Si la PO usó varios activos
//      financiados, ese % se reparte en partes iguales entre ellos.
//   4. Integrantes: lo que queda se reparte en partes iguales.

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export const splitDefaults = { fundPct: 0.2, recoveryPct: 0.15, financingPremium: 0.05 };

// Meta de una inversión: lo invertido + el % por haberlo financiado.
export const investmentTarget = (inv, cfg = {}) =>
  r2((inv.amount || 0) * (1 + (inv.premium ?? cfg.financingPremium ?? splitDefaults.financingPremium)));

// ¿La PO usó este activo? asset: 'printer:printer' | 'printer:printer2'. Cualquier otro tipo
// (por ejemplo, un material registrado antes) no cuenta: solo se financian activos.
export function usesAsset(po, asset) {
  const [kind, key] = String(asset || '').split(':');
  if (kind !== 'printer') return false;
  return (po.items || []).some((i) => (i.printer || 'printer') === key);
}

// Margen real de una PO: precio final (sin comisión) − costos − gastos adicionales.
export function orderMargin(po, priv) {
  const price = po.finalPrice ?? po.prices?.recommended ?? 0;
  const net = price * (1 - (priv?.feePct || 0));
  const costs = (priv?.cost || 0) + (priv?.extras || 0) + price * (priv?.feePct || 0);
  return { price: r2(price), costs: r2(costs), margin: r2(net - (priv?.extras || 0) - (priv?.cost || 0)) };
}

/**
 * Reparte todas las PO en orden (fecha de PO y número), llevando cuánto se ha recuperado de
 * cada inversión.
 * @param {object[]} pos       registros pub con status 'po'
 * @param {object}   privs     { [number]: priv } costos guardados (solo admin)
 * @param {object}   cfg       { partners, investments, fundPct, recoveryPct, financingPremium }
 * @returns {{ orders: object[], investments: object[], partners: object[] }}
 */
export function allocate(pos, privs = {}, cfg = {}) {
  const fundPct = cfg.fundPct ?? splitDefaults.fundPct;
  const recoveryPct = cfg.recoveryPct ?? splitDefaults.recoveryPct;
  const partners = Object.entries(cfg.partners || {}).map(([id, p]) => ({ id, name: p.name || id }));
  const inv = Object.entries(cfg.investments || {}).filter(([, v]) => String(v.asset || '').startsWith('printer:')).map(([id, v]) => ({
    id, name: v.name || id, partner: v.partner, asset: v.asset, amount: r2(v.amount),
    target: investmentTarget(v, cfg), recovered: 0,
  }));
  const sorted = [...pos].sort((a, b) => String(a.poDate || a.day || '').localeCompare(String(b.poDate || b.day || '')) || String(a.number).localeCompare(String(b.number)));
  const orders = sorted.map((po) => {
    const priv = privs[po.number];
    const { price, costs, margin } = orderMargin(po, priv);
    const out = { number: po.number, po, price, costs, margin, hasCosts: !!priv, fund: 0, recovery: [], shares: {} };
    if (!priv || margin <= 0) {
      for (const p of partners) out.shares[p.id] = 0;
      return out;
    }
    out.fund = r2(margin * fundPct);
    let rest = margin - out.fund;
    // Inversiones que esta PO ayuda a pagar.
    const open = inv.filter((i) => i.recovered < i.target - 0.004 && usesAsset(po, i.asset));
    if (open.length) {
      const each = (rest * recoveryPct) / open.length;
      for (const i of open) {
        const pay = r2(Math.min(each, i.target - i.recovered));
        if (pay <= 0) continue;
        i.recovered = r2(i.recovered + pay);
        out.recovery.push({ id: i.id, name: i.name, partner: i.partner, amount: pay });
        rest -= pay;
      }
    }
    const each = partners.length ? rest / partners.length : 0;
    for (const p of partners) out.shares[p.id] = r2(each);
    out.membersTotal = r2(rest);
    return out;
  });
  return { orders, investments: inv, partners };
}

/**
 * Totales de un conjunto de pedidos ya repartidos (por ejemplo, los de un mes): ventas,
 * costos, fondo, recuperación y lo que recibe cada integrante (su parte + lo recuperado).
 */
export function totals(orders, partners) {
  const t = { count: orders.length, sales: 0, costs: 0, margin: 0, fund: 0, recovery: 0, members: {} };
  for (const p of partners) t.members[p.id] = { name: p.name, share: 0, recovery: 0, total: 0 };
  for (const o of orders) {
    t.sales += o.price; t.costs += o.costs; t.margin += o.margin; t.fund += o.fund;
    for (const [id, v] of Object.entries(o.shares)) if (t.members[id]) t.members[id].share += v;
    for (const r of o.recovery) {
      t.recovery += r.amount;
      if (t.members[r.partner]) t.members[r.partner].recovery += r.amount;
    }
  }
  for (const k of ['sales', 'costs', 'margin', 'fund', 'recovery']) t[k] = r2(t[k]);
  for (const m of Object.values(t.members)) { m.share = r2(m.share); m.recovery = r2(m.recovery); m.total = r2(m.share + m.recovery); }
  return t;
}
