const bcrypt = require('bcryptjs');
const path = require('node:path');
const nodeCrypto = require('node:crypto');
const { openStorage } = require('../src/storage');
const isValidAccount = (username, secret, role) => [Boolean(username), username.length <= 100, secret.length >= 12, Buffer.byteLength(secret, 'utf8') <= 72, ['employee', 'admin'].includes(role)].every(Boolean);
const readAccount = () => {
  const username = (process.env.DESKFLOW_USERNAME || '').trim().toLowerCase();
  const secret = process.env.DESKFLOW_PASSWORD || '';
  const role = process.env.DESKFLOW_ROLE;
  if (!isValidAccount(username, secret, role)) throw new Error('Set DESKFLOW_USERNAME, DESKFLOW_ROLE (employee or admin), and DESKFLOW_PASSWORD (at least 12 characters and at most 72 UTF-8 bytes).');
  return { username, secret, role };
};
const main = async () => {
  const { username, secret, role } = readAccount();
  const directory = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
  const repository = await openStorage(directory);
  const created = await repository.createUser({ _id: nodeCrypto.randomUUID(), username, role, passwordHash: await bcrypt.hash(secret, 12), createdAt: new Date().toISOString() });
  if (!created) throw new Error('Username already exists; no account was changed.');
  process.stdout.write(`Account created: ${username} (${role})\n`);
};
main().catch((error) => { console.error('Account creation failed. Check account settings and storage permissions:', error.name); process.exitCode = 1; });
