import './testEnv.js';
import request from 'supertest';
import { createApp } from '../../app.js';

export const app = createApp();
export const PASSWORD = 'FruitBasket@123';

export type Client = Awaited<ReturnType<typeof createClient>>;

/** A cookie-keeping HTTP client that sends the CSRF header automatically, like the real frontend. */
export async function createClient() {
  const agent = request.agent(app);
  const res = await agent.get('/api/v1/auth/csrf');
  const csrf: string = res.body.csrfToken;
  const withCsrf = <T extends request.Test>(t: T) => t.set('X-CSRF-Token', csrf);
  return {
    agent,
    csrf,
    get: (url: string) => agent.get(`/api/v1${url}`),
    post: (url: string, body?: object) => withCsrf(agent.post(`/api/v1${url}`)).send(body ?? {}),
    put: (url: string, body?: object) => withCsrf(agent.put(`/api/v1${url}`)).send(body ?? {}),
    patch: (url: string, body?: object) => withCsrf(agent.patch(`/api/v1${url}`)).send(body ?? {}),
    delete: (url: string) => withCsrf(agent.delete(`/api/v1${url}`)),
    raw: (method: 'post' | 'put', url: string) => withCsrf(agent[method](`/api/v1${url}`)),
  };
}

export async function loginAs(email: string, password = PASSWORD) {
  const client = await createClient();
  const res = await client.post('/auth/login', { email, password });
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return client;
}

export const uniqueEmail = (prefix: string) => `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`;

let keyCounter = 0;
export const idemKey = () => `test-${Date.now()}-${++keyCounter}-${Math.floor(Math.random() * 1e6)}`;

export const ADDRESS = {
  fullName: 'Test Customer',
  phone: '9876501234',
  line1: '221B Test Street',
  city: 'New Delhi',
  state: 'Delhi',
  pincode: '110001',
  saveToAddressBook: false,
};

/** Register a brand new retail customer and return a logged-in client. */
export async function newCustomer() {
  const client = await createClient();
  const email = uniqueEmail('cust');
  const res = await client.post('/auth/register', { fullName: 'Test Customer', email, phone: '9876501234', password: 'Secret123' });
  if (res.status !== 201) throw new Error(`Registration failed: ${JSON.stringify(res.body)}`);
  return { client, email, userId: res.body.user.id as number };
}

export async function productBySku(sku: string) {
  const client = await createClient();
  const res = await client.get(`/products?search=${encodeURIComponent(sku)}&limit=5`);
  const product = res.body.data.find((p: { sku: string }) => p.sku === sku);
  if (!product) throw new Error(`Product ${sku} not found`);
  return product as { id: number; price: number; stock: { available: number }; sourceType: string; unit: string };
}

export async function checkout(client: Client, key = idemKey()) {
  return client
    .post('/orders', {
      contact: { fullName: 'Test Customer', email: 'test@example.com', phone: '9876501234' },
      address: ADDRESS,
    })
    .set('Idempotency-Key', key);
}
