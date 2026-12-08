'use strict';
const { Component } = require('../kernel/Component');
const { E } = require('../kernel/errors');
const COLORS = ['#7c5cff', '#ff5c8a', '#22c1c3', '#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#a855f7'];

/** Gestion des comptes : inscription, authentification, profils. */
class UserManager extends Component {
  static descriptor = {
    description: 'Inscription, connexion, profils et recherche d\'utilisateurs.',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'IUserManager', methods: ['register', 'login', 'getSelf', 'getProfile', 'searchUsers', 'updateProfile'] },
      { name: 'storage', kind: 'RequiredPort', interface: 'IStorage' },
      { name: 'auth', kind: 'RequiredPort', interface: 'IAuth' },
      { name: 'publish', kind: 'PublishPort', topics: ['user.registered'] },
    ],
  };
  async register({ username, email, displayName, password } = {}) {
    const errs = {};
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username || '')) errs.username = '3 à 20 caractères : lettres, chiffres, _';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) errs.email = 'Email invalide';
    if (!password || password.length < 6) errs.password = '6 caractères minimum';
    if (displayName && displayName.length > 40) errs.displayName = '40 caractères maximum';
    if (Object.keys(errs).length) throw E.invalid('Données d\'inscription invalides', errs);
    const storage = this.use('storage');
    if (await storage.getUserByLogin(username) || await storage.getUserByLogin(email)) throw E.conflict('Nom d\'utilisateur ou email déjà utilisé');
    const passwordHash = await this.use('auth').hashPassword(password);
    const user = await storage.createUser({ username, email, displayName: (displayName || username).trim(), passwordHash, avatarColor: COLORS[Math.floor(Math.random() * COLORS.length)] });
    this.publish('user.registered', { userId: user.id });
    return { token: await this.use('auth').signToken(user.id), user: { ...user, email } };
  }
  async login({ login, password } = {}) {
    const u = await this.use('storage').getUserByLogin(String(login || ''));
    if (!u || !(await this.use('auth').verifyPassword(String(password || ''), u.passwordHash))) throw E.unauthorized('Identifiants incorrects');
    const { passwordHash, ...user } = u;
    return { token: await this.use('auth').signToken(u.id), user };
  }
  async getSelf(userId) {
    const u = await this.use('storage').getUserByLogin((await this.use('storage').getUserById(userId) || {}).username || '');
    if (!u) throw E.notFound('Utilisateur introuvable');
    const { passwordHash, ...user } = u; return user;
  }
  async getProfile(id) {
    const storage = this.use('storage');
    const u = await storage.getUserById(id);
    if (!u) throw E.notFound('Utilisateur introuvable');
    return { ...u, stats: await storage.getUserStats(id) };
  }
  async searchUsers(q) { return q && q.trim() ? this.use('storage').searchUsers(q.trim()) : this.use('storage').listNewestUsers(20); }
  async updateProfile(userId, { displayName, bio, avatarColor } = {}) {
    if (displayName !== undefined && (!displayName.trim() || displayName.length > 40)) throw E.invalid('Nom affiché invalide (1 à 40 caractères)');
    if (bio !== undefined && bio.length > 160) throw E.invalid('Bio limitée à 160 caractères');
    if (avatarColor !== undefined && !/^#[0-9a-fA-F]{6}$/.test(avatarColor)) throw E.invalid('Couleur invalide');
    return this.use('storage').updateUser(userId, { displayName: displayName?.trim(), bio, avatarColor });
  }
}
module.exports = { UserManager };
