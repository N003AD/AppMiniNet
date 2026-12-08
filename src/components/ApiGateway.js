'use strict';
const fs = require('fs');
const express = require('express');
const yaml = require('js-yaml');
const swaggerUi = require('swagger-ui-express');
const path = require('path');
const { Component } = require('../kernel/Component');
const { AppError, E } = require('../kernel/errors');

const REQUIRED = ['users', 'auth', 'posts', 'friends', 'feed', 'messages', 'notifications', 'recommendations', 'media', 'realtime', 'audit'];
const ids = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw E.badRequest('Identifiant invalide'); return n; };
const optId = (v) => (v === undefined ? null : ids(v));

/** Passerelle REST (couche API) : traduit HTTP ⇄ appels de ports. Ne contient aucune logique métier. */
class ApiGateway extends Component {
  static descriptor = {
    description: 'API REST /api/v1, sécurité JWT, documentation Swagger UI, service des fichiers statiques.',
    ports: [
      { name: 'http', kind: 'HttpServerPort', protocol: 'HTTP/REST' },
      ...REQUIRED.map((n) => ({ name: n, kind: 'RequiredPort', interface: 'I' + n[0].toUpperCase() + n.slice(1) })),
    ],
  };
  async onStart() {
    const { root, port, uploadsDir, openapiFile } = this.ctx.config;
    const app = this.app = express();
    app.disable('x-powered-by');
    app.use(express.json({ limit: '3mb' }));
    app.use((req, res, next) => { // trace du connecteur REST
      const t = Date.now();
      res.on('finish', () => { if (req.path.startsWith('/api/v1') && !req.path.includes('/architecture/stream')) this.ctx.connector('http').hit(req.method, req.path, res.statusCode, Date.now() - t); });
      next();
    });
    app.use(express.static(path.join(root, 'public')));
    app.use('/uploads', express.static(uploadsDir));
    const spec = yaml.load(fs.readFileSync(openapiFile, 'utf8'));
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'MiniNet API' }));
    app.get('/openapi.json', (req, res) => res.json(spec));

    const api = express.Router(); app.use('/api/v1', api);
    const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).then((r) => { if (r !== undefined && !res.headersSent) res.json(r); }).catch(next);
    const auth = (req, res, next) => {
      const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
      const token = m ? m[1] : req.query.token;
      if (!token) return next(E.unauthorized());
      this.use('auth').verifyToken(token).then((v) => { req.uid = v.userId; next(); }, next);
    };
    const U = (req) => req.uid;
    const created = (res, v) => { res.status(201).json(v); };

    api.get('/health', h(() => ({ status: 'ok', time: Date.now() })));
    // --- Auth
    api.post('/auth/register', h(async (req, res) => created(res, await this.use('users').register(req.body))));
    api.post('/auth/login', h((req) => this.use('users').login(req.body)));
    api.get('/auth/me', auth, h((req) => this.use('users').getSelf(U(req))));
    // --- Utilisateurs
    api.get('/users', auth, h((req) => this.use('users').searchUsers(req.query.q)));
    api.patch('/users/me', auth, h((req) => this.use('users').updateProfile(U(req), req.body)));
    api.get('/users/:id', auth, h(async (req) => {
      const id = ids(req.params.id);
      const [profile, relation] = await Promise.all([this.use('users').getProfile(id), this.use('friends').relation(U(req), id)]);
      return { ...profile, relation };
    }));
    api.get('/users/:id/posts', auth, h((req) => this.use('posts').listUserPosts(ids(req.params.id), U(req), optId(req.query.before))));
    // --- Publications
    api.post('/posts', auth, h(async (req, res) => created(res, await this.use('posts').createPost(U(req), req.body))));
    api.get('/posts/:id', auth, h((req) => this.use('posts').getPost(ids(req.params.id), U(req))));
    api.delete('/posts/:id', auth, h(async (req, res) => { await this.use('posts').deletePost(U(req), ids(req.params.id)); res.status(204).end(); }));
    api.put('/posts/:id/like', auth, h((req) => this.use('posts').like(U(req), ids(req.params.id))));
    api.delete('/posts/:id/like', auth, h((req) => this.use('posts').unlike(U(req), ids(req.params.id))));
    api.get('/posts/:id/comments', auth, h((req) => this.use('posts').listComments(ids(req.params.id))));
    api.post('/posts/:id/comments', auth, h(async (req, res) => created(res, await this.use('posts').addComment(U(req), ids(req.params.id), req.body.content))));
    // --- Fil & recommandations
    api.get('/feed', auth, h((req) => this.use('feed').getFeed(U(req), optId(req.query.before))));
    api.get('/trending', auth, h((req) => this.use('recommendations').trending(U(req))));
    // --- Amis
    api.get('/friends', auth, h((req) => this.use('friends').listFriends(U(req))));
    api.get('/friends/suggestions', auth, h((req) => this.use('recommendations').suggestFriends(U(req))));
    api.get('/friends/requests', auth, h(async (req) => ({ incoming: await this.use('friends').incoming(U(req)), outgoing: await this.use('friends').outgoing(U(req)) })));
    api.post('/friends/requests', auth, h(async (req, res) => created(res, await this.use('friends').sendRequest(U(req), ids(req.body.userId)))));
    api.post('/friends/requests/:userId/accept', auth, h((req) => this.use('friends').accept(U(req), ids(req.params.userId))));
    api.post('/friends/requests/:userId/decline', auth, h((req) => this.use('friends').decline(U(req), ids(req.params.userId))));
    api.delete('/friends/:userId', auth, h((req) => this.use('friends').remove(U(req), ids(req.params.userId))));
    // --- Messages privés
    api.get('/messages/unread', auth, h((req) => this.use('messages').unreadCount(U(req))));
    api.get('/messages', auth, h((req) => this.use('messages').conversations(U(req))));
    api.get('/messages/:userId', auth, h((req) => this.use('messages').history(U(req), ids(req.params.userId))));
    api.post('/messages/:userId', auth, h(async (req, res) => created(res, await this.use('messages').send(U(req), ids(req.params.userId), req.body.content))));
    api.post('/messages/:userId/read', auth, h((req) => this.use('messages').markRead(U(req), ids(req.params.userId))));
    // --- Notifications
    api.get('/notifications', auth, h(async (req) => ({ items: await this.use('notifications').list(U(req)), ...(await this.use('notifications').unreadCount(U(req))) })));
    api.post('/notifications/read', auth, h((req) => this.use('notifications').markAllRead(U(req))));
    // --- Médias
    api.post('/media', auth, h(async (req, res) => created(res, await this.use('media').saveImage(req.body.dataUrl))));
    // --- Temps réel & architecture
    api.get('/stream', auth, h(async (req, res) => { await this.use('realtime').openStream(U(req), res); }));
    api.get('/architecture', auth, h(() => this.ctx.introspect()));
    api.get('/architecture/acme', auth, (req, res) => res.type('text/plain').send(this.ctx.acme()));
    api.get('/architecture/stream', auth, h(async (req, res) => { await this.use('realtime').openArchitectureStream(res); }));
    api.get('/architecture/audit', auth, h(async () => ({ stats: await this.use('audit').stats(), recent: await this.use('audit').recent(30) })));
    api.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route inconnue' } }));
    // --- Erreurs
    app.use((err, req, res, next) => {
      if (res.headersSent) return next(err);
      if (err.type === 'entity.too.large') err = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Requête trop volumineuse');
      else if (err instanceof SyntaxError && err.status === 400) err = E.badRequest('JSON invalide');
      if (!(err instanceof AppError)) { console.error(err); err = new AppError(500, 'INTERNAL', 'Erreur interne'); }
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    });
    await new Promise((ok) => { this.server = app.listen(port, ok); });
  }
  async onStop() { if (this.server) { this.server.closeAllConnections?.(); await new Promise((ok) => this.server.close(ok)); } }
}
module.exports = { ApiGateway };
