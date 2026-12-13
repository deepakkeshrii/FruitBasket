import './setup/testEnv.js';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { closePool } from '../db/pool.js';
import { hub } from '../realtime/hub.js';
import { app, idemKey, PASSWORD } from './setup/client.js';

let server: http.Server;
let base = '';
const openStreams: AbortController[] = [];

before(async () => {
  server = http.createServer(app).listen(0);
  await new Promise<void>((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
});

after(async () => {
  for (const c of openStreams) c.abort();
  hub.closeAll();
  await new Promise<void>((r) => server.close(() => r()));
  await closePool();
});

/** A cookie-keeping API session over real HTTP (needed because SSE needs a real, open connection). */
async function session(email: string) {
  const jar = new Map<string, string>();
  const absorb = (res: Response) => {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const [k, ...v] = pair!.split('=');
      jar.set(k!, v.join('='));
    }
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  absorb(await fetch(`${base}/auth/csrf`));
  const call = async (method: string, path: string, body?: object, headers: Record<string, string> = {}) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: cookie(), 'X-CSRF-Token': jar.get('fb_csrf') ?? '', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    absorb(res);
    return { status: res.status, body: res.status === 204 ? null : await res.json().catch(() => null) };
  };
  const login = await call('POST', '/auth/login', { email, password: PASSWORD });
  assert.equal(login.status, 200, `login ${email}`);
  return { call, cookie, userId: login.body.user.id as number };
}

interface Received {
  type: string;
  data: Record<string, any>;
}

/** Opens /events and collects events. `closed` resolves when the server ends the stream. */
async function openStream(cookie: string) {
  const ctrl = new AbortController();
  openStreams.push(ctrl);
  const res = await fetch(`${base}/events`, { headers: { Cookie: cookie, Accept: 'text/event-stream' }, signal: ctrl.signal });
  const events: Received[] = [];
  const waiters: { type: string; resolve: (e: Received) => void }[] = [];
  let closed = false;
  const closedPromise = (async () => {
    if (!res.body) return;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const type = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (!type || !data) continue;
          const e = { type, data: JSON.parse(data) };
          events.push(e);
          for (const w of [...waiters]) if (w.type === e.type) { waiters.splice(waiters.indexOf(w), 1); w.resolve(e); }
        }
      }
    } catch {
      /* aborted */
    }
    closed = true;
  })();
  const waitFor = (type: string, ms = 4000) =>
    new Promise<Received>((resolve, reject) => {
      const existing = events.find((e) => e.type === type);
      if (existing) return resolve(existing);
      const t = setTimeout(() => reject(new Error(`timed out waiting for "${type}" (got: ${events.map((e) => e.type).join(', ') || 'nothing'})`)), ms);
      waiters.push({ type, resolve: (e) => { clearTimeout(t); resolve(e); } });
    });
  const nothing = async (type: string, ms = 700) => {
    await new Promise((r) => setTimeout(r, ms));
    return !events.some((e) => e.type === type);
  };
  const ready = await waitFor('ready');
  assert.ok(ready);
  return { res, events, waitFor, nothing, closed: () => closed, closedPromise, abort: () => ctrl.abort() };
}

async function placeOrder(customer: Awaited<ReturnType<typeof session>>) {
  const add = await customer.call('POST', '/cart/items', { productId: await appleId(customer), quantity: 3 });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  const res = await customer.call(
    'POST',
    '/orders',
    {
      contact: { fullName: 'Priya Sharma', email: 'customer@example.com', phone: '9810000001' },
      address: { fullName: 'Priya Sharma', phone: '9810000001', line1: '12 Green Park', city: 'New Delhi', state: 'Delhi', pincode: '110016', saveToAddressBook: false },
    },
    { 'Idempotency-Key': idemKey() },
  );
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data as { id: number; orderNumber: string };
}

