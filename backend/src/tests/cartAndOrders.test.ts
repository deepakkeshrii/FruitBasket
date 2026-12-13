import './setup/testEnv.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { closePool, pool, queryOne } from '../db/pool.js';
import { checkout, createClient, idemKey, loginAs, newCustomer, productBySku } from './setup/client.js';

after(() => closePool());

const onHand = async (productId: number) =>
  Number((await queryOne<{ q: number }>(pool, 'SELECT quantity_on_hand AS q FROM inventory WHERE product_id = ?', [productId]))!.q);

describe('Cart operations', () => {
  it('requires login', async () => {
    const anon = await createClient();
    assert.equal((await anon.get('/cart')).status, 401);
  });

  it('adds, merges quantities, updates and removes items with server-side prices', async () => {
    const { client } = await newCustomer();
    const apple = await productBySku('APL-RD-KG');
    let res = await client.post('/cart/items', { productId: apple.id, quantity: 1.5 });
    assert.equal(res.status, 201);
    res = await client.post('/cart/items', { productId: apple.id, quantity: 1, price: 1 });
    const line = res.body.data.items[0];
    assert.equal(line.quantity, 2.5, 'adding the same product increases quantity');
    assert.equal(line.unitPrice, apple.price, 'client-supplied price is ignored');
    assert.equal(line.lineTotal, Math.round(apple.price * 2.5 * 100) / 100);

    res = await client.put(`/cart/items/${line.id}`, { quantity: 3 });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.subtotal, apple.price * 3);
    assert.equal(res.body.data.deliveryFee, 0, 'free delivery above threshold');

    res = await client.delete(`/cart/items/${line.id}`);
    assert.equal(res.body.data.items.length, 0);
  });

  it('enforces quantity step, minimum, maximum and stock', async () => {
    const { client } = await newCustomer();
    const apple = await productBySku('APL-RD-KG'); // min 0.5, step 0.5, max 20
    assert.equal((await client.post('/cart/items', { productId: apple.id, quantity: 0.3 })).status, 422);
    assert.equal((await client.post('/cart/items', { productId: apple.id, quantity: 0.75 })).status, 422);
    assert.equal((await client.post('/cart/items', { productId: apple.id, quantity: 25 })).status, 422);
    const mango = await productBySku('MNG-ALP-DZ');
    const tooMany = await client.post('/cart/items', { productId: mango.id, quantity: mango.stock.available + 1 });
    assert.equal(tooMany.status, 422);
    assert.match(tooMany.body.error.message, /left in stock|Maximum/);
  });

  it('merges a guest cart after login, skipping invalid lines', async () => {
    const { client } = await newCustomer();
    const banana = await productBySku('BAN-ROB-DZ');
    const res = await client.post('/cart/merge', { items: [{ productId: banana.id, quantity: 2 }, { productId: 999999, quantity: 1 }] });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.items.length, 1);
    assert.equal(res.body.skipped.length, 1);
  });
});

