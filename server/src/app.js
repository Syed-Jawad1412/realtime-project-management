const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { z } = require('zod');
const swaggerUi = require('swagger-ui-express');
const store = require('./store');
const { enqueueEmail } = require('./queue');

const SECRET = process.env.JWT_SECRET || 'flowsync-demo-secret-change-me';
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
let io = null;
const setIo = (v) => { io = v; };
const emitBoard = (boardId, event, payload) => { if (io) io.to('board:' + boardId).emit(event, payload); };

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, avatar: u.avatar });
function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try { req.user = jwt.verify(token, SECRET); next(); }
  catch { res.status(401).json({ error: 'Login required' }); }
}
function roleOf(userId) {
  const ws = store.db.workspaces[0];
  const m = ws.members.find((x) => x.userId === userId);
  return m ? m.role : 'viewer';
}
function canWrite(req, res, next) {
  if (roleOf(req.user.id) === 'viewer') return res.status(403).json({ error: 'Viewer role is read only' });
  next();
}
function logActivity(boardId, userId, text) {
  const a = { id: store.id('a'), boardId, userId, text, createdAt: new Date().toISOString() };
  store.db.activity.unshift(a); emitBoard(boardId, 'activity', a); return a;
}
function notify(userId, text) {
  const n = { id: store.id('n'), userId, text, read: false, createdAt: new Date().toISOString() };
  store.db.notifications.unshift(n);
  if (io) io.to('user:' + userId).emit('notification', n);
  return n;
}
function boardPayload(boardId) {
  const db = store.db;
  const board = db.boards.find((b) => b.id === boardId);
  if (!board) return null;
  const lists = db.lists.filter((l) => l.boardId === boardId).sort((a, b) => a.position - b.position)
    .map((l) => ({ ...l, cards: db.cards.filter((c) => c.listId === l.id).sort((a, b) => a.position - b.position) }));
  const members = db.workspaces[0].members.map((m) => ({ ...publicUser(db.users.find((u) => u.id === m.userId)), role: m.role }));
  return { board, lists, members };
}

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : true, credentials: true }));
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'FlowSync API', realtime: process.env.VERCEL ? 'polling fallback on Vercel' : 'socket.io', queue: process.env.REDIS_URL ? 'bullmq' : 'console fallback', database: process.env.DATABASE_URL ? 'postgres via prisma' : 'in memory seed' }));

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = store.db.users.find((u) => u.email === String(email || '').toLowerCase());
  if (!user || !bcrypt.compareSync(String(password || ''), user.password)) return res.status(401).json({ error: 'Wrong email or password' });
  const token = jwt.sign({ id: user.id, email: user.email }, SECRET, { expiresIn: '7d' });
  res.json({ token, user: { ...publicUser(user), role: roleOf(user.id) } });
});
app.post('/api/auth/register', (req, res) => {
  const parsed = z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(6) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Name, valid email and 6 plus character password required' });
  if (store.db.users.some((u) => u.email === parsed.data.email.toLowerCase())) return res.status(409).json({ error: 'Email already registered' });
  const user = { id: store.id('u'), name: parsed.data.name, email: parsed.data.email.toLowerCase(), password: bcrypt.hashSync(parsed.data.password, 8), avatar: store.avatar(parsed.data.name) };
  store.db.users.push(user);
  store.db.workspaces[0].members.push({ userId: user.id, role: 'member' });
  store.persist();
  const token = jwt.sign({ id: user.id, email: user.email }, SECRET, { expiresIn: '7d' });
  res.status(201).json({ token, user: { ...publicUser(user), role: 'member' } });
});
app.get('/api/me', auth, (req, res) => {
  const u = store.db.users.find((x) => x.id === req.user.id);
  res.json({ user: { ...publicUser(u), role: roleOf(u.id) } });
});
app.get('/api/workspaces', auth, (req, res) => {
  res.json({ workspaces: store.db.workspaces, boards: store.db.boards });
});
app.post('/api/boards', auth, canWrite, (req, res) => {
  const title = String(req.body.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Board title required' });
  const board = { id: store.id('b'), workspaceId: 'ws_product', title, gradient: req.body.gradient || 'linear-gradient(135deg,#1e3a8a,#7c3aed)' };
  store.db.boards.push(board);
  ['To Do', 'Doing', 'Done'].forEach((t, i) => store.db.lists.push({ id: store.id('l'), boardId: board.id, title: t, position: i }));
  store.persist();
  res.status(201).json(boardPayload(board.id));
});
app.get('/api/boards/:id', auth, (req, res) => {
  const payload = boardPayload(req.params.id);
  if (!payload) return res.status(404).json({ error: 'Board not found' });
  res.json(payload);
});
app.post('/api/boards/:id/lists', auth, canWrite, (req, res) => {
  const title = String(req.body.title || '').trim();
  if (!title) return res.status(400).json({ error: 'List title required' });
  const list = { id: store.id('l'), boardId: req.params.id, title, position: store.db.lists.filter((l) => l.boardId === req.params.id).length };
  store.db.lists.push(list); store.persist();
  emitBoard(req.params.id, 'board:changed', { type: 'list', list });
  res.status(201).json(list);
});
app.post('/api/cards', auth, canWrite, (req, res) => {
  const { listId, title } = req.body || {};
  const list = store.db.lists.find((l) => l.id === listId);
  if (!list || !String(title || '').trim()) return res.status(400).json({ error: 'List and card title required' });
  const card = { id: store.id('c'), boardId: list.boardId, listId, title: String(title).trim(), description: req.body.description || '', labels: req.body.labels || [], assignees: req.body.assignees || [], dueDate: req.body.dueDate || null, position: store.db.cards.filter((c) => c.listId === listId).length, attachments: [], createdAt: new Date().toISOString() };
  store.db.cards.push(card); store.persist();
  logActivity(list.boardId, req.user.id, `created card ${card.title}`);
  emitBoard(list.boardId, 'board:changed', { type: 'card-created', card });
  res.status(201).json(card);
});
app.patch('/api/cards/:id', auth, canWrite, (req, res) => {
  const card = store.db.cards.find((c) => c.id === req.params.id);
  if (!card) return res.status(404).json({ error: 'Card not found' });
  const allowed = ['title', 'description', 'labels', 'assignees', 'dueDate', 'listId', 'position'];
  const moved = req.body.listId && req.body.listId !== card.listId;
  allowed.forEach((k) => { if (req.body[k] !== undefined) card[k] = req.body[k]; });
  store.persist();
  if (moved) {
    const list = store.db.lists.find((l) => l.id === card.listId);
    logActivity(card.boardId, req.user.id, `moved ${card.title} to ${list ? list.title : 'another list'}`);
    card.assignees.filter((a) => a !== req.user.id).forEach((a) => notify(a, `${card.title} moved to ${list ? list.title : 'another list'}`));
  }
  emitBoard(card.boardId, 'board:changed', { type: 'card-updated', card });
  res.json(card);
});
app.delete('/api/cards/:id', auth, canWrite, (req, res) => {
  const i = store.db.cards.findIndex((c) => c.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Card not found' });
  const [card] = store.db.cards.splice(i, 1); store.persist();
  logActivity(card.boardId, req.user.id, `deleted card ${card.title}`);
  emitBoard(card.boardId, 'board:changed', { type: 'card-deleted', cardId: card.id });
  res.json({ ok: true });
});
app.get('/api/cards/:id/comments', auth, (req, res) => {
  res.json({ comments: store.db.comments.filter((c) => c.cardId === req.params.id)
    .map((c) => ({ ...c, author: publicUser(store.db.users.find((u) => u.id === c.userId) || { name: 'Unknown' }) })) });
});
app.post('/api/cards/:id/comments', auth, canWrite, (req, res) => {
  const card = store.db.cards.find((c) => c.id === req.params.id);
  const body = String(req.body.body || '').trim();
  if (!card || !body) return res.status(400).json({ error: 'Comment text required' });
  const comment = { id: store.id('cm'), cardId: card.id, userId: req.user.id, body, createdAt: new Date().toISOString() };
  store.db.comments.push(comment); store.persist();
  card.assignees.filter((a) => a !== req.user.id).forEach((a) => notify(a, `New comment on ${card.title}`));
  emitBoard(card.boardId, 'board:changed', { type: 'comment', cardId: card.id });
  res.status(201).json(comment);
});
app.post('/api/cards/:id/attachments', auth, canWrite, upload.single('file'), (req, res) => {
  const card = store.db.cards.find((c) => c.id === req.params.id);
  if (!card) return res.status(404).json({ error: 'Card not found' });
  const name = req.file ? req.file.originalname : String(req.body.name || 'attachment');
  const att = { id: store.id('at'), name, size: req.file ? req.file.size : 0, uploadedBy: req.user.id, createdAt: new Date().toISOString() };
  card.attachments.push(att); store.persist();
  logActivity(card.boardId, req.user.id, `attached ${name} to ${card.title}`);
  res.status(201).json(att);
});
app.get('/api/search', auth, (req, res) => {
  const q = String(req.query.q || '').toLowerCase();
  const results = store.db.cards.filter((c) => !q || c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q) || c.labels.join(' ').toLowerCase().includes(q));
  res.json({ results });
});
app.get('/api/notifications', auth, (req, res) => res.json({ notifications: store.db.notifications.filter((n) => n.userId === req.user.id) }));
app.post('/api/notifications/read', auth, (req, res) => {
  store.db.notifications.filter((n) => n.userId === req.user.id).forEach((n) => { n.read = true; });
  store.persist(); res.json({ ok: true });
});
app.get('/api/activity', auth, (req, res) => {
  const boardId = req.query.boardId;
  res.json({ activity: store.db.activity.filter((a) => !boardId || a.boardId === boardId)
    .map((a) => ({ ...a, actor: publicUser(store.db.users.find((u) => u.id === a.userId) || { name: 'Someone' }) })) });
});
app.post('/api/invites', auth, canWrite, async (req, res) => {
  const parsed = z.object({ email: z.string().email(), role: z.enum(['member', 'viewer']).default('member') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Valid email and role required' });
  const invite = { id: store.id('inv'), ...parsed.data, invitedBy: req.user.id, status: 'pending', createdAt: new Date().toISOString() };
  store.db.invites.push(invite); store.persist();
  const queued = await enqueueEmail('workspace-invite', { to: invite.email, role: invite.role, workspace: 'Product Team' });
  res.status(201).json({ invite, email: queued });
});
app.post('/api/reminders/run', auth, canWrite, async (req, res) => {
  const soon = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const due = store.db.cards.filter((c) => c.dueDate && c.dueDate <= soon);
  for (const c of due) {
    for (const a of c.assignees) {
      const u = store.db.users.find((x) => x.id === a);
      if (u) await enqueueEmail('due-date-reminder', { to: u.email, card: c.title, dueDate: c.dueDate });
    }
  }
  res.json({ ok: true, cardsChecked: due.length });
});

const swagger = {
  openapi: '3.0.0', info: { title: 'FlowSync API', version: '1.0.0', description: 'Real time project management demo API. Login with a demo account, then use the token as Bearer auth.' },
  paths: {
    '/api/health': { get: { summary: 'Health and mode', responses: { 200: { description: 'OK' } } } },
    '/api/auth/login': { post: { summary: 'Login', responses: { 200: { description: 'Token and user' } } } },
    '/api/boards/{id}': { get: { summary: 'Board with lists and cards', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Board payload' } } } },
    '/api/cards': { post: { summary: 'Create card', responses: { 201: { description: 'Card' } } } },
    '/api/search': { get: { summary: 'Search cards', parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: 'Results' } } } },
    '/api/invites': { post: { summary: 'Invite by email through BullMQ queue', responses: { 201: { description: 'Invite queued' } } } },
  },
};
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swagger));
app.use((err, req, res, next) => res.status(500).json({ error: err.message }));

module.exports = { app, setIo, SECRET, boardPayload };
