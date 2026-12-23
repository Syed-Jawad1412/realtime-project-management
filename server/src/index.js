const http = require('http');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const { app, setIo, SECRET } = require('./app');
const store = require('./store');

const port = process.env.PORT || 4000;
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : true, credentials: true } });
setIo(io);
const presence = new Map(); // socketId -> {userId,name,boardId}
io.use((socket, next) => {
  try { socket.user = jwt.verify(socket.handshake.auth.token, SECRET); next(); }
  catch { next(new Error('Login required')); }
});
io.on('connection', (socket) => {
  socket.join('user:' + socket.user.id);
  socket.on('board:join', ({ boardId, name }) => {
    socket.join('board:' + boardId);
    presence.set(socket.id, { userId: socket.user.id, name: name || 'Teammate', boardId });
    const online = [...presence.values()].filter((p) => p.boardId === boardId);
    io.to('board:' + boardId).emit('presence', { online, count: online.length });
  });
  socket.on('cursor', (pos) => {
    const p = presence.get(socket.id);
    if (p) socket.to('board:' + p.boardId).emit('cursor', { ...pos, name: p.name, userId: p.userId });
  });
  socket.on('disconnect', () => {
    const p = presence.get(socket.id);
    presence.delete(socket.id);
    if (p) {
      const online = [...presence.values()].filter((x) => x.boardId === p.boardId);
      io.to('board:' + p.boardId).emit('presence', { online, count: online.length });
    }
  });
});
store.initPersistence().then((mode) => {
  server.listen(port, () => console.log(`FlowSync API on http://localhost:${port} storage=${mode} docs=/api/docs`));
});
