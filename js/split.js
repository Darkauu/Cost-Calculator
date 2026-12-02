// Reparto del margen de los pedidos (PO). Funciones puras, sin Firebase ni DOM.
//
// Orden del reparto de cada PO:
//   1. Costos del pedido: lo que costó hacerlo (filamento, luz, desgaste, mano de obra,
//      riesgo, insumos, packaging, envío y comisión de pago). Se guardan al cotizar.
//   2. Fondo del negocio: fundPct del margen (por defecto 20 %). De ahí salen los pagos fijos
//      de cada mes.
//   3. Recuperación de inversión: si la PO usó una impresora o un material que financió un
//      integrante y todavía no está pagado, recoveryPct de lo que queda (por defecto 15 %) va
//      a quien lo financió, hasta llegar al monto + financingPremium (por defecto 5 %).
//      Con un filamento financiado (material y, si se indica, color) cuenta la parte de los
//      gramos de la PO hecha con ese filamento (recoveryMode 'grams'); 'cost' (por defecto) pondera por el
//      costo del material y 'any' paga el % completo con solo usarlo. Una impresora cuenta como
//      uso completo. Si los financiados suman más del 100 %, se reparten el % en proporción.
//   4. Integrantes: lo que queda se reparte en partes iguales.

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export const splitDefaults = { fundPct: 0.2, recoveryPct: 0.15, financingPremium: 0.05, recoveryMode: 'cost' };

// Meta de una inversión: lo invertido + el % por haberlo financiado.
export const investmentTarget = (inv, cfg = {}) =>
  r2((inv.amount || 0) * (1 + (inv.premium ?? cfg.financingPremium ?? splitDefaults.financingPremium)));

// ¿La PO usó este activo? asset: 'printer:printer' | 'printer:printer2' | 'material:PLA'
export function usesAsset(po, asset) {
  const [kind, key] = String(asset || '').split(':');
  const items = po.items || [];
  if (kind === 'printer') return items.some((i) => (i.printer || 'printer') === key);
  if (kind === 'material') return items.some((i) => i.material === key);
  return false;
}

const norm = (s) => String(s || '').trim().toLowerCase();

// Filamentos de una PO: [{ material, color, grams }]. Las PO guardadas antes de los colores
// solo tienen el material de cada modelo (sin color ni gramos).
export function poFilaments(po) {
  const out = [];
  for (const i of po.items || []) {
    if (i.filaments?.length) out.push(...i.filaments);
    else if (i.material) out.push({ material: i.material, color: '', grams: 0 });
  }
  return out;
}

// Qué parte de la PO usó una inversión (0 a 1).
export function assetWeight(po, inv, cfg = {}) {
  const [kind, key] = String(inv.asset || '').split(':');
  if (kind === 'printer') return usesAsset(po, inv.asset) ? 1 : 0;
  if (kind !== 'material') return 0;
  const fils = poFilaments(po);
  const matches = fils.filter((f) => f.material === key && (!inv.color || norm(f.color) === norm(inv.color)));
  if (!matches.length) return 0;
  const mode = cfg.recoveryMode || splitDefaults.recoveryMode;
  if (mode === 'any') return 1;
  const w = (f) => (f.grams || 0) * (mode === 'cost' ? (cfg.materials?.[f.material]?.costPerKg || 1) : 1);
  const total = fils.reduce((a, f) => a + w(f), 0);
  if (total <= 0) return matches.length / fils.length; // sin gramos: por número de filamentos
  return matches.reduce((a, f) => a + w(f), 0) / total;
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
  const inv = Object.entries(cfg.investments || {}).map(([id, v]) => ({
    id, name: v.name || id, partner: v.partner, asset: v.asset, color: v.color || '', amount: r2(v.amount),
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
    const claims = inv.filter((i) => i.recovered < i.target - 0.004)
      .map((i) => ({ i, w: assetWeight(po, i, cfg) })).filter((c) => c.w > 0);
    if (claims.length) {
      const pool = rest * recoveryPct;
      const scale = Math.max(1, claims.reduce((a, c) => a + c.w, 0));
      for (const { i, w } of claims) {
        const pay = r2(Math.min((pool * w) / scale, i.target - i.recovered));
        if (pay <= 0) continue;
        i.recovered = r2(i.recovered + pay);
        out.recovery.push({ id: i.id, name: i.name, partner: i.partner, amount: pay, weight: Math.round(w * 1000) / 1000 });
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
