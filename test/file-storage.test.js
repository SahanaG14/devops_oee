const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { openStorage, FileSessionStore } = require('../src/storage');
const { createApp } = require('../app');

test('file storage persists users, tickets and sessions across app instances', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'deskflow-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const repository = await openStorage(directory);
  const passphrase = crypto.randomBytes(20).toString('hex');
  await repository.createUser({ _id: 'employee-1', username: 'alice', role: 'employee', passwordHash: await bcrypt.hash(passphrase, 4) });
  assert.equal(await repository.createUser({ _id: 'another', username: 'alice' }), false);
  const sessionSecret = crypto.randomBytes(32).toString('hex');
  const app = createApp({ repository, sessionStore: new FileSessionStore(directory), sessionSecret });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  let response = await fetch(base + '/api/csrf');
  let cookie = response.headers.get('set-cookie').split(';')[0];
  let csrf = (await response.json()).csrfToken;
  response = await fetch(base + '/api/login', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ username: 'alice', password: passphrase, role: 'employee' }) });
  assert.equal(response.status, 200);
  cookie = response.headers.get('set-cookie').split(';')[0]; csrf = (await response.json()).csrfToken;
  response = await fetch(base + '/api/tickets', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ employeeName: 'Test user', department: 'IT', category: 'Software', title: 'Test request', description: 'Storage test', priority: 'Low' }) });
  assert.equal(response.status, 201); const ticket = (await response.json()).ticket;
  const reopened = await openStorage(directory);
  assert.equal((await reopened.findUser('alice')).role, 'employee');
  assert.equal((await reopened.listTickets('employee-1'))[0].ticketId, ticket.ticketId);
  const secondServer = createApp({ repository: reopened, sessionStore: new FileSessionStore(directory), sessionSecret }).listen(0, '127.0.0.1');
  await new Promise(resolve => secondServer.once('listening', resolve));
  try {
    const persisted = await fetch(`http://127.0.0.1:${secondServer.address().port}/api/me`, { headers: { Cookie: cookie } });
    assert.equal(persisted.status, 200); assert.equal((await persisted.json()).user.username, 'alice');
  } finally { await new Promise(resolve => secondServer.close(resolve)); }
});
