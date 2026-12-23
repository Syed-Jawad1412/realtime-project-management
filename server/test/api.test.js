const test = require('node:test');
const assert = require('node:assert');
const { app } = require('../src/app');

let server, base, token, viewerToken;
test.before(async () => {
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email, password) => (await (await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).token;
  token = await login('owner@flowsync.demo', 'owner123');
  viewerToken = await login('viewer@flowsync.demo', 'viewer123');
});
test.after(() => server.close());
const call = (path, opts = {}, tk = token) => fetch(base + path, { ...opts, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tk, ...(opts.headers || {}) } });

test('health reports modes', async () => {
  const r = await (await fetch(base + '/api/health')).json();
  assert.equal(r.ok, true);
});
test('login rejects wrong password', async () => {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@flowsync.demo', password: 'nope' }) });
  assert.equal(r.status, 401);
});
test('board payload has lists and cards', async () => {
  const r = await (await call('/api/boards/b_launch')).json();
  assert.equal(r.lists.length, 4);
  assert.ok(r.lists.flatMap((l) => l.cards).length >= 7);
  assert.equal(r.members.length, 3);
});
test('create, move, comment and search card', async () => {
  const card = await (await call('/api/cards', { method: 'POST', body: JSON.stringify({ listId: 'l_backlog', title: 'Test card zebra' }) })).json();
  assert.ok(card.id);
  const moved = await (await call('/api/cards/' + card.id, { method: 'PATCH', body: JSON.stringify({ listId: 'l_done', position: 9 }) })).json();
  assert.equal(moved.listId, 'l_done');
  const comment = await call('/api/cards/' + card.id + '/comments', { method: 'POST', body: JSON.stringify({ body: 'Looks good' }) });
  assert.equal(comment.status, 201);
  const found = await (await call('/api/search?q=zebra')).json();
  assert.equal(found.results.length, 1);
});
test('viewer is read only', async () => {
  const r = await call('/api/cards', { method: 'POST', body: JSON.stringify({ listId: 'l_backlog', title: 'Nope' }) }, viewerToken);
  assert.equal(r.status, 403);
});
test('invite queues email through fallback', async () => {
  const r = await (await call('/api/invites', { method: 'POST', body: JSON.stringify({ email: 'new@demo.com', role: 'member' }) })).json();
  assert.equal(r.email.queued, true);
});
test('due date reminders run', async () => {
  const r = await (await call('/api/reminders/run', { method: 'POST', body: '{}' })).json();
  assert.equal(r.ok, true);
});
