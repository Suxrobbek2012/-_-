const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { app } = require('../src/server');

const email = `tester+${Date.now()}@example.com`;

test('GET /api/health returns ok', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.match(res.body.status, /ok/i);
});

test('register, login, add to cart and fetch cart', async () => {
  const registerRes = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test User', email, password: 'secret123' });

  assert.equal(registerRes.status, 201);
  assert.ok(registerRes.body.token);

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'secret123' });

  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.body.token);

  const token = loginRes.body.token;

  const cartRes = await request(app)
    .post('/api/cart')
    .set('Authorization', `Bearer ${token}`)
    .send({ productName: 'Hudi', price: 25, quantity: 2, imageUrl: 'https://example.com/hudi.png' });

  assert.equal(cartRes.status, 201);
  assert.equal(cartRes.body.productName, 'Hudi');

  const listRes = await request(app)
    .get('/api/cart')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(listRes.status, 200);
  assert.ok(Array.isArray(listRes.body));
  assert.ok(listRes.body.some((item) => item.productName === 'Hudi'));
});