describe('Order creation and stock deduction', () => {
  it('requires an Idempotency-Key header', async () => {
    const { client } = await newCustomer();
    const res = await client.post('/orders', { contact: { fullName: 'X Y', email: 'x@example.com', phone: '9876543210' }, address: {} });
    assert.equal(res.status, 400);
  });

  it('rejects checkout with an empty cart', async () => {
    const { client } = await newCustomer();
    const res = await checkout(client);
    assert.equal(res.status, 422);
  });

  it('creates an order transactionally: snapshot, stock deducted, payment pending, cart cleared', async () => {
    const { client, userId } = await newCustomer();
    const grapes = await productBySku('GRP-GRN-KG');
    const before = await onHand(grapes.id);
    await client.post('/cart/items', { productId: grapes.id, quantity: 2 });

    const res = await checkout(client);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const order = res.body.data;
    assert.equal(order.status, 'pending');
    assert.equal(order.paymentMethod, 'cod');
    assert.equal(order.paymentStatus, 'pending');
    assert.equal(order.userId, userId);
    assert.equal(order.items[0].unitPrice, grapes.price);
    assert.equal(order.totals.subtotal, grapes.price * 2);
    assert.equal(order.totals.deliveryFee, 40, 'retail delivery fee below free threshold');
    assert.equal(order.totals.grandTotal, grapes.price * 2 + 40);
    assert.equal(order.deliveryAddress.pincode, '110001');
    assert.equal(order.deliveryAddress.line1, '221B Test Street');
    assert.equal(order.payment.status, 'pending');
    assert.equal(order.statusHistory[0].toStatus, 'pending');

    assert.equal(await onHand(grapes.id), before - 2, 'stock deducted');
    assert.equal((await client.get('/cart')).body.data.items.length, 0, 'cart cleared');

    const ledger = await queryOne<{ total: number }>(
      pool,
      `SELECT SUM(quantity_change) AS total FROM inventory_transactions WHERE reference_type = 'order' AND reference_id = ? AND type = 'sale'`,
      [order.id],
    );
    assert.equal(Number(ledger!.total), -2, 'ledger records the sale');
  });

  it('keeps the address snapshot when the customer later edits their address book', async () => {
    const { client } = await newCustomer();
    const addr = await client.post('/account/addresses', {
      fullName: 'Snap Shot', phone: '9876500000', line1: 'Old Street 1', city: 'Delhi', state: 'Delhi', pincode: '110002',
    });
    const banana = await productBySku('BAN-ROB-DZ');
    await client.post('/cart/items', { productId: banana.id, quantity: 2 });
    const res = await client
      .post('/orders', { contact: { fullName: 'Snap Shot', email: 'snap@example.com', phone: '9876500000' }, addressId: addr.body.data.id })
      .set('Idempotency-Key', idemKey());
    assert.equal(res.status, 201, JSON.stringify(res.body));
    await client.put(`/account/addresses/${addr.body.data.id}`, {
      fullName: 'Snap Shot', phone: '9876500000', line1: 'New Avenue 99', city: 'Delhi', state: 'Delhi', pincode: '110003',
    });
    const order = await client.get(`/orders/${res.body.data.id}`);
    assert.equal(order.body.data.deliveryAddress.line1, 'Old Street 1');
    assert.equal(order.body.data.deliveryAddress.pincode, '110002');
  });

  it('does not create a duplicate order when the same submission is retried', async () => {
    const { client } = await newCustomer();
    const banana = await productBySku('BAN-ROB-DZ');
    await client.post('/cart/items', { productId: banana.id, quantity: 2 });
    const before = await onHand(banana.id);
    const key = idemKey();
    const [a, b] = await Promise.all([checkout(client, key), checkout(client, key)]);
    const statuses = [a.status, b.status].sort();
    assert.deepEqual(statuses, [200, 201]);
    assert.equal(a.body.data.id, b.body.data.id, 'same order returned');
    assert.equal(await onHand(banana.id), before - 2, 'stock deducted only once');
    const third = await checkout(client, key);
    assert.equal(third.status, 200);
    assert.equal(third.body.duplicate, true);
  });

  it('prevents overselling when two customers race for the last units', async () => {
    const mgr = await loginAs('inventory@fruitbasket.test');
    const kiwi = await productBySku('EXO-KIW-BX');
    const current = await onHand(kiwi.id);
    // Leave exactly 3 packs in stock.
    if (current > 3) {
      const adj = await mgr.post('/inventory/adjustments', { productId: kiwi.id, quantityChange: -(current - 3), reason: 'Test: set up scarce stock' });
      assert.equal(adj.status, 201, JSON.stringify(adj.body));
    }
    assert.equal(await onHand(kiwi.id), 3);

    const buyers = await Promise.all([newCustomer(), newCustomer()]);
    for (const b of buyers) assert.equal((await b.client.post('/cart/items', { productId: kiwi.id, quantity: 2 })).status, 201);
    const results = await Promise.all(buyers.map((b) => checkout(b.client)));
    const codes = results.map((r) => r.status).sort();
    assert.deepEqual(codes, [201, 409], `expected one success and one stock conflict, got ${codes}`);
    assert.equal(await onHand(kiwi.id), 1, 'stock never goes negative');
  });

  it('hides other customers’ orders (404) and lists only own orders', async () => {
    const owner = await newCustomer();
    const banana = await productBySku('BAN-ROB-DZ');
    await owner.client.post('/cart/items', { productId: banana.id, quantity: 2 });
    const order = (await checkout(owner.client)).body.data;
    const stranger = await newCustomer();
    assert.equal((await stranger.client.get(`/orders/${order.id}`)).status, 404);
    const mine = await owner.client.get('/orders');
    assert.equal(mine.body.data.length, 1);
    const staff = await loginAs('staff@fruitbasket.test');
    assert.equal((await staff.get(`/orders/${order.id}`)).status, 200, 'staff with orders.view can see it');
  });

  it('lets the customer cancel a pending order and restores stock', async () => {
    const { client } = await newCustomer();
    const orange = await productBySku('CIT-NAG-KG');
    await client.post('/cart/items', { productId: orange.id, quantity: 2 });
    const before = await onHand(orange.id);
    const order = (await checkout(client)).body.data;
    assert.equal(await onHand(orange.id), before - 2);
    const res = await client.post(`/orders/${order.id}/cancel`, { reason: 'Ordered by mistake' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'cancelled');
    assert.equal(res.body.data.paymentStatus, 'failed');
    assert.equal(await onHand(orange.id), before, 'stock restored');
    const again = await client.post(`/orders/${order.id}/cancel`, { reason: 'twice' });
    assert.equal(again.status, 422);
    assert.equal(await onHand(orange.id), before, 'no double restock');
  });

  it('blocks customer cancellation once the order is being processed', async () => {
    const { client } = await newCustomer();
    const orange = await productBySku('CIT-NAG-KG');
    await client.post('/cart/items', { productId: orange.id, quantity: 2 });
    const order = (await checkout(client)).body.data;
    const staff = await loginAs('staff@fruitbasket.test');
    await staff.patch(`/orders/${order.id}/status`, { status: 'confirmed' });
    await staff.patch(`/orders/${order.id}/status`, { status: 'processing' });
    assert.equal((await client.post(`/orders/${order.id}/cancel`, { reason: 'Too late' })).status, 422);
  });

  it('enforces valid status transitions', async () => {
    const { client } = await newCustomer();
    const orange = await productBySku('CIT-NAG-KG');
    await client.post('/cart/items', { productId: orange.id, quantity: 2 });
    const order = (await checkout(client)).body.data;
    const staff = await loginAs('staff@fruitbasket.test');
    assert.equal((await staff.patch(`/orders/${order.id}/status`, { status: 'delivered' })).status, 422);
    assert.equal((await client.patch(`/orders/${order.id}/status`, { status: 'confirmed' })).status, 403, 'customers cannot change status');
    const ok = await staff.patch(`/orders/${order.id}/status`, { status: 'confirmed', note: 'Called customer' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.statusHistory.at(-1).toStatus, 'confirmed');
  });
});
