import './setup/testEnv.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { closePool } from '../db/pool.js';
import { createClient, loginAs, newCustomer, productBySku } from './setup/client.js';
import { customerWhoReceived } from './setup/flow.js';

after(() => closePool());

const SKU = 'APL-RD-KG';
const text = 'Crisp and sweet, packed very carefully. Will definitely order again.';

async function summaryFor(sku: string) {
  const p = await productBySku(sku);
  const guest = await createClient();
  return (await guest.get(`/products/${p.id}/reviews`)).body.summary as { average: number; count: number; distribution: Record<string, number> };
}

describe('Product reviews', () => {
  it('only lets customers who received the product write a review', async () => {
    const { client } = await newCustomer();
    const apple = await productBySku(SKU);

    const eligibility = await client.get(`/products/${apple.id}/reviews/mine`);
    assert.equal(eligibility.status, 200);
    assert.equal(eligibility.body.data.eligible, false);

    const res = await client.post(`/products/${apple.id}/reviews`, { rating: 5, body: text });
    assert.equal(res.status, 403);

    // Guests cannot review at all.
    const guest = await createClient();
    assert.equal((await guest.post(`/products/${apple.id}/reviews`, { rating: 5 })).status, 401);
  });

  it('cannot review a different product than the one that was delivered', async () => {
    const { client } = await customerWhoReceived(SKU);
    const other = await productBySku('BAN-ROB-DZ');
    assert.equal((await client.post(`/products/${other.id}/reviews`, { rating: 4, body: text })).status, 403);
  });

  it('validates the rating and the comment', async () => {
    const { client, product } = await customerWhoReceived(SKU);
    assert.equal((await client.post(`/products/${product.id}/reviews`, { rating: 0 })).status, 400);
    assert.equal((await client.post(`/products/${product.id}/reviews`, { rating: 6 })).status, 400);
    assert.equal((await client.post(`/products/${product.id}/reviews`, { rating: 'five' })).status, 400);
    const short = await client.post(`/products/${product.id}/reviews`, { rating: 4, body: 'ok' });
    assert.equal(short.status, 400);
    assert.ok(short.body.error.details.some((d: { path: string }) => d.path === 'body'));
    assert.equal((await client.post(`/products/${product.id}/reviews`, { rating: 4, body: 'x'.repeat(2001) })).status, 400);
  });

  it('holds a new review for approval, then publishes it with correct totals and no personal data', async () => {
    const before = await summaryFor(SKU);
    const { client, product } = await customerWhoReceived(SKU);

    const created = await client.post(`/products/${product.id}/reviews`, { rating: 5, title: 'Fresh', body: text });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.review.status, 'pending');

    const guest = await createClient();
    let listing = (await guest.get(`/products/${product.id}/reviews?limit=50`)).body;
    assert.equal(listing.summary.count, before.count, 'pending reviews do not count');
    assert.ok(!listing.data.some((r: { body: string }) => r.body === text));

    const staff = await loginAs('staff@fruitbasket.test');
    const queue = await staff.get('/admin/reviews?status=pending&limit=100');
    assert.equal(queue.status, 200);
    const queued = queue.body.data.find((r: { body: string }) => r.body === text);
    assert.ok(queued, 'the new review is in the moderation queue');
    const reviewId = queued.id as number;

    const approve = await staff.patch(`/admin/reviews/${reviewId}`, { status: 'approved' });
    assert.equal(approve.status, 200, JSON.stringify(approve.body));

    listing = (await guest.get(`/products/${product.id}/reviews?limit=50`)).body;
    assert.equal(listing.summary.count, before.count + 1);
    assert.equal(listing.summary.distribution['5'], before.distribution['5']! + 1);
    const published = listing.data.find((r: { id: number }) => r.id === reviewId);
    assert.ok(published);
    assert.equal(published.verifiedPurchase, true);
    assert.match(published.reviewerName, /^Test C\.$/, 'only first name and last initial are public');
    const raw = JSON.stringify(listing);
    assert.ok(!raw.includes('@example.com'), 'no email addresses in public reviews');
    assert.equal(published.userId, undefined);

    // The product itself carries the cached rating.
    const p = (await guest.get(`/products/${product.id}`)).body.data;
    assert.equal(p.rating.count, before.count + 1);
    assert.ok(p.rating.average >= 1 && p.rating.average <= 5);
  });

  it('allows only one review per product, and editing sends it back to moderation', async () => {
    const { client, product } = await customerWhoReceived(SKU);
    const created = await client.post(`/products/${product.id}/reviews`, { rating: 4, body: text });
    const reviewId = created.body.data.review.id as number;
    assert.equal((await client.post(`/products/${product.id}/reviews`, { rating: 5, body: text })).status, 409);

    const staff = await loginAs('staff@fruitbasket.test');
    assert.equal((await staff.patch(`/admin/reviews/${reviewId}`, { status: 'approved' })).status, 200);
    const before = await summaryFor(SKU);

    const edited = await client.put(`/reviews/${reviewId}`, { rating: 2, body: 'Changed my mind after the second batch arrived.' });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.data.review.status, 'pending');
    const after = await summaryFor(SKU);
    assert.equal(after.count, before.count - 1, 'the edited review leaves the published totals until re-approved');

    // Other customers cannot edit or delete it.
    const stranger = (await newCustomer()).client;
    assert.equal((await stranger.put(`/reviews/${reviewId}`, { rating: 1 })).status, 404);
    assert.equal((await stranger.delete(`/reviews/${reviewId}`)).status, 404);
  });

  it('lets staff reject a review and reply to one, and hides rejected reviews', async () => {
    const { client, product } = await customerWhoReceived(SKU);
    const created = await client.post(`/products/${product.id}/reviews`, { rating: 1, body: 'This is spam spam spam, visit my shop instead.' });
    const reviewId = created.body.data.review.id as number;
    const staff = await loginAs('staff@fruitbasket.test');

    assert.equal((await staff.patch(`/admin/reviews/${reviewId}`, { status: 'rejected', note: 'Promotional content' })).status, 200);
    const guest = await createClient();
    assert.ok(!(await guest.get(`/products/${product.id}/reviews?limit=50`)).body.data.some((r: { id: number }) => r.id === reviewId));
    const own = (await client.get(`/products/${product.id}/reviews/mine`)).body.data.review;
    assert.equal(own.status, 'rejected');
    assert.equal(own.moderationNote, 'Promotional content');

    // Approve again and answer it publicly.
    await staff.patch(`/admin/reviews/${reviewId}`, { status: 'approved' });
    const reply = await staff.put(`/admin/reviews/${reviewId}/reply`, { text: 'Thank you, we are sorry about that.' });
    assert.equal(reply.status, 200);
    const shown = (await guest.get(`/products/${product.id}/reviews?limit=50`)).body.data.find((r: { id: number }) => r.id === reviewId);
    assert.equal(shown.reply.text, 'Thank you, we are sorry about that.');
  });

  it('keeps moderation to staff with the right permission', async () => {
    const { client, product } = await customerWhoReceived(SKU);
    const created = await client.post(`/products/${product.id}/reviews`, { rating: 5, body: text });
    const reviewId = created.body.data.review.id as number;

    assert.equal((await client.patch(`/admin/reviews/${reviewId}`, { status: 'approved' })).status, 403);
    assert.equal((await client.get('/admin/reviews')).status, 403);
    const delivery = await loginAs('delivery@fruitbasket.test');
    assert.equal((await delivery.patch(`/admin/reviews/${reviewId}`, { status: 'approved' })).status, 403);
    const inventory = await loginAs('inventory@fruitbasket.test');
    assert.equal((await inventory.get('/admin/reviews')).status, 403);
    assert.equal((await (await createClient()).get('/admin/reviews')).status, 401);
    assert.equal((await (await loginAs('admin@fruitbasket.test')).get('/admin/reviews')).status, 200);
  });

  it('lets a customer delete their own review and recalculates the rating', async () => {
    const { client, product, staff } = await customerWhoReceived(SKU);
    const created = await client.post(`/products/${product.id}/reviews`, { rating: 3, body: 'Fine, nothing special about this batch.' });
    const reviewId = created.body.data.review.id as number;
    await staff.patch(`/admin/reviews/${reviewId}`, { status: 'approved' });
    const before = await summaryFor(SKU);
    assert.equal((await client.delete(`/reviews/${reviewId}`)).status, 204);
    assert.equal((await summaryFor(SKU)).count, before.count - 1);
    // They may write a new one afterwards.
    assert.equal((await client.get(`/products/${product.id}/reviews/mine`)).body.data.review, null);
  });

  it('shows real approved reviews, not canned text, in the homepage testimonials', async () => {
    const { client, product, staff } = await customerWhoReceived(SKU);
    const body = 'Wonderful apples, the best I have had this season.';
    const created = await client.post(`/products/${product.id}/reviews`, { rating: 5, body });
    await staff.patch(`/admin/reviews/${created.body.data.review.id}`, { status: 'approved' });
    const home = (await (await createClient()).get('/home')).body;
    assert.ok(home.testimonials.some((t: { message: string; customerName: string }) => t.message === body && t.customerName === 'Test C.'));
  });
});
