// Demonstration: Successful CI/CD pipeline execution
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const path = require('node:path');

const statuses = ['Submitted', 'Seen', 'Pending', 'In Progress', 'Resolved'];
const categories = ['Hardware', 'Software', 'Network/Wi-Fi', 'Account Access', 'Other'];
const priorities = ['Low', 'Medium', 'High'];
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function createApp({ repository, sessionStore, sessionSecret, production = false }) {
  if (!repository || !sessionSecret || sessionSecret.length < 32) throw new Error('A repository and a session secret of at least 32 characters are required');
  const app = express();
  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'], objectSrc: ["'none'"], baseUri: ["'self'"], frameAncestors: ["'none'"] } } }));
  app.use(express.json({ limit: '16kb' }));
  app.use(session({ name: 'deskflow.sid', secret: sessionSecret, store: sessionStore, resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, secure: production, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 } }));
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/status', (req, res) => res.json({ status: 'Operational', message: 'Application is running successfully' }));
  app.get('/api/csrf', (req, res) => {
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
    res.json({ csrfToken: req.session.csrf });
  });
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const token = req.get('X-CSRF-Token');
    if (!token || !req.session.csrf || token !== req.session.csrf) return res.status(403).json({ error: 'Invalid or missing security token.' });
    next();
  });
  const requireRole = (role) => (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: 'Please sign in.' });
    if (req.session.user.role !== role) return res.status(403).json({ error: 'Access denied.' });
    next();
  };
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: 'Too many login attempts. Please try again later.' } });
  app.post('/api/login', loginLimiter, async (req, res, next) => {
    try {
      const username = clean(req.body?.username, 100).toLowerCase();
      const submitted = typeof req.body?.password === 'string' ? req.body.password : '';
      const role = req.body?.role;
      if (!username || !submitted || Buffer.byteLength(submitted, 'utf8') > 72 || !['employee', 'admin'].includes(role)) return res.status(400).json({ error: 'Enter a valid username and password.' });
      const user = await repository.findUser(username);
      if (!user || user.role !== role || !(await bcrypt.compare(submitted, user.passwordHash))) return res.status(401).json({ error: 'Invalid username, password or account type.' });
      req.session.regenerate((err) => {
        if (err) return next(err);
        req.session.user = { id: String(user._id), username: user.username, role: user.role };
        req.session.csrf = crypto.randomBytes(32).toString('hex');
        req.session.save((saveError) => saveError ? next(saveError) : res.json({ user: req.session.user, csrfToken: req.session.csrf }));
      });
    } catch (error) { next(error); }
  });
  app.get('/api/me', (req, res) => req.session.user ? res.json({ user: req.session.user }) : res.status(401).json({ error: 'Please sign in.' }));
  app.post('/api/logout', (req, res, next) => req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('deskflow.sid', { httpOnly: true, secure: production, sameSite: 'lax' });
    res.json({ ok: true });
  }));
  app.post('/api/tickets', requireRole('employee'), async (req, res, next) => {
    try {
      const data = { employeeName: clean(req.body?.employeeName, 100), department: clean(req.body?.department, 100),
        category: clean(req.body?.category, 30), title: clean(req.body?.title, 150), description: clean(req.body?.description, 3000), priority: clean(req.body?.priority, 10) };
      if (!data.employeeName || !data.department || !data.title || !data.description || !categories.includes(data.category) || !priorities.includes(data.priority)) return res.status(400).json({ error: 'Complete every field with a valid value.' });
      const ticket = { ...data, ticketId: `DF-${crypto.randomUUID().toUpperCase()}`, ownerId: req.session.user.id,
        ownerUsername: req.session.user.username, status: 'Submitted', remarks: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      await repository.createTicket(ticket);
      res.status(201).json({ ticket });
    } catch (error) { next(error); }
  });
  app.get('/api/tickets', async (req, res, next) => {
    try {
      if (!req.session.user) return res.status(401).json({ error: 'Please sign in.' });
      const ownerId = req.session.user.role === 'admin' ? null : req.session.user.id;
      res.json({ tickets: await repository.listTickets(ownerId) });
    } catch (error) { next(error); }
  });
  app.patch('/api/tickets/:id', requireRole('admin'), async (req, res, next) => {
    try {
      const status = clean(req.body?.status, 20); const remarks = clean(req.body?.remarks, 2000);
      if (!statuses.includes(status)) return res.status(400).json({ error: 'Choose a valid ticket status.' });
      const updated = await repository.updateTicket(req.params.id, { status, remarks, updatedAt: new Date().toISOString() });
      if (!updated) return res.status(404).json({ error: 'Ticket not found.' });
      res.json({ ticket: updated });
    } catch (error) { next(error); }
  });
  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir, { index: false }));
  app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));
  for (const role of ['user', 'admin']) {
    app.get(`/${role}/login`, (req, res) => res.sendFile(path.join(publicDir, 'login.html')));
    app.get(`/${role}/dashboard`, (req, res) => {
      const required = role === 'user' ? 'employee' : 'admin';
      if (!req.session.user) return res.redirect(`/${role}/login`);
      if (req.session.user.role !== required) return res.status(403).send('Access denied');
      res.set('Cache-Control', 'no-store').sendFile(path.join(publicDir, 'dashboard.html'));
    });
  }
  app.use((err, req, res, next) => { console.error('Request error:', err.name); if (res.headersSent) return next(err); res.status(err.status === 400 ? 400 : 500).json({ error: 'The request could not be completed.' }); });
  return app;
}
if (require.main === module) {
  const { start } = require('./src/start');
  start(createApp).catch((error) => {
    const safeMessages = ['SESSION_SECRET must contain at least 32 characters', 'Initial account usernames must have distinct roles', 'Invalid initial employee account configuration: use a username and a password of at least 12 characters and at most 72 UTF-8 bytes', 'Invalid initial admin account configuration: use a username and a password of at least 12 characters and at most 72 UTF-8 bytes'];
    const message = safeMessages.includes(error.message) ? error.message : 'Check storage permissions and environment configuration.';
    process.stderr.write(`Startup failed: ${message}\n`);
    process.exitCode = 1;
  });
}
module.exports = { createApp };
