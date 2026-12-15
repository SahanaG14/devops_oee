const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const MongoStore = require('connect-mongo').default;
const { connectDatabase } = require('../src/database');
const { createApp } = require('../app');

test('MongoDB ticket and session persistence', { skip: !process.env.MONGODB_TEST_URI }, async (t) => {
  const db = await connectDatabase(process.env.MONGODB_TEST_URI);
  t.after(async () => db.client.close());
  const suffix = crypto.randomBytes(8).toString('hex');
  const username = `test-${suffix}`;
  const passphrase = crypto.randomBytes(20).toString('hex');
  await db.users.insertOne({ username, role: 'employee', passwordHash: await bcrypt.hash(passphrase, 4) });
  const store = MongoStore.create({ client: db.client, dbName: db.client.db().databaseName, collectionName: 'sessions' });
  const sessionSecret = crypto.randomBytes(32).toString('hex');
  const app = createApp({ repository: db.repository, sessionStore: store, sessionSecret });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  let response = await fetch(base + '/api/csrf');
  let cookie = response.headers.get('set-cookie').split(';')[0];
  let csrf = (await response.json()).csrfToken;
  response = await fetch(base + '/api/login', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ username, password: passphrase, role: 'employee' }) });
  assert.equal(response.status, 200);
  cookie = response.headers.get('set-cookie').split(';')[0]; csrf = (await response.json()).csrfToken;
  response = await fetch(base + '/api/tickets', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ employeeName: 'Test user', department: 'IT', category: 'Software', title: 'Test request', description: 'Integration test', priority: 'Low' }) });
  assert.equal(response.status, 201); const ticket = (await response.json()).ticket;
  assert.equal((await db.tickets.findOne({ ticketId: ticket.ticketId })).status, 'Submitted');
  assert.ok(await db.client.db().collection('sessions').countDocuments());
  const secondStore = MongoStore.create({ client: db.client, dbName: db.client.db().databaseName, collectionName: 'sessions' });
  const secondServer = createApp({ repository: db.repository, sessionStore: secondStore, sessionSecret }).listen(0, '127.0.0.1');
  await new Promise(resolve => secondServer.once('listening', resolve));
  try {
    const persisted = await fetch(`http://127.0.0.1:${secondServer.address().port}/api/me`, { headers: { Cookie: cookie } });
    assert.equal(persisted.status, 200);
    assert.equal((await persisted.json()).user.username, username);
  } finally { await new Promise(resolve => secondServer.close(resolve)); }
  assert.equal((await db.repository.listTickets(String((await db.users.findOne({ username }))._id))).length, 1);
  const updated = await db.repository.updateTicket(ticket.ticketId, { status: 'Resolved', remarks: 'Test complete' });
  assert.equal(updated.status, 'Resolved'); assert.equal(updated.remarks, 'Test complete');
});
