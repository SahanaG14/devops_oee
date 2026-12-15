const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { createApp } = require('../app');

test('DeskFlow authentication and ticket workflow', async (t) => {
  const fixtureSecret = crypto.randomBytes(24).toString('hex');
  const otherSecret = crypto.randomBytes(24).toString('hex');
  const records = [
    { _id: 'employee-1', username: 'alice', role: 'employee', passwordHash: await bcrypt.hash(fixtureSecret, 4) },
    { _id: 'employee-2', username: 'bob', role: 'employee', passwordHash: await bcrypt.hash(otherSecret, 4) },
    { _id: 'admin-1', username: 'admin', role: 'admin', passwordHash: await bcrypt.hash(fixtureSecret, 4) }
  ];
  const tickets = [];
  const repository = {
    findUser: async name => records.find(user => user.username === name),
    createTicket: async ticket => tickets.push({ ...ticket }),
    listTickets: async owner => tickets.filter(ticket => !owner || ticket.ownerId === owner).map(ticket => ({ ...ticket })),
    updateTicket: async (id, fields) => { const ticket = tickets.find(item => item.ticketId === id); if (!ticket) return null; Object.assign(ticket, fields); return { ...ticket }; }
  };
  const server = createApp({ repository, sessionSecret: crypto.randomBytes(32).toString('hex') }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  function browser() {
    let cookie = ''; let csrf = '';
    return { async request(path, method = 'GET', data, token = true) {
      const headers = {}; if (cookie) headers.Cookie = cookie;
      if (method !== 'GET') { headers['Content-Type'] = 'application/json'; if (token) headers['X-CSRF-Token'] = csrf; }
      const response = await fetch(base + path, { method, headers, redirect: 'manual', ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
      const setCookie = response.headers.get('set-cookie'); if (setCookie) cookie = setCookie.split(';')[0];
      const type = response.headers.get('content-type') || ''; const body = type.includes('application/json') ? await response.json() : await response.text();
      if (body.csrfToken) csrf = body.csrfToken;
      return { response, body };
    } };
  }
  const alice = browser(), bob = browser(), admin = browser(), stranger = browser();
  await t.test('health, landing and unauthenticated access', async () => {
    assert.equal((await stranger.request('/status')).body.status, 'Operational');
    assert.match((await stranger.request('/')).body, /DeskFlow/);
    assert.equal((await stranger.request('/api/tickets')).response.status, 401);
    assert.equal((await stranger.request('/admin/dashboard')).response.status, 302);
    assert.equal((await stranger.request('/api/login', 'POST', {}, false)).response.status, 403);
  });
  await t.test('valid and invalid login and role separation', async () => {
    for (const b of [alice,bob,admin]) await b.request('/api/csrf');
    assert.equal((await alice.request('/api/login','POST',{username:'alice',password:otherSecret,role:'employee'})).response.status,401);
    assert.equal((await alice.request('/api/login','POST',{username:'alice',password:fixtureSecret,role:'admin'})).response.status,401);
    assert.equal((await alice.request('/api/login','POST',{username:'alice',password:fixtureSecret,role:'employee'})).response.status,200);
    assert.equal((await bob.request('/api/login','POST',{username:'bob',password:otherSecret,role:'employee'})).response.status,200);
    assert.equal((await admin.request('/api/login','POST',{username:'admin',password:fixtureSecret,role:'admin'})).response.status,200);
    assert.equal((await alice.request('/admin/dashboard')).response.status,403);
    assert.equal((await admin.request('/user/dashboard')).response.status,403);
  });
  let first;
  await t.test('ticket validation, creation and unique IDs', async () => {
    const details = { employeeName:'Alice', department:'IT', category:'Hardware', title:'Monitor issue', description:'Screen is blank', priority:'High' };
    assert.equal((await alice.request('/api/tickets','POST',{...details,category:'Invalid'})).response.status,400);
    assert.equal((await admin.request('/api/tickets','POST',details)).response.status,403);
    const a = await alice.request('/api/tickets','POST',details);
    const b = await alice.request('/api/tickets','POST',details);
    assert.equal(a.response.status,201); assert.equal(a.body.ticket.status,'Submitted');
    assert.notEqual(a.body.ticket.ticketId,b.body.ticket.ticketId); assert.ok(a.body.ticket.createdAt); first=a.body.ticket;
  });
  await t.test('ownership and administrator status updates', async () => {
    assert.equal((await bob.request('/api/tickets')).body.tickets.length,0);
    assert.equal((await alice.request('/api/tickets')).body.tickets.length,2);
    assert.equal((await admin.request('/api/tickets')).body.tickets.length,2);
    const endpoint = `/api/tickets/${first.ticketId}`;
    assert.equal((await alice.request(endpoint,'PATCH',{status:'Resolved',remarks:'Not allowed'})).response.status,403);
    assert.equal((await admin.request(endpoint,'PATCH',{status:'Not a status'})).response.status,400);
    assert.equal((await admin.request(endpoint,'PATCH',{status:'Resolved',remarks:'Monitor replaced'})).response.status,200);
    const visible = (await alice.request('/api/tickets')).body.tickets.find(item=>item.ticketId===first.ticketId);
    assert.equal(visible.status,'Resolved'); assert.equal(visible.remarks,'Monitor replaced');
    assert.equal((await bob.request('/api/tickets')).body.tickets.length,0);
  });
  await t.test('logout destroys the session', async () => {
    assert.equal((await alice.request('/api/logout','POST')).response.status,200);
    assert.equal((await alice.request('/api/tickets')).response.status,401);
  });
});
