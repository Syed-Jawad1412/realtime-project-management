// Vercel serverless entry. Socket.io needs a long lived server, so on Vercel
// only the REST API runs here and the client falls back to polling presence.
const { app } = require('../src/app');
const store = require('../src/store');
store.initPersistence();
module.exports = app;
