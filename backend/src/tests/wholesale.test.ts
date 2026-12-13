import './setup/testEnv.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { closePool } from '../db/pool.js';
import { checkout, createClient, loginAs, productBySku, uniqueEmail } from './setup/client.js';

after(() => closePool());

describe('Wholesale rules (enforced by the backend)', () => {
  it('approved wholesale buyers use the wholesale channel and see tier prices', async () => {
    const ws = await loginAs('wholesale@example.com');
    const me = await ws.get('/auth/me');
    assert.equal(me.body.user.channel, 'wholesale');
    const product = await ws.get('/products/royal-delicious-apple');
    assert.ok(product.body.data.wholesale.tiers.length >= 2);
  });

  it('rejects externally procured fruit for wholesale buyers', async () => {
    const ws = await loginAs('wholesale@example.com');
    await ws.delete('/cart');
    const orange = await productBySku('CIT-NAG-KG');
    const res = await ws.post('/cart/items', { productId: orange.id, quantity: 50 });
    assert.equal(res.status, 422);
    assert.match(res.body.error.message, /own-orchard apples/i);
  });

  it('enforces the wholesale minimum quantity and applies tier pricing', async () => {
    const ws = await loginAs('wholesale@example.com');
    await ws.delete('/cart');
    const apple = await productBySku('APL-RD-KG');
    const small = await ws.post('/cart/items', { productId: apple.id, quantity: 5 });
    assert.equal(small.status, 422);
    assert.match(small.body.error.message, /Minimum wholesale order/i);

    const tier1 = await ws.post('/cart/items', { productId: apple.id, quantity: 20 });
    assert.equal(tier1.status, 201, JSON.stringify(tier1.body));
    assert.equal(tier1.body.data.items[0].unitPrice, 155);
    const tier2 = await ws.put(`/cart/items/${tier1.body.data.items[0].id}`, { quantity: 50 });
    assert.equal(tier2.body.data.items[0].unitPrice, 145);
    assert.equal(tier2.body.data.deliveryFee, 0);

    const order = await checkout(ws);
    assert.equal(order.status, 201, JSON.stringify(order.body));
    assert.equal(order.body.data.channel, 'wholesale');
    assert.equal(order.body.data.items[0].unitPrice, 145);
    assert.equal(order.body.data.totals.grandTotal, 145 * 50);
  });

  it('re-validates at checkout even if a procured product reached the cart', async () => {
    // Simulate a stale cart line (e.g. added before the account was approved).
    const { cartRepository } = await import('../repositories/cartRepository.js');
    const ws = await loginAs('hotel.mountview@example.com');
    await ws.delete('/cart');
    const me = await ws.get('/auth/me');
    const grapes = await productBySku('GRP-GRN-KG');
    const cartId = await cartRepository.ensureCart(me.body.user.id);
    await cartRepository.upsertItem(cartId, grapes.id, 30);
    const cart = await ws.get('/cart');
    assert.equal(cart.body.data.canCheckout, false);
    const res = await checkout(ws);
    assert.equal(res.status, 422);
    await ws.delete('/cart');
  });

  it('pending wholesale applicants shop at retail prices until approved', async () => {
    const client = await createClient();
    const email = uniqueEmail('ws');
    const reg = await client.post('/auth/register/wholesale', {
      fullName: 'New Trader', email, phone: '9876512345', password: 'Secret123', businessName: `Trader ${Date.now()}`,
      businessType: 'retailer', businessAddress: '1 Market Road', city: 'Delhi', state: 'Delhi', pincode: '110006',
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    assert.equal(reg.body.user.channel, 'retail');
    assert.equal(reg.body.user.wholesale.status, 'pending');

    const orange = await productBySku('CIT-NAG-KG');
    assert.equal((await client.post('/cart/items', { productId: orange.id, quantity: 2 })).status, 201, 'retail purchase allowed');

    const customer = await loginAs('customer@example.com');
    assert.equal((await customer.patch(`/wholesale/applications/${reg.body.user.id}`, { status: 'approved' })).status, 403);

    const mgr = await loginAs('wholesale.manager@fruitbasket.test');
    const approve = await mgr.patch(`/wholesale/applications/${reg.body.user.id}`, { status: 'approved', notes: 'GST verified' });
    assert.equal(approve.status, 200, JSON.stringify(approve.body));
    const me = await client.get('/auth/me');
    assert.equal(me.body.user.channel, 'wholesale');
    assert.equal((await client.get('/cart')).body.data.items.length, 0, 'cart cleared when switching channel');
  });

  it('refuses wholesale pricing on externally procured products', async () => {
    const mgr = await loginAs('wholesale.manager@fruitbasket.test');
    const orange = await productBySku('CIT-NAG-KG');
    const res = await mgr.put(`/wholesale/pricing/${orange.id}`, { tiers: [{ minQuantity: 20, pricePerUnit: 100 }] });
    assert.equal(res.status, 422);
    const apple = await productBySku('APL-GS-KG');
    const ok = await mgr.put(`/wholesale/pricing/${apple.id}`, { tiers: [{ minQuantity: 25, pricePerUnit: 230 }, { minQuantity: 60, pricePerUnit: 220 }] });
    assert.equal(ok.status, 200);
    const tooHigh = await mgr.put(`/wholesale/pricing/${apple.id}`, { tiers: [{ minQuantity: 25, pricePerUnit: 9999 }] });
    assert.equal(tooHigh.status, 422);
  });
});
