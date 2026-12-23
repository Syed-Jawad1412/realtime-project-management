# FlowSync

Real time project management for small teams. Personal demo project by Syed Jawad, built to prove React, TypeScript, Node, Socket.io, PostgreSQL, Prisma and Redis skills. All brands, people and data are fictional placeholder content.

![Board screenshot placeholder](docs/screenshot-board.png)

> Screenshot and GIF note: add `docs/screenshot-board.png` from the live board and `docs/drag-and-drop.gif` recorded with ScreenToGif or Kap showing a card drag. A short GIF in this spot is the single best upgrade for this README.

## Features

- Workspaces and boards with gradient backgrounds
- Lists and cards with drag and drop reorder, optimistic UI and rollback on error
- Comments, assignees, labels, due dates and file attachments on every card
- Live updates through Socket.io board rooms, presence with online count, live cursors
- In app notifications and an activity feed
- Email invites and due date reminders through a BullMQ job queue
- JWT auth with owner, member and viewer roles, viewer is read only
- Card search, keyboard shortcuts, dark mode
- Swagger docs at `/api/docs`, seed data, Docker Compose for Postgres and Redis

## Tech stack

Frontend: React, TypeScript, Vite, Tailwind CSS, dnd-kit, Lucide icons, DiceBear avatars, Socket.io client.
Backend: Node, Express, Socket.io, PostgreSQL with Prisma, Redis with BullMQ, Zod validation, Helmet.

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Owner | owner@flowsync.demo | owner123 |
| Member | member@flowsync.demo | member123 |
| Viewer | viewer@flowsync.demo | viewer123 |

The landing page also has one click role buttons.

## Run locally, full stack with Docker

```bash
docker compose up -d postgres redis
cp server/.env.example server/.env
npm run install:all
npm run dev
```

Frontend opens on http://localhost:5173 and the API on http://localhost:4000. With `DATABASE_URL` and `REDIS_URL` set, state persists in Postgres through Prisma and emails go through BullMQ with a worker. Seed Postgres tables with `npm run seed`.

## Run locally, no Docker

```bash
npm run install:all
npm run dev
```

Without `DATABASE_URL` the API boots with seeded in memory data. Without `REDIS_URL` email jobs are logged to the console. Everything else works the same, including Socket.io presence.

## Tests and build

```bash
npm test
npm run build
```

## Deploy on Vercel, read this first

Vercel serverless functions cannot hold a long lived Socket.io server or a BullMQ worker. This project is built for that reality:

- The REST API runs as a Vercel serverless function from `server/api/index.js`.
- On Vercel the client detects that Socket.io cannot connect and falls back to polling every 15 seconds, with demo presence. Cards, comments, search and roles all still work.
- Email invites and reminders fall back to console logging unless `REDIS_URL` points at Upstash Redis, in which case jobs are queued. A worker still needs a long lived host such as Railway, Render or a small VPS to actually send mail.
- For persistence on Vercel, create a free Neon Postgres database and set `DATABASE_URL`. State then survives between serverless invocations through Prisma.
- True real time presence needs the Node server on a long lived host. Run `server/src/index.js` on Railway, Render or a VPS with Postgres and Redis, then point `VITE_API_URL` at it and Socket.io works fully.

### Vercel steps, two projects from one GitHub repo

1. Push this folder to GitHub.
2. Optional but recommended: create a free Neon Postgres database and copy its connection string. Optional: create a free Upstash Redis database and copy its Redis URL.
3. Vercel project one, backend. Import the repo, set Root Directory to `server`, framework preset Other. Add env vars `JWT_SECRET` with a long random value, `CLIENT_URL` with your frontend URL after step 4, plus `DATABASE_URL` and `REDIS_URL` if you created them. Deploy and copy the backend URL.
4. Vercel project two, frontend. Import the same repo, set Root Directory to `client`, framework preset Vite. Add env var `VITE_API_URL` with the backend URL from step 3, no trailing slash. Deploy.
5. Go back to the backend project, set `CLIENT_URL` to the frontend URL, and redeploy the backend.
6. Open the frontend, use a demo role button, drag a card, open it, add a comment. Check `your-backend-url/api/health` to see which mode is active.

## Project structure

```
client/   React TypeScript app, landing page and board
server/   Express API, Socket.io server, Prisma schema and seed, tests
docker-compose.yml   Postgres, Redis and API services
docs/     Screenshots and GIF go here
```

## Honest limitations

- Attachments store file metadata. File bytes are not persisted to object storage yet. Add Cloudinary or S3 for production.
- Email sending is queued and logged. Plug Resend or Nodemailer into the BullMQ worker to send real mail.
- Runtime state is a seeded working set mirrored to a Prisma `AppState` document when `DATABASE_URL` is set. Relational Prisma models and a seed script are included for a full relational migration path.
- One workspace is seeded. Workspace creation UI is the natural next step.
