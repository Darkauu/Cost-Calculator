import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardData, periodMonths } from '../js/dashboard.js';

const now = new Date(2026, 11, 3); // 3-dic-2026
const q = (number, status, day, extra = {}) => ({ number, status, day, month: day.slice(0, 7), prices: { recommended: 50 }, ...extra });
const rows = [
  q('1', 'po', '2026-12-01', { finalPrice: 100, poDate: '2026-12-02', client: { type: 'Empresa' }, category: 'Marketing' }),
  q('2', 'po', '2026-11-20', { finalPrice: 60, poDate: '2026-12-01', client: { type: 'Individual' }, category: 'Geek' }),
  q('3', 'po', '2026-10-05', { finalPrice: 40, poDate: '2026-10-06', client: { type: 'Empresa' }, category: 'Marketing' }),
  q('4', 'lost', '2026-12-02'),
  q('5', 'quoted', '2026-12-03'),
  q('6', 'po', '2025-12-10', { finalPrice: 500, poDate: '2025-12-11', client: { type: 'Empresa' } }),
];

test('meses de cada periodo', () => {
  assert.deepEqual(periodMonths('month', now), ['2026-12']);
  assert.deepEqual(periodMonths('3m', now), ['2026-10', '2026-11', '2026-12']);
  assert.equal(periodMonths('year', now).length, 12);
  assert.equal(periodMonths('12m', now)[0], '2026-01');
  assert.equal(periodMonths('all', now), null);
});

test('ingresos por la fecha de la PO, no de la cotización', () => {
  const d = dashboardData(rows, null, { period: 'month', now });
  assert.equal(d.count, 2);          // #2 se cotizó en noviembre pero la PO es de diciembre
  assert.equal(d.revenue, 160);
  assert.equal(d.avgTicket, 80);
  assert.equal(d.profit, null);       // vendedor: sin costos
  // conversión de las cotizaciones del mes: 1 PO (#1) y 1 perdida (#4)
  assert.equal(d.conversion, 0.5);
});

test('por tipo de cliente y categoría, de mayor a menor', () => {
  const d = dashboardData(rows, null, { period: '3m', now, empty: 'Sin dato' });
  assert.deepEqual(d.byType.map((g) => [g.key, g.count, g.revenue]), [['Empresa', 2, 140], ['Individual', 1, 60]]);
  assert.ok(Math.abs(d.byType[0].share - 0.7) < 1e-9);
  assert.deepEqual(d.byCategory.map((g) => g.key), ['Marketing', 'Geek']);
  assert.deepEqual(d.byMonth.map((m) => m.revenue), [40, 0, 160]);
});

test('todo el historial: serie desde la primera PO, con meses vacíos en cero', () => {
  const d = dashboardData(rows, null, { period: 'all', now, empty: 'Sin dato' });
  assert.equal(d.byMonth.length, 13);
  assert.equal(d.byMonth[0].revenue, 500);
  assert.equal(d.byType[0].key, 'Empresa');
  assert.equal(d.byCategory[0].key, 'Sin dato'); // #6 no tiene categoría
});

test('admin: ganancia y margen con los costos guardados', () => {
  const privs = { 1: { cost: 30, extras: 5, feePct: 0 }, 2: { cost: 20, extras: 0, feePct: 0.05 } };
  const d = dashboardData(rows, privs, { period: 'month', now });
  assert.equal(d.profit, 65 + 37);
  assert.ok(Math.abs(d.margin - 102 / 160) < 1e-9);
});
