const path = require('node:path');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { openStorage, FileSessionStore } = require('./storage');
async function start(createApp) {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters');
  const directory = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
  const repository = await openStorage(directory);
  for (const role of ['employee', 'admin']) {
    const prefix = `DESKFLOW_${role.toUpperCase()}`;
    const username = (process.env[`${prefix}_USERNAME`] || '').trim().toLowerCase();
    const secret = process.env[`${prefix}_PASSWORD`] || '';
    if (!username && !secret) continue;
    if (!username || username.length > 100 || secret.length < 12 || Buffer.byteLength(secret, 'utf8') > 72) throw new Error('Invalid initial account configuration');
    const existing = await repository.findUser(username);
    if (existing && existing.role !== role) throw new Error('Initial account usernames must have distinct roles');
    if (!existing) await repository.createUser({ _id: crypto.randomUUID(), username, role, passwordHash: await bcrypt.hash(secret, 12), createdAt: new Date().toISOString() });
  }
  const store = new FileSessionStore(directory);
  const app = createApp({ repository, sessionStore: store, sessionSecret, production: process.env.NODE_ENV === 'production' });
  const server = app.listen(process.env.PORT || 3000, () => process.stdout.write('DeskFlow is listening\n'));
  const stop = () => server.close(() => { process.exit(0); });
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
}
module.exports = { start };
