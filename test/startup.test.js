const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, rm } = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const net = require('node:net');

test('application starts without a database and provisions both account roles', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'deskflow-start-'));
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const employeeSecret = crypto.randomBytes(20).toString('hex');
  const adminSecret = crypto.randomBytes(20).toString('hex');
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'app.js')], { env: { ...process.env,
    PORT: String(port), DATA_DIR: directory, NODE_ENV: 'test', SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    DESKFLOW_EMPLOYEE_USERNAME: 'demoemployee', DESKFLOW_EMPLOYEE_PASSWORD: employeeSecret,
    DESKFLOW_ADMIN_USERNAME: 'demoadmin', DESKFLOW_ADMIN_PASSWORD: adminSecret }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(async () => { child.kill(); await new Promise(resolve => child.once('exit', resolve)); await rm(directory, { recursive: true, force: true }); });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Application did not start')), 15000);
    child.stdout.on('data', chunk => { if (String(chunk).includes('DeskFlow is listening')) { clearTimeout(timeout); resolve(); } });
    child.once('exit', code => { clearTimeout(timeout); reject(new Error(`Application exited: ${code}`)); });
  });
  const base = `http://127.0.0.1:${port}`;
  assert.equal((await (await fetch(base + '/status')).json()).status, 'Operational');
  for (const [username, passphrase, role] of [['demoemployee', employeeSecret, 'employee'], ['demoadmin', adminSecret, 'admin']]) {
    let response = await fetch(base + '/api/csrf'); const cookie = response.headers.get('set-cookie').split(';')[0];
    const csrf = (await response.json()).csrfToken;
    response = await fetch(base + '/api/login', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ username, password: passphrase, role }) });
    assert.equal(response.status, 200); assert.equal((await response.json()).user.role, role);
  }
});
