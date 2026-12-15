const { MongoClient } = require('mongodb');
async function connectDatabase(uri) {
  if (!uri) throw new Error('MONGODB_URI is required');
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(); const users = db.collection('users'); const tickets = db.collection('tickets');
  await Promise.all([users.createIndex({ username: 1 }, { unique: true }), tickets.createIndex({ ticketId: 1 }, { unique: true }), tickets.createIndex({ ownerId: 1, createdAt: -1 })]);
  return { client, users, tickets, repository: {
    findUser: (username) => users.findOne({ username }),
    createTicket: (ticket) => tickets.insertOne(ticket),
    listTickets: (ownerId) => tickets.find(ownerId ? { ownerId } : {}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
    updateTicket: (ticketId, fields) => tickets.findOneAndUpdate({ ticketId }, { $set: fields }, { returnDocument: 'after', projection: { _id: 0 } })
  } };
}
module.exports = { connectDatabase };
