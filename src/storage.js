const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const session = require('express-session');

// This small single-process store is intended for a college demonstration.
// DATA_DIR must be on persistent storage if data must survive a redeploy.
async function openStorage(directory) {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, 'deskflow-data.json');
  let data;
  try { data = JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    data = { users: [], tickets: [] };
  }
  let pending = Promise.resolve();
  function change(operation) {
    const result = pending.then(async () => {
      const next = structuredClone(data);
      const value = operation(next);
      const temp = path.join(directory, `.${crypto.randomUUID()}.tmp`);
      await fs.writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await fs.rename(temp, file);
      data = next;
      return structuredClone(value);
    });
    pending = result.catch(() => {});
    return result;
  }
  const repository = {
    findUser: async (username) => { await pending; return data.users.find(u => u.username === username) || null; },
    createUser: (user) => change(next => { if (next.users.some(u => u.username === user.username)) return false; next.users.push(user); return true; }),
    createTicket: (ticket) => change(next => { if (next.tickets.some(t => t.ticketId === ticket.ticketId)) throw new Error('Duplicate ticket ID'); next.tickets.push(ticket); return true; }),
    listTickets: async (ownerId) => { await pending; return structuredClone(data.tickets.filter(t => !ownerId || t.ownerId === ownerId).sort((a,b) => b.createdAt.localeCompare(a.createdAt))); },
    updateTicket: (id, fields) => change(next => { const ticket = next.tickets.find(t => t.ticketId === id); if (!ticket) return null; Object.assign(ticket, fields); return ticket; })
  };
  return repository;
}

class FileSessionStore extends session.Store {
  constructor(directory) { super(); this.directory = path.join(directory, 'sessions'); }
  filename(id) { return path.join(this.directory, crypto.createHash('sha256').update(id).digest('hex') + '.json'); }
  get(id, callback) {
    fs.readFile(this.filename(id), 'utf8').then(text => {
      const value = JSON.parse(text);
      if (value.cookie?.expires && new Date(value.cookie.expires).getTime() <= Date.now()) return this.destroy(id, () => callback(null, null));
      callback(null, value);
    }).catch(error => error.code === 'ENOENT' ? callback(null, null) : callback(error));
  }
  set(id, value, callback = () => {}) {
    const target = this.filename(id);
    const temp = path.join(this.directory, `.${crypto.randomUUID()}.tmp`);
    fs.mkdir(this.directory, { recursive: true, mode: 0o700 })
      .then(() => fs.writeFile(temp, JSON.stringify(value), { mode: 0o600 }))
      .then(() => fs.rename(temp, target)).then(() => callback(null), callback);
  }
  destroy(id, callback = () => {}) { fs.unlink(this.filename(id)).then(() => callback(null), error => error.code === 'ENOENT' ? callback(null) : callback(error)); }
}
module.exports = { openStorage, FileSessionStore };
