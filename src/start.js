const path = require('node:path');
const nodeCrypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { openStorage, FileSessionStore } = require('./storage');
const isBlankAccount = (username, secret) => !username && !secret;
const isValidAccount = (username, secret) => [Boolean(username), username.length <= 100, secret.length >= 12, Buffer.byteLength(secret, 'utf8') <= 72].every(Boolean);
const accountConfig = (role) => {
  const prefix = `DESKFLOW_${role.toUpperCase()}`;
  const username = (process.env[`${prefix}_USERNAME`] || '').trim().toLowerCase();
  const secret = process.env[`${prefix}_PASSWORD`] || '';
  if (isBlankAccount(username, secret)) return null;
  if (!isValidAccount(username, secret)) throw new Error(`Invalid initial ${role} account configuration: use a username and a password of at least 12 characters and at most 72 UTF-8 bytes`);
  return { username, secret, role };
};
const provisionAccount = async (repository, account) => {
  if (!account) return;
  const existing = await repository.findUser(account.username);
  if (existing && existing.role !== account.role) throw new Error('Initial account usernames must have distinct roles');
  if (!existing) await repository.createUser({ _id: nodeCrypto.randomUUID(), username: account.username, role: account.role, passwordHash: await bcrypt.hash(account.secret, 12), createdAt: new Date().toISOString() });
};
const start = async (createApp) => {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters');
  const directory = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
  const repository = await openStorage(directory);
  await provisionAccount(repository, accountConfig('employee'));
  await provisionAccount(repository, accountConfig('admin'));
  const store = new FileSessionStore(directory);
  const app = createApp({ repository, sessionStore: store, sessionSecret, production: process.env.NODE_ENV === 'production' });
  const server = app.listen(process.env.PORT || 3000, () => process.stdout.write('DeskFlow is listening\n'));
  const stop = () => server.close(() => { process.exit(0); });
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
};
module.exports = { start };
