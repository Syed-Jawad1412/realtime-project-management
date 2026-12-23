// Seeds Postgres relational tables when DATABASE_URL is set.
// Without a database it prints the demo accounts, because the API itself
// boots with the same seed in memory.
async function main() {
  if (!process.env.DATABASE_URL) {
    console.log('No DATABASE_URL. API will use in memory seed.');
    console.log('Demo accounts: owner@flowsync.demo / owner123, member@flowsync.demo / member123, viewer@flowsync.demo / viewer123');
    return;
  }
  const { PrismaClient } = require('@prisma/client');
  const bcrypt = require('bcryptjs');
  const prisma = new PrismaClient();
  const owner = await prisma.user.upsert({ where: { email: 'owner@flowsync.demo' }, update: {}, create: { name: 'Syed Jawad', email: 'owner@flowsync.demo', password: bcrypt.hashSync('owner123', 8) } });
  const ws = await prisma.workspace.create({ data: { name: 'Product Team' } });
  await prisma.membership.create({ data: { userId: owner.id, workspaceId: ws.id, role: 'owner' } });
  const board = await prisma.board.create({ data: { title: 'Website Launch', workspaceId: ws.id } });
  for (const [i, title] of ['Backlog', 'In Progress', 'Review', 'Done'].entries()) {
    await prisma.list.create({ data: { title, position: i, boardId: board.id } });
  }
  console.log('Seeded Postgres workspace, board and lists.');
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
