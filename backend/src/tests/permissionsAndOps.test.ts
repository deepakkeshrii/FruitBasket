import './setup/testEnv.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { closePool } from '../db/pool.js';
import { createClient, loginAs, productBySku, uniqueEmail } from './setup/client.js';

after(() => closePool());

const today = new Date().toISOString().slice(0, 10);

describe('Role-based permissions', () => {
  const matrix: [string, string, number][] = [
    // [email, GET path, expected status]
    ['delivery@fruitbasket.test', '/admin/orders', 403],
    ['delivery@fruitbasket.test', '/admin/dashboard', 403],
    ['customer@example.com', '/inventory', 403],
    ['customer@example.com', '/admin/reports/sales', 403],
    ['accounts@fruitbasket.test', '/admin/reports/sales', 200],
    ['accounts@fruitbasket.test', '/admin/reports/cod', 200],
    ['accounts@fruitbasket.test', '/inventory', 403],
    ['orchard@fruitbasket.test', '/orchard/harvests', 200],
    ['orchard@fruitbasket.test', '/suppliers', 403],
    ['procurement@fruitbasket.test', '/suppliers', 200],
    ['procurement@fruitbasket.test', '/admin/customers', 403],
    ['wholesale.manager@fruitbasket.test', '/wholesale/applications', 200],
    ['staff@fruitbasket.test', '/admin/orders', 200],
    ['staff@fruitbasket.test', '/admin/staff', 403],
    ['admin@fruitbasket.test', '/admin/staff', 403],
    ['admin@fruitbasket.test', '/admin/audit-logs', 200],
    ['superadmin@fruitbasket.test', '/admin/staff', 200],
  ];
  for (const [email, path, expected] of matrix) {
    it(`${email.split('@')[0]} → GET ${path} = ${expected}`, async () => {
      const client = await loginAs(email);
      assert.equal((await client.get(path)).status, expected);
    });
  }

  it('anonymous users get 401 on protected endpoints', async () => {
    const anon = await createClient();
    for (const path of ['/admin/dashboard', '/inventory', '/orders', '/cart']) {
      assert.equal((await anon.get(path)).status, 401, path);
    }
  });

  it('super admin can create staff; role changes take effect immediately', async () => {
    const sa = await loginAs('superadmin@fruitbasket.test');
    const email = uniqueEmail('newstaff');
    const created = await sa.post('/admin/staff', { fullName: 'New Picker', email, phone: '9876511111', password: 'Secret123', roles: ['delivery_staff'] });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const person = await loginAs(email, 'Secret123');
    assert.equal((await person.get('/delivery/assignments')).status, 200);
    assert.equal((await sa.patch(`/admin/staff/${created.body.data.id}`, { roles: ['accountant'] })).status, 200);
    assert.equal((await person.get('/auth/me')).status, 401, 'sessions revoked on role change');
    const again = await loginAs(email, 'Secret123');
    assert.equal((await again.get('/delivery/assignments')).status, 403);
    assert.equal((await again.get('/admin/reports/sales')).status, 200);
  });

  it('customers cannot be given staff roles via the staff API by non-super-admins', async () => {
    const admin = await loginAs('admin@fruitbasket.test');
    const res = await admin.post('/admin/staff', { fullName: 'Sneaky', email: uniqueEmail('x'), phone: '9876511112', password: 'Secret123', roles: ['super_admin'] });
    assert.equal(res.status, 403);
  });
});

