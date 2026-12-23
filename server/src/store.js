const bcrypt = require('bcryptjs');
const id = (p) => p + Math.random().toString(36).slice(2, 9);
const avatar = (seed) => `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(seed)}&backgroundColor=5b5bd6,0ea5a4,f59e0b,ec4899`;
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

function seed() {
  const users = [
    { id: 'u_owner', name: 'Syed Jawad', email: 'owner@flowsync.demo', password: bcrypt.hashSync('owner123', 8), avatar: avatar('Syed Jawad') },
    { id: 'u_member', name: 'Ayesha Khan', email: 'member@flowsync.demo', password: bcrypt.hashSync('member123', 8), avatar: avatar('Ayesha Khan') },
    { id: 'u_viewer', name: 'Bilal Ahmed', email: 'viewer@flowsync.demo', password: bcrypt.hashSync('viewer123', 8), avatar: avatar('Bilal Ahmed') },
  ];
  const lists = [
    { id: 'l_backlog', boardId: 'b_launch', title: 'Backlog', position: 0 },
    { id: 'l_progress', boardId: 'b_launch', title: 'In Progress', position: 1 },
    { id: 'l_review', boardId: 'b_launch', title: 'Review', position: 2 },
    { id: 'l_done', boardId: 'b_launch', title: 'Done', position: 3 },
    { id: 'l_m1', boardId: 'b_mobile', title: 'Ideas', position: 0 },
    { id: 'l_m2', boardId: 'b_mobile', title: 'Building', position: 1 },
    { id: 'l_m3', boardId: 'b_mobile', title: 'Shipped', position: 2 },
  ];
  const card = (cid, listId, title, desc, labels, assignees, due, pos) => ({
    id: cid, boardId: listId.startsWith('l_m') ? 'b_mobile' : 'b_launch', listId, title, description: desc,
    labels, assignees, dueDate: day(due), position: pos, attachments: [], createdAt: new Date().toISOString(),
  });
  const cards = [
    card('c1', 'l_backlog', 'Research competitor boards', 'Compare Linear, Trello and Asana flows. Note what feels fast.', ['Research'], ['u_member'], 4, 0),
    card('c2', 'l_backlog', 'Write launch announcement', 'Short post for LinkedIn and the blog. Keep it honest and simple.', ['Marketing'], ['u_owner'], 6, 1),
    card('c3', 'l_progress', 'Drag and drop with optimistic UI', 'Cards move instantly, server confirms in background, rollback on error.', ['Frontend', 'Priority'], ['u_owner', 'u_member'], 1, 0),
    card('c4', 'l_progress', 'Socket.io presence and live updates', 'Board rooms, online users, card changes broadcast to everyone.', ['Backend'], ['u_owner'], 2, 1),
    card('c5', 'l_review', 'Landing page hero mockup', 'Browser frame mockup of the real board. No fake metrics.', ['Design'], ['u_member'], 0, 0),
    card('c6', 'l_done', 'JWT auth with roles', 'Owner, member and viewer roles. Viewer is read only.', ['Backend'], ['u_owner'], -2, 0),
    card('c7', 'l_done', 'Seed data and demo accounts', 'One click demo login for owner, member and viewer.', ['Setup'], ['u_member'], -1, 1),
    card('c8', 'l_m1', 'Offline mode sketch', 'Queue card moves when the connection drops.', ['Mobile'], ['u_member'], 9, 0),
    card('c9', 'l_m2', 'Push notifications', 'Notify assignees when a card is due soon.', ['Mobile', 'Backend'], ['u_owner'], 3, 0),
    card('c10', 'l_m3', 'App icon set', 'Export all sizes from one source file.', ['Design'], ['u_viewer'], -3, 0),
  ];
  return {
    users,
    workspaces: [{ id: 'ws_product', name: 'Product Team', ownerId: 'u_owner', members: [
      { userId: 'u_owner', role: 'owner' }, { userId: 'u_member', role: 'member' }, { userId: 'u_viewer', role: 'viewer' }] }],
    boards: [
      { id: 'b_launch', workspaceId: 'ws_product', title: 'Website Launch', gradient: 'linear-gradient(135deg,#312e81,#0ea5a4)' },
      { id: 'b_mobile', workspaceId: 'ws_product', title: 'Mobile App', gradient: 'linear-gradient(135deg,#831843,#f59e0b)' },
    ],
    lists, cards,
    comments: [
      { id: 'cm1', cardId: 'c3', userId: 'u_member', body: 'Optimistic move feels instant. Tested with slow network throttling too.', createdAt: new Date().toISOString() },
      { id: 'cm2', cardId: 'c4', userId: 'u_owner', body: 'Presence works in the board room. Vercel demo uses polling fallback.', createdAt: new Date().toISOString() },
    ],
    notifications: [
      { id: 'n1', userId: 'u_owner', text: 'Ayesha commented on Drag and drop with optimistic UI', read: false, createdAt: new Date().toISOString() },
      { id: 'n2', userId: 'u_owner', text: 'Landing page hero mockup is due today', read: false, createdAt: new Date().toISOString() },
    ],
    activity: [
      { id: 'a1', boardId: 'b_launch', userId: 'u_member', text: 'moved Landing page hero mockup to Review', createdAt: new Date().toISOString() },
      { id: 'a2', boardId: 'b_launch', userId: 'u_owner', text: 'created Socket.io presence and live updates', createdAt: new Date().toISOString() },
    ],
    invites: [],
  };
}

let db = seed();
let saveTimer = null;
async function initPersistence() {
  if (!process.env.DATABASE_URL) return 'memory';
  try {
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient();
    const row = await prisma.appState.findUnique({ where: { id: 'main' } });
    if (row && row.data) db = row.data;
    global.__prisma = prisma;
    return 'postgres';
  } catch (e) { console.warn('Postgres persistence unavailable, using memory:', e.message); return 'memory'; }
}
function persist() {
  if (!global.__prisma) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    global.__prisma.appState.upsert({ where: { id: 'main' }, create: { id: 'main', data: db }, update: { data: db } })
      .catch((e) => console.warn('persist failed', e.message));
  }, 400);
}
module.exports = { get db() { return db; }, id, avatar, seed, initPersistence, persist };
