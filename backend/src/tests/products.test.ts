import './setup/testEnv.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { closePool } from '../db/pool.js';
import { createClient, loginAs } from './setup/client.js';

after(() => closePool());

const validProduct = (sku: string, extra: Record<string, unknown> = {}) => ({
  categoryId: 2, sku, name: `Test Fruit ${sku}`, sourceType: 'procured', unit: 'kg', price: 100, compareAtPrice: 120,
  minOrderQty: 1, qtyStep: 1, isActive: true, ...extra,
});

// 1x1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('Product APIs', () => {
  it('lists active products with pagination metadata', async () => {
    const client = await createClient();
    const res = await client.get('/products?limit=5&page=2');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 5);
    assert.equal(res.body.meta.page, 2);
    assert.ok(res.body.meta.total >= 20);
    const p = res.body.data[0];
    for (const key of ['id', 'name', 'slug', 'price', 'unit', 'stock', 'category', 'sourceType', 'wholesale']) assert.ok(key in p, key);
  });

  it('filters by source, category, search and sale status', async () => {
    const client = await createClient();
    const orchard = await client.get('/products?source=orchard&limit=50');
    assert.ok(orchard.body.data.length > 0);
    assert.ok(orchard.body.data.every((p: { sourceType: string }) => p.sourceType === 'orchard'));

    const citrus = await client.get('/products?category=citrus&limit=50');
    assert.ok(citrus.body.data.length > 0);
    assert.ok(citrus.body.data.every((p: { category: { slug: string } }) => p.category.slug === 'citrus'));

    const search = await client.get('/products?search=mango');
    assert.ok(search.body.data.length >= 2);
    assert.ok(search.body.data.every((p: { name: string }) => /mango/i.test(p.name)));

    const sale = await client.get('/products?onSale=true&limit=50');
    assert.ok(sale.body.data.every((p: { compareAtPrice: number; price: number }) => p.compareAtPrice > p.price));
  });

  it('sorts by price', async () => {
    const client = await createClient();
    const res = await client.get('/products?sort=price_asc&limit=50');
    const prices = res.body.data.map((p: { price: number }) => p.price);
    assert.deepEqual(prices, [...prices].sort((a: number, b: number) => a - b));
  });

  it('rejects invalid query parameters', async () => {
    const client = await createClient();
    assert.equal((await client.get('/products?sort=cheapest')).status, 400);
    assert.equal((await client.get('/products?limit=1000')).status, 400);
  });

  it('gets product details by slug with images, and 404s for unknown products', async () => {
    const client = await createClient();
    const res = await client.get('/products/royal-delicious-apple');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.sourceType, 'orchard');
    assert.ok(res.body.data.images.length >= 1);
    assert.equal(res.body.data.wholesale.eligible, true);
    assert.deepEqual(res.body.data.wholesale.tiers, [], 'wholesale prices hidden from the public');
    assert.equal((await client.get('/products/no-such-fruit')).status, 404);
    const related = await client.get('/products/royal-delicious-apple/related');
    assert.equal(related.status, 200);
    assert.ok(related.body.data.length > 0);
  });

  it('only lets authorised staff create products', async () => {
    const anon = await createClient();
    assert.equal((await anon.post('/products', validProduct('ANON-1'))).status, 401);
    const customer = await loginAs('customer@example.com');
    assert.equal((await customer.post('/products', validProduct('CUST-1'))).status, 403);
    const delivery = await loginAs('delivery@fruitbasket.test');
    assert.equal((await delivery.post('/products', validProduct('DEL-1'))).status, 403);
  });

  it('creates, updates and deactivates a product (inventory manager)', async () => {
    const mgr = await loginAs('inventory@fruitbasket.test');
    const sku = `TST-${Date.now()}`;
    const created = await mgr.post('/products', validProduct(sku, { lowStockThreshold: 7 }));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.data.id;
    assert.equal(created.body.data.stock.available, 0);
    assert.equal(created.body.data.slug, `test-fruit-${sku.toLowerCase()}`);

    const updated = await mgr.put(`/products/${id}`, validProduct(sku, { price: 90, compareAtPrice: null, name: 'Renamed Fruit' }));
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.price, 90);

    assert.equal((await mgr.delete(`/products/${id}`)).status, 204);
    const anon = await createClient();
    assert.equal((await anon.get(`/products/${id}`)).status, 404, 'inactive products are hidden from shoppers');
    assert.equal((await mgr.get(`/products/${id}`)).status, 200, 'but visible to staff');
  });

  it('validates product input', async () => {
    const mgr = await loginAs('inventory@fruitbasket.test');
    const res = await mgr.post('/products', validProduct('BAD SKU!', { price: 100, compareAtPrice: 80, unit: 'litre' }));
    assert.equal(res.status, 400);
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    assert.ok(paths.includes('sku'));
    assert.ok(paths.includes('unit'));
    const dup = await mgr.post('/products', validProduct('APL-RD-KG'));
    assert.equal(dup.status, 409, 'duplicate SKU');
  });

  it('rejects non-image uploads by content, not by extension', async () => {
    const mgr = await loginAs('inventory@fruitbasket.test');
    const res = await mgr
      .raw('post', '/products/1/images')
      .attach('images', Buffer.from('<?php echo 1; ?>'), { filename: 'evil.jpg', contentType: 'image/jpeg' });
    assert.equal(res.status, 400);
    assert.match(res.body.error.message, /not a valid/i);
  });

  it('accepts a real PNG upload and allows deleting it', async () => {
    const mgr = await loginAs('inventory@fruitbasket.test');
    const res = await mgr.raw('post', '/products/2/images').attach('images', PNG, { filename: 'pic.png', contentType: 'image/png' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const img = res.body.data.images.find((i: { url: string }) => i.url.startsWith('/uploads/products/'));
    assert.ok(img);
    const served = await mgr.agent.get(img.url);
    assert.equal(served.status, 200);
    assert.equal((await mgr.delete(`/products/2/images/${img.id}`)).status, 200);
  });
});
