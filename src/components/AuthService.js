'use strict';
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Component } = require('../kernel/Component');
const { E } = require('../kernel/errors');

/** Sécurité : hachage des mots de passe et jetons JWT. */
class AuthService extends Component {
  static descriptor = {
    description: 'Hachage bcrypt des mots de passe, émission et vérification des jetons JWT.',
    ports: [{ name: 'api', kind: 'ProvidedPort', interface: 'IAuth', methods: ['hashPassword', 'verifyPassword', 'signToken', 'verifyToken'] }],
  };
  async hashPassword(plain) { return bcrypt.hash(plain, 8); }
  async verifyPassword(plain, hash) { return bcrypt.compare(plain, hash); }
  async signToken(userId) { return jwt.sign({ sub: userId }, this.ctx.config.jwtSecret, { expiresIn: '7d' }); }
  async verifyToken(token) {
    try { return { userId: jwt.verify(token, this.ctx.config.jwtSecret).sub }; }
    catch { throw E.unauthorized('Jeton invalide ou expiré'); }
  }
}
module.exports = { AuthService };
