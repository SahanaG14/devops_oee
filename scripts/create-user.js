const bcrypt = require('bcryptjs');
const { connectDatabase } = require('../src/database');
async function main() {
  const username = (process.env.DESKFLOW_USERNAME || '').trim().toLowerCase();
  const secret = process.env.DESKFLOW_PASSWORD || '';
  const role = process.env.DESKFLOW_ROLE;
  if (!username || username.length > 100 || secret.length < 12 || Buffer.byteLength(secret, 'utf8') > 72 || !['employee', 'admin'].includes(role)) throw new Error('Set DESKFLOW_USERNAME, DESKFLOW_ROLE (employee or admin), and DESKFLOW_PASSWORD (at least 12 characters and at most 72 UTF-8 bytes).');
  const db = await connectDatabase(process.env.MONGODB_URI);
  try {
    if (await db.users.findOne({ username })) throw new Error('Username already exists; no account was changed.');
    await db.users.insertOne({ username, role, passwordHash: await bcrypt.hash(secret, 12), createdAt: new Date().toISOString() });
    console.log('Account created:', username, `(${role})`);
  } finally { await db.client.close(); }
}
main().catch((error) => { console.error('Account creation failed. Check the account settings and database connection:', error.name); process.exitCode = 1; });
