const MongoStore = require('connect-mongo').default;
const { connectDatabase } = require('./database');
async function start(createApp) {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters');
  const database = await connectDatabase(process.env.MONGODB_URI);
  const store = MongoStore.create({ client: database.client, dbName: database.client.db().databaseName, collectionName: 'sessions', ttl: 8 * 60 * 60 });
  const app = createApp({ repository: database.repository, sessionStore: store, sessionSecret, production: process.env.NODE_ENV === 'production' });
  const server = app.listen(process.env.PORT || 3000, () => console.log('DeskFlow is listening'));
  const stop = () => server.close(async () => { await database.client.close(); process.exit(0); });
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
}
module.exports = { start };