describe('Inventory, orchard and procurement', () => {
  it('records an orchard harvest as a new batch and increases stock', async () => {
    const orchard = await loginAs('orchard@fruitbasket.test');
    const apple = await productBySku('APL-GL-KG');
    const res = await orchard.post('/orchard/harvests', { productId: apple.id, orchardBlock: 'Block C', harvestDate: today, quantity: 120, grade: 'Grade A', brixLevel: 13.2 });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const after = await productBySku('APL-GL-KG');
    assert.equal(after.stock.available, apple.stock.available + 120);
  });

  it('rejects harvest records for externally procured fruit', async () => {
    const orchard = await loginAs('orchard@fruitbasket.test');
    const orange = await productBySku('CIT-NAG-KG');
    const res = await orchard.post('/orchard/harvests', { productId: orange.id, orchardBlock: 'X', harvestDate: today, quantity: 10, grade: 'A' });
    assert.equal(res.status, 422);
  });

  it('creates, receives and pays a purchase order', async () => {
    const pm = await loginAs('procurement@fruitbasket.test');
    const suppliers = await pm.get('/suppliers');
    const supplierId = suppliers.body.data[0].id;
    const guava = await productBySku('TRP-GUA-KG');
    const po = await pm.post('/procurement/orders', { supplierId, orderDate: today, items: [{ productId: guava.id, quantity: 40, unitCost: 50 }] });
    assert.equal(po.status, 201, JSON.stringify(po.body));
    assert.equal(po.body.data.totalCost, 2000);

    const received = await pm.post(`/procurement/orders/${po.body.data.id}/receive`);
    assert.equal(received.status, 200);
    assert.equal(received.body.data.status, 'received');
    assert.ok(received.body.data.items[0].batchCode);
    assert.equal((await productBySku('TRP-GUA-KG')).stock.available, guava.stock.available + 40);
    assert.equal((await pm.post(`/procurement/orders/${po.body.data.id}/receive`)).status, 422, 'cannot receive twice');

    const accountant = await loginAs('accounts@fruitbasket.test');
    const over = await accountant.post(`/procurement/orders/${po.body.data.id}/payments`, { amount: 2500, paidOn: today, method: 'upi' });
    assert.equal(over.status, 422);
    const part = await accountant.post(`/procurement/orders/${po.body.data.id}/payments`, { amount: 500, paidOn: today, method: 'upi' });
    assert.equal(part.body.data.paymentStatus, 'partial');
    const rest = await accountant.post(`/procurement/orders/${po.body.data.id}/payments`, { amount: 1500, paidOn: today, method: 'cash' });
    assert.equal(rest.body.data.paymentStatus, 'paid');
  });

  it('refuses to procure own-orchard products from suppliers', async () => {
    const pm = await loginAs('procurement@fruitbasket.test');
    const suppliers = await pm.get('/suppliers');
    const apple = await productBySku('APL-RD-KG');
    const res = await pm.post('/procurement/orders', { supplierId: suppliers.body.data[0].id, orderDate: today, items: [{ productId: apple.id, quantity: 10, unitCost: 50 }] });
    assert.equal(res.status, 422);
  });

  it('adjusts stock with a reason, refuses to go negative, and writes the audit log', async () => {
    const mgr = await loginAs('inventory@fruitbasket.test');
    const papaya = await productBySku('TRP-PAP-PC');
    const tooMuch = await mgr.post('/inventory/adjustments', { productId: papaya.id, type: 'spoilage', quantityChange: -(papaya.stock.available + 5), reason: 'Rotten' });
    assert.equal(tooMuch.status, 409);
    const ok = await mgr.post('/inventory/adjustments', { productId: papaya.id, type: 'spoilage', quantityChange: -1, reason: 'Damaged in transit' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.data.quantityOnHand, papaya.stock.available - 1);
    const admin = await loginAs('admin@fruitbasket.test');
    const logs = await admin.get('/admin/audit-logs?action=inventory.spoilage');
    assert.ok(logs.body.data.some((l: { entityId: string }) => l.entityId === String(papaya.id)));
  });

  it('serves the dashboard and reports', async () => {
    const admin = await loginAs('admin@fruitbasket.test');
    const dash = await admin.get('/admin/dashboard');
    assert.equal(dash.status, 200);
    assert.ok(dash.body.totals.totalOrders > 0);
    assert.equal(dash.body.salesLast14Days.length, 14);
    for (const path of ['sales?period=daily', 'sales?period=weekly', 'sales?period=monthly', 'products', 'inventory', 'procurement', 'cod', 'wholesale', 'expenses']) {
      const r = await admin.get(`/admin/reports/${path}`);
      assert.equal(r.status, 200, path);
    }
    const bad = await admin.get('/admin/reports/sales?from=2026-12-31&to=2026-01-01');
    assert.equal(bad.status, 400);
  });
});

describe('Error handling', () => {
  it('returns JSON 404 for unknown routes', async () => {
    const client = await createClient();
    const res = await client.get('/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });

  it('returns 400 for malformed JSON', async () => {
    const client = await createClient();
    const res = await client.agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', client.csrf)
      .set('Content-Type', 'application/json')
      .send('{"email": ');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_JSON');
  });

  it('returns 400 for invalid path ids instead of crashing', async () => {
    const client = await loginAs('customer@example.com');
    assert.equal((await client.get('/orders/abc')).status, 400);
  });

  it('treats SQL injection attempts in search as plain text', async () => {
    const client = await createClient();
    const res = await client.get(`/products?search=${encodeURIComponent("' OR 1=1; DROP TABLE products; --")}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 0);
    assert.ok((await client.get('/products')).body.data.length > 0, 'products table intact');
  });
});
