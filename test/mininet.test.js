'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createSystem } = require('../src/server');
const { buildModel } = require('../src/kernel/acme');
const { checkModel, checkIsolation } = require('../src/kernel/conformance');
const registry = require('../src/components');
const cfg = require('../src/config');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mininet-'));
let host, base;
const call = async (p, { method = 'GET', body, token } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: r.status === 204 ? null : await r.json() };
};
const signup = async (u) => { const r = await call('/auth/register', { method: 'POST', body: { username: u, email: `${u}@t.io`, password: 'secret123' } }); return { token: r.body.token, id: r.body.user.id }; };
const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));

test.before(async () => {
  host = await createSystem({ port: 0, dbFile: path.join(tmp, 'db.sqlite'), uploadsDir: path.join(tmp, 'up'), auditFile: path.join(tmp, 'audit.log') });
  base = `http://127.0.0.1:${host.containers.ApiGateway.component.server.address().port}/api/v1`;
});
test.after(async () => { await host.stop(); });

test('ARCHITECTURE : le code est conforme à la spécification ACME', () => {
  const model = buildModel(fs.readFileSync(cfg.acmeFile, 'utf8'));
  assert.deepStrictEqual(checkModel(model, registry, cfg.root), []);
  assert.deepStrictEqual(checkIsolation(path.join(cfg.root, 'src', 'components'), Object.keys(registry)), []);
});
test('CYCLE DE VIE : tous les composants sont STARTED après CREATED→ENCAPSULATED→DEPLOYED→CONNECTED', () => {
  for (const c of Object.values(host.containers)) assert.deepStrictEqual(c.history.map((h) => h.state), ['CREATED', 'ENCAPSULATED', 'DEPLOYED', 'CONNECTED', 'STARTED']);
});
test('CONTRAT : un composant ne peut pas publier un topic non déclaré', () => {
  assert.throws(() => host.containers.UserManager.makeContext().publish('post.created', {}), /non déclarée/);
});
test('Auth : inscription, doublon, login, jeton requis', async () => {
  const a = await signup('cheikh');
  assert.ok(a.token);
  assert.strictEqual((await call('/auth/register', { method: 'POST', body: { username: 'cheikh', email: 'x@t.io', password: 'secret123' } })).status, 409);
  assert.strictEqual((await call('/auth/register', { method: 'POST', body: { username: 'a', email: 'bad', password: '1' } })).status, 422);
  assert.strictEqual((await call('/auth/login', { method: 'POST', body: { login: 'cheikh', password: 'wrong' } })).status, 401);
  assert.strictEqual((await call('/auth/login', { method: 'POST', body: { login: 'cheikh', password: 'secret123' } })).status, 200);
  assert.strictEqual((await call('/feed')).status, 401);
});
test('Scénario social : amis → publication → fil → like → notification → message privé', async () => {
  const fatou = await signup('fatou'), mamadou = await signup('mamadou');
  // message refusé avant amitié
  assert.strictEqual((await call(`/messages/${fatou.id}`, { method: 'POST', token: mamadou.token, body: { content: 'yo' } })).status, 403);
  assert.strictEqual((await call('/friends/requests', { method: 'POST', token: mamadou.token, body: { userId: fatou.id } })).status, 201);
  assert.strictEqual((await call('/friends/requests', { method: 'POST', token: mamadou.token, body: { userId: fatou.id } })).status, 409);
  await wait();
  assert.strictEqual((await call('/notifications', { token: fatou.token })).body.items[0].type, 'friend_request');
  assert.strictEqual((await call(`/friends/requests/${mamadou.id}/accept`, { method: 'POST', token: fatou.token })).body.relation, 'friends');
  // publication
  const p = (await call('/posts', { method: 'POST', token: fatou.token, body: { kind: 'text', content: 'Hello MiniNet' } })).body;
  assert.strictEqual((await call('/posts', { method: 'POST', token: fatou.token, body: { kind: 'text', content: '' } })).status, 422);
  assert.strictEqual((await call('/posts', { method: 'POST', token: fatou.token, body: { kind: 'link', linkUrl: 'javascript:alert(1)' } })).status, 422);
  const feed = (await call('/feed', { token: mamadou.token })).body;
  assert.ok(feed.items.some((i) => i.id === p.id));
  await call(`/posts/${p.id}/like`, { method: 'PUT', token: mamadou.token });
  await call(`/posts/${p.id}/comments`, { method: 'POST', token: mamadou.token, body: { content: 'Super' } });
  await wait();
  const notifs = (await call('/notifications', { token: fatou.token })).body;
  assert.ok(notifs.items.some((n) => n.type === 'like') && notifs.items.some((n) => n.type === 'comment'));
  assert.strictEqual((await call(`/posts/${p.id}`, { method: 'DELETE', token: mamadou.token })).status, 403);
  // messagerie
  assert.strictEqual((await call(`/messages/${fatou.id}`, { method: 'POST', token: mamadou.token, body: { content: 'Salut fatou' } })).status, 201);
  assert.strictEqual((await call('/messages/unread', { token: fatou.token })).body.count, 1);
  assert.strictEqual((await call('/messages', { token: fatou.token })).body[0].unread, 1);
  await call(`/messages/${mamadou.id}/read`, { method: 'POST', token: fatou.token });
  assert.strictEqual((await call('/messages/unread', { token: fatou.token })).body.count, 0);
  assert.strictEqual((await call(`/posts/${p.id}`, { method: 'DELETE', token: fatou.token })).status, 204);
});
test('Recommandation : amis d\'amis suggérés', async () => {
  const x = await signup('xavier'), y = await signup('yann'), z = await signup('zoe');
  for (const [a, b] of [[x, y], [y, z]]) { await call('/friends/requests', { method: 'POST', token: a.token, body: { userId: b.id } }); await call(`/friends/requests/${a.id}/accept`, { method: 'POST', token: b.token }); }
  const s = (await call('/friends/suggestions', { token: x.token })).body;
  assert.ok(s.find((u) => u.id === z.id && u.mutualFriends === 1));
});
test('Bus & files : le journal d\'audit et les connecteurs ont tracé les échanges', async () => {
  const bus = host.connectors.MiniNetBus, q = host.connectors.PushQueue;
  assert.ok(bus.topicStats['post.created'] >= 1 && bus.topicStats['message.sent'] >= 1);
  assert.ok(q.stats.messages >= 1);
  const arch = (await call('/architecture', { token: (await signup('tracer')).token })).body;
  assert.strictEqual(arch.components.length, 15);
  assert.ok((await call('/architecture/audit', { token: (await signup('tracer2')).token })).body.stats.total > 0);
});
test('Médias : upload d\'image PNG', async () => {
  const u = await signup('mediaman');
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const r = await call('/media', { method: 'POST', token: u.token, body: { dataUrl: png } });
  assert.strictEqual(r.status, 201); assert.match(r.body.url, /^\/uploads\/.+\.png$/);
  assert.strictEqual((await call('/media', { method: 'POST', token: u.token, body: { dataUrl: 'data:text/html;base64,AAAA' } })).status, 422);
});
