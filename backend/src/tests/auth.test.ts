import './setup/testEnv.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { closePool } from '../db/pool.js';
import { createClient, loginAs, PASSWORD, uniqueEmail } from './setup/client.js';

after(() => closePool());

describe('Authentication', () => {
  it('registers a retail customer, sets an httpOnly session cookie and returns the profile', async () => {
    const client = await createClient();
    const email = uniqueEmail('reg');
    const res = await client.post('/auth/register', { fullName: 'Asha Rao', email, phone: '+91 98765 43210', password: 'Secret123' });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, email);
    assert.equal(res.body.user.phone, '9876543210', 'phone is normalised');
    assert.deepEqual(res.body.user.roles, ['retail_customer']);
    assert.equal(res.body.user.channel, 'retail');
    assert.equal(res.body.user.passwordHash, undefined);
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('fb_session='));
    assert.ok(cookie, 'session cookie set');
    assert.match(cookie!, /HttpOnly/i);
    assert.match(cookie!, /SameSite=Lax/i);

    const me = await client.get('/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, email);
  });

  it('rejects duplicate emails with 409', async () => {
    const client = await createClient();
    const res = await client.post('/auth/register', { fullName: 'Dup', email: 'customer@example.com', phone: '9876543210', password: 'Secret123' });
    assert.equal(res.status, 409);
  });

  it('validates registration input with field-level errors', async () => {
    const client = await createClient();
    const res = await client.post('/auth/register', { fullName: 'A', email: 'not-an-email', phone: '12345', password: 'short' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    for (const p of ['fullName', 'email', 'phone', 'password']) assert.ok(paths.includes(p), `expected error for ${p}`);
  });

  it('rejects a wrong password with a generic 401 message', async () => {
    const client = await createClient();
    const res = await client.post('/auth/login', { email: 'customer@example.com', password: 'WrongPass1' });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.message, 'Incorrect email or password.');
    const unknown = await client.post('/auth/login', { email: 'nobody@example.com', password: 'WrongPass1' });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error.message, res.body.error.message, 'no account enumeration');
  });

  it('requires authentication for /auth/me', async () => {
    const client = await createClient();
    assert.equal((await client.get('/auth/me')).status, 401);
  });

  it('rejects state-changing requests without a valid CSRF token', async () => {
    const client = await createClient();
    const res = await client.agent.post('/api/v1/auth/login').send({ email: 'customer@example.com', password: PASSWORD });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'CSRF_INVALID');
    const wrong = await client.agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', 'x'.repeat(32))
      .send({ email: 'customer@example.com', password: PASSWORD });
    assert.equal(wrong.status, 403);
  });

  it('logs out and invalidates the server-side session', async () => {
    const client = await loginAs('customer@example.com');
    assert.equal((await client.get('/auth/me')).status, 200);
    assert.equal((await client.post('/auth/logout')).status, 204);
    assert.equal((await client.get('/auth/me')).status, 401);
  });

  it('changes password, requires the current password, and signs out other sessions', async () => {
    const reg = await createClient();
    const email = uniqueEmail('pw');
    await reg.post('/auth/register', { fullName: 'Pw User', email, phone: '9876543210', password: 'Secret123' });
    const other = await loginAs(email, 'Secret123');

    const bad = await reg.put('/auth/password', { currentPassword: 'Nope12345', newPassword: 'NewSecret456' });
    assert.equal(bad.status, 400);
    const ok = await reg.put('/auth/password', { currentPassword: 'Secret123', newPassword: 'NewSecret456' });
    assert.equal(ok.status, 200);

    assert.equal((await reg.get('/auth/me')).status, 200, 'current session kept');
    assert.equal((await other.get('/auth/me')).status, 401, 'other sessions revoked');
    await loginAs(email, 'NewSecret456');
  });

  it('blocks suspended accounts from logging in', async () => {
    const reg = await createClient();
    const email = uniqueEmail('susp');
    const created = await reg.post('/auth/register', { fullName: 'Soon Suspended', email, phone: '9876543210', password: 'Secret123' });
    const admin = await loginAs('admin@fruitbasket.test');
    const res = await admin.patch(`/admin/customers/${created.body.user.id}/status`, { status: 'suspended' });
    assert.equal(res.status, 200);
    assert.equal((await reg.get('/auth/me')).status, 401, 'existing session revoked');
    const client = await createClient();
    const login = await client.post('/auth/login', { email, password: 'Secret123' });
    assert.equal(login.status, 403);
  });

  it('manages the customer address book', async () => {
    const client = await createClient();
    await client.post('/auth/register', { fullName: 'Addr User', email: uniqueEmail('addr'), phone: '9876543210', password: 'Secret123' });
    const a = await client.post('/account/addresses', {
      fullName: 'Addr User', phone: '9876543210', line1: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001',
    });
    assert.equal(a.status, 201);
    assert.equal(a.body.data.isDefault, true, 'first address becomes default');
    const bad = await client.post('/account/addresses', {
      fullName: 'Addr User', phone: '9876543210', line1: '12 MG Road', city: 'Pune', state: 'MH', pincode: '011001',
    });
    assert.equal(bad.status, 400);
    assert.equal((await client.get('/account/addresses')).body.data.length, 1);
    assert.equal((await client.delete(`/account/addresses/${a.body.data.id}`)).status, 204);
    assert.equal((await client.get('/account/addresses')).body.data.length, 0);
  });

  it('keeps calendar dates exact (no time-zone shift) when saving the profile', async () => {
    const client = await createClient();
    await client.post('/auth/register', { fullName: 'Date Check', email: uniqueEmail('dob'), phone: '9876501234', password: 'Secret123' });
    const res = await client.put('/account/profile', { fullName: 'Date Check', phone: '9876501234', dateOfBirth: '1990-05-10' });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.profile.dateOfBirth, '1990-05-10');
    assert.equal((await client.get('/auth/me')).body.user.profile.dateOfBirth, '1990-05-10');
  });
});