async function appleId(s: Awaited<ReturnType<typeof session>>) {
  const res = await s.call('GET', '/products?search=APL-RD-KG&limit=5');
  return res.body.data.find((p: { sku: string }) => p.sku === 'APL-RD-KG').id as number;
}

describe('Real-time updates (Server-Sent Events)', () => {
  it('requires a login to open the stream', async () => {
    const res = await fetch(`${base}/events`);
    assert.equal(res.status, 401);
  });

  it('sends the response headers a streaming proxy needs', async () => {
    const s = await session('customer@example.com');
    const stream = await openStream(s.cookie());
    assert.match(stream.res.headers.get('content-type') ?? '', /text\/event-stream/);
    assert.match(stream.res.headers.get('cache-control') ?? '', /no-transform/);
    stream.abort();
  });

  it('tells staff about a new order and tells the customer about each status change, privately', async () => {
    const customer = await session('customer@example.com');
    const other = await session('hotel.mountview@example.com');
    const staff = await session('staff@fruitbasket.test');
    const customerStream = await openStream(customer.cookie());
    const otherStream = await openStream(other.cookie());
    const staffStream = await openStream(staff.cookie());

    const order = await placeOrder(customer);
    const created = await staffStream.waitFor('order.created');
    assert.equal(created.data.orderNumber, order.orderNumber);
    assert.equal(typeof created.data.total, 'number');

    const patch = await staff.call('PATCH', `/orders/${order.id}/status`, { status: 'confirmed' });
    assert.equal(patch.status, 200);
    const update = await customerStream.waitFor('order.updated');
    assert.equal(update.data.orderNumber, order.orderNumber);
    assert.equal(update.data.status, 'confirmed');
    // The same change reaches other staff screens too.
    assert.equal((await staffStream.waitFor('order.updated')).data.status, 'confirmed');

    // An unrelated customer never hears about this order.
    assert.equal(await otherStream.nothing('order.updated'), true);
    assert.equal(await otherStream.nothing('order.created', 10), true);
    // Payloads are small: no address, phone or email.
    assert.ok(!JSON.stringify(update).includes('@'));

    for (const s of [customerStream, otherStream, staffStream]) s.abort();
  });

  it('tells the delivery person when an order is assigned to them', async () => {
    const customer = await session('customer@example.com');
    const staff = await session('staff@fruitbasket.test');
    const rider = await session('delivery@fruitbasket.test');
    const riderStream = await openStream(rider.cookie());
    const order = await placeOrder(customer);
    for (const status of ['confirmed', 'processing', 'packed']) await staff.call('PATCH', `/orders/${order.id}/status`, { status });
    const assign = await staff.call('POST', `/orders/${order.id}/assign`, { deliveryStaffId: rider.userId });
    assert.equal(assign.status, 200);
    const e = await riderStream.waitFor('delivery.assigned');
    assert.equal(e.data.orderNumber, order.orderNumber);
    riderStream.abort();
  });

  it('keeps staff-only events away from customers', async () => {
    const customer = await session('customer@example.com');
    const staff = await session('staff@fruitbasket.test');
    const customerStream = await openStream(customer.cookie());
    const staffStream = await openStream(staff.cookie());
    hub.publish({ type: 'review.created', data: { reviewId: 1, productName: 'Test', pending: true } }, { permissions: ['reviews.manage'] });
    assert.equal((await staffStream.waitFor('review.created')).data.productName, 'Test');
    assert.equal(await customerStream.nothing('review.created'), true);
    customerStream.abort();
    staffStream.abort();
  });

  it('ends the stream when the user logs out', async () => {
    const s = await session('customer@example.com');
    const stream = await openStream(s.cookie());
    assert.equal((await s.call('POST', '/auth/logout')).status, 204);
    await Promise.race([stream.closedPromise, new Promise((_, rej) => setTimeout(() => rej(new Error('stream stayed open after logout')), 3000))]);
    assert.equal(stream.closed(), true);
  });
});
