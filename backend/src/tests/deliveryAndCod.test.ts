import './setup/testEnv.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { closePool } from '../db/pool.js';
import { checkout, loginAs, newCustomer, productBySku, type Client } from './setup/client.js';

after(() => closePool());

/** Place an order and move it to "packed" with a delivery assignment. Returns ids. */
async function packedOrderAssignedTo(deliveryEmail: string) {
  const { client } = await newCustomer();
  const apple = await productBySku('APL-RD-KG');
  await client.post('/cart/items', { productId: apple.id, quantity: 3 });
  const order = (await checkout(client)).body.data;
  const staff = await loginAs('staff@fruitbasket.test');
  for (const status of ['confirmed', 'processing', 'packed']) {
    const r = await staff.patch(`/orders/${order.id}/status`, { status });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  const staffList = await staff.get('/delivery/staff');
  const person = staffList.body.data.find((s: { id: number; fullName: string }) => s.fullName && s.id);
  const delivery = await loginAs(deliveryEmail);
  const me = await delivery.get('/auth/me');
  const assign = await staff.post(`/orders/${order.id}/assign`, { deliveryStaffId: me.body.user.id });
  assert.equal(assign.status, 200, JSON.stringify(assign.body));
  assert.ok(person);
  const assignments = await delivery.get('/delivery/assignments');
  const assignment = assignments.body.data.find((a: { order: { id: number } }) => a.order.id === order.id);
  assert.ok(assignment, 'assignment visible to the delivery person');
  return { order, assignmentId: assignment.assignmentId as number, delivery, customer: client, staff };
}

async function start(delivery: Client, assignmentId: number) {
  const r = await delivery.post(`/delivery/assignments/${assignmentId}/start`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

describe('Delivery workflow and COD collection', () => {
  it('records cash collected at delivery', async () => {
    const { order, assignmentId, delivery, customer } = await packedOrderAssignedTo('delivery@fruitbasket.test');
    await start(delivery, assignmentId);
    assert.equal((await customer.get(`/orders/${order.id}`)).body.data.status, 'out_for_delivery');

    const res = await delivery.post(`/delivery/assignments/${assignmentId}/complete`, { delivered: true, cashCollected: true, amountCollected: order.totals.grandTotal });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const final = (await customer.get(`/orders/${order.id}`)).body.data;
    assert.equal(final.status, 'delivered');
    assert.equal(final.paymentStatus, 'collected');
    assert.equal(final.payment.amountCollected, order.totals.grandTotal);
    assert.ok(final.deliveredAt);
    assert.equal(final.canRequestReturn, true);
  });

  it('rejects a collected amount that does not match the order total', async () => {
    const { order, assignmentId, delivery } = await packedOrderAssignedTo('delivery@fruitbasket.test');
    await start(delivery, assignmentId);
    const res = await delivery.post(`/delivery/assignments/${assignmentId}/complete`, { delivered: true, cashCollected: true, amountCollected: order.totals.grandTotal - 10 });
    assert.equal(res.status, 422);
  });

  it('records "not collected" when the customer does not pay', async () => {
    const { order, assignmentId, delivery, staff } = await packedOrderAssignedTo('delivery@fruitbasket.test');
    await start(delivery, assignmentId);
    const res = await delivery.post(`/delivery/assignments/${assignmentId}/complete`, { delivered: true, cashCollected: false, notes: 'Will pay at store' });
    assert.equal(res.status, 200);
    const detail = (await staff.get(`/orders/${order.id}`)).body.data;
    assert.equal(detail.paymentStatus, 'failed');
    // The accountant can later reconcile cash paid at the store; customers cannot.
    const customer = await loginAs('customer@example.com');
    assert.equal((await customer.patch(`/orders/${order.id}/payment`, { status: 'collected' })).status, 403);
    const accountant = await loginAs('accounts@fruitbasket.test');
    const fix = await accountant.patch(`/orders/${order.id}/payment`, { status: 'collected', notes: 'Paid at counter' });
    assert.equal(fix.status, 200, JSON.stringify(fix.body));
    assert.equal(fix.body.data.paymentStatus, 'collected');
    const twice = await accountant.patch(`/orders/${order.id}/payment`, { status: 'collected' });
    assert.equal(twice.status, 422, 'already settled');
  });

  it('returns a failed delivery attempt to "packed" with payment still pending', async () => {
    const { order, assignmentId, delivery, staff } = await packedOrderAssignedTo('delivery@fruitbasket.test');
    await start(delivery, assignmentId);
    const res = await delivery.post(`/delivery/assignments/${assignmentId}/complete`, { delivered: false, cashCollected: false, notes: 'Door locked' });
    assert.equal(res.status, 200);
    const detail = (await staff.get(`/orders/${order.id}`)).body.data;
    assert.equal(detail.status, 'packed');
    assert.equal(detail.paymentStatus, 'pending');
  });

  it('does not allow cash collection on an undelivered order (validation)', async () => {
    const { assignmentId, delivery } = await packedOrderAssignedTo('delivery@fruitbasket.test');
    await start(delivery, assignmentId);
    const res = await delivery.post(`/delivery/assignments/${assignmentId}/complete`, { delivered: false, cashCollected: true });
    assert.equal(res.status, 400);
  });

  it('prevents another delivery person from completing someone else’s assignment', async () => {
    const { assignmentId, delivery } = await packedOrderAssignedTo('delivery@fruitbasket.test');
    await start(delivery, assignmentId);
    const other = await loginAs('delivery2@fruitbasket.test');
    const res = await other.post(`/delivery/assignments/${assignmentId}/complete`, { delivered: true, cashCollected: true });
    assert.equal(res.status, 404);
  });

  it('refunds collected cash when a return is completed', async () => {
    const { order, assignmentId, delivery, customer, staff } = await packedOrderAssignedTo('delivery2@fruitbasket.test');
    await start(delivery, assignmentId);
    await delivery.post(`/delivery/assignments/${assignmentId}/complete`, { delivered: true, cashCollected: true });
    const ret = await customer.post(`/orders/${order.id}/returns`, { reason: 'Apples were bruised' });
    assert.equal(ret.status, 201, JSON.stringify(ret.body));
    const dup = await customer.post(`/orders/${order.id}/returns`, { reason: 'Again please' });
    assert.equal(dup.status, 409);

    const list = await staff.get('/returns?status=requested');
    const r = list.body.data.find((x: { orderId: number }) => x.orderId === order.id);
    const done = await staff.patch(`/returns/${r.id}`, { status: 'completed', restock: false, resolutionNote: 'Refunded in cash' });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const final = (await customer.get(`/orders/${order.id}`)).body.data;
    assert.equal(final.status, 'returned');
    assert.equal(final.paymentStatus, 'refunded');
    assert.equal(final.payment.amountRefunded, order.totals.grandTotal);
  });

  it('only delivery staff can use delivery endpoints', async () => {
    const customer = await loginAs('customer@example.com');
    assert.equal((await customer.get('/delivery/assignments')).status, 403);
    const accountant = await loginAs('accounts@fruitbasket.test');
    assert.equal((await accountant.get('/delivery/assignments')).status, 403);
  });
});
