import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, totals, investmentTarget, usesAsset, orderMargin } from '../js/split.js';

const close = (a, b, tol = 0.011) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const partners = { ale: { name: 'Alejandro' }, b: { name: 'Socio B' }, c: { name: 'Socio C' } };
const po = (number, finalPrice, items, poDate = '2026-12-01') => ({ number, status: 'po', finalPrice, poDate, items });
const priv = (cost, extras = 0, feePct = 0) => ({ cost, extras, feePct });

test('sin inversiones: costos → fondo 20 % → integrantes en partes iguales', () => {
  const { orders } = allocate([po('1', 100, [{ material: 'PLA', printer: 'printer' }])], { 1: priv(30) }, { partners });
  const o = orders[0];
  close(o.margin, 70);
  close(o.fund, 14);
  assert.equal(o.recovery.length, 0);
  close(o.shares.ale, 56 / 3);
  close(o.shares.ale + o.shares.b + o.shares.c + o.fund, 70);
});

test('el envío, el packaging y la comisión cuentan como costos del pedido', () => {
  const m = orderMargin(po('1', 100, []), priv(30, 5, 0.04));
  close(m.margin, 100 * 0.96 - 5 - 30);
  close(m.costs, 30 + 5 + 4);
});

test('activo financiado: 15 % de lo que queda va a quien lo financió', () => {
  const investments = { h2c: { name: 'H2C', partner: 'ale', asset: 'printer:printer2', amount: 1000 } };
  const { orders, investments: inv } = allocate([po('1', 100, [{ material: 'PLA', printer: 'printer2' }])], { 1: priv(30) }, { partners, investments });
  const o = orders[0];
  close(o.fund, 14);
  close(o.recovery[0].amount, 56 * 0.15);
  close(o.shares.b, (56 - 8.4) / 3);
  close(inv[0].recovered, 8.4);
  assert.equal(inv[0].target, 1050);
});

test('si la PO no usó el activo financiado, no paga recuperación', () => {
  const investments = { h2c: { name: 'H2C', partner: 'ale', asset: 'printer:printer2', amount: 1000 } };
  const { orders } = allocate([po('1', 100, [{ material: 'PLA', printer: 'printer' }])], { 1: priv(30) }, { partners, investments });
  assert.equal(orders[0].recovery.length, 0);
});

test('la recuperación se detiene al llegar al monto + 5 %', () => {
  const investments = { p2s: { name: 'P2S', partner: 'b', asset: 'printer:printer', amount: 10 } };
  const list = [1, 2, 3].map((n) => po(String(n), 100, [{ material: 'PLA' }], `2026-12-0${n}`));
  const privs = { 1: priv(30), 2: priv(30), 3: priv(30) };
  const { orders, investments: inv } = allocate(list, privs, { partners, investments });
  assert.equal(investmentTarget({ amount: 10 }), 10.5);
  close(orders[0].recovery[0].amount, 8.4);
  close(orders[1].recovery[0].amount, 2.1);          // solo lo que faltaba
  assert.equal(orders[2].recovery.length, 0);         // ya pagado: se omite
  close(inv[0].recovered, 10.5);
  close(orders[2].shares.c, 56 / 3);
});

test('dos activos financiados en la misma PO se reparten el 15 %', () => {
  const investments = {
    h2c: { name: 'H2C', partner: 'ale', asset: 'printer:printer2', amount: 1000 },
    p2s: { name: 'P2S', partner: 'c', asset: 'printer:printer', amount: 100 },
  };
  const { orders } = allocate([po('1', 100, [{ material: 'PETG', printer: 'printer2' }, { material: 'PLA', printer: 'printer' }])], { 1: priv(30) }, { partners, investments });
  assert.equal(orders[0].recovery.length, 2);
  close(orders[0].recovery[0].amount, 4.2);
  close(orders[0].recovery[1].amount, 4.2);
});

test('totales del mes: cada integrante suma su parte y lo recuperado', () => {
  const investments = { h2c: { name: 'H2C', partner: 'ale', asset: 'printer:printer2', amount: 1000 } };
  const res = allocate([po('1', 100, [{ material: 'PLA', printer: 'printer2' }]), po('2', 50, [{ material: 'PLA' }], '2026-12-02')], { 1: priv(30), 2: priv(20) }, { partners, investments });
  const t = totals(res.orders, res.partners);
  close(t.sales, 150);
  close(t.fund, 14 + 6);
  close(t.members.ale.recovery, 8.4);
  close(t.members.ale.total, t.members.ale.share + 8.4);
  close(t.fund + t.recovery + t.members.ale.share + t.members.b.share + t.members.c.share, t.margin);
});

test('sin costos guardados o con pérdida no se reparte nada', () => {
  const { orders } = allocate([po('1', 100, []), po('2', 10, [], '2026-12-02')], { 2: priv(30) }, { partners });
  assert.equal(orders[0].hasCosts, false);
  assert.equal(orders[0].fund, 0);
  close(orders[1].margin, -20);
  assert.equal(orders[1].shares.ale, 0);
});

test('usesAsset: impresora por defecto', () => {
  assert.ok(usesAsset({ items: [{}] }, 'printer:printer'));
  assert.ok(!usesAsset({ items: [{ printer: 'printer' }] }, 'printer:printer2'));
});

test('solo se financian activos: una inversión de material no recupera nada', () => {
  const investments = { blanco: { name: 'PLA blanco', partner: 'ale', asset: 'material:PLA', color: 'Blanco', amount: 100 } };
  const p = po('1', 100, [{ material: 'PLA', filaments: [{ material: 'PLA', color: 'Blanco', grams: 50 }] }]);
  const { orders, investments: inv } = allocate([p], { 1: priv(30) }, { partners, investments });
  assert.equal(orders[0].recovery.length, 0);
  assert.equal(inv.length, 0);
  close(orders[0].shares.ale, 56 / 3);
  assert.ok(!usesAsset(p, 'material:PLA'));
});
