import assert from 'node:assert/strict';
import { checkout, loginAs, newCustomer, productBySku } from './client.js';

/**
 * Creates a brand-new customer who really receives `quantity` of the product: order placed, packed,
 * assigned, dispatched and delivered with cash collected. Returns the customer client and ids.
 */
export async function customerWhoReceived(sku: string, quantity = 3) {
  const { client, email, userId } = await newCustomer();
  const product = await productBySku(sku);
  const add = await client.post('/cart/items', { productId: product.id, quantity });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  const order = (await checkout(client)).body.data;
  const staff = await loginAs('staff@fruitbasket.test');
  for (const status of ['confirmed', 'processing', 'packed']) {
    assert.equal((await staff.patch(`/orders/${order.id}/status`, { status })).status, 200);
  }
  const delivery = await loginAs('delivery@fruitbasket.test');
  const riderId = (await delivery.get('/auth/me')).body.user.id as number;
  assert.equal((await staff.post(`/orders/${order.id}/assign`, { deliveryStaffId: riderId })).status, 200);
  const assignment = (await delivery.get('/delivery/assignments')).body.data.find((a: { order: { id: number } }) => a.order.id === order.id);
  assert.ok(assignment);
  assert.equal((await delivery.post(`/delivery/assignments/${assignment.assignmentId}/start`)).status, 200);
  const done = await delivery.post(`/delivery/assignments/${assignment.assignmentId}/complete`, {
    delivered: true,
    cashCollected: true,
    amountCollected: order.totals.grandTotal,
  });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  return { client, email, userId, product, order, staff };
}
