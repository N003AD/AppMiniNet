'use strict';
const { Component } = require('../kernel/Component');
const { E } = require('../kernel/errors');
const BANNED = ['connard', 'salaud', 'idiot', 'spamlink'];

/** Modération & validation du contenu (filtre synchrone appelé par PostManager et MessageService). */
class ContentModerator extends Component {
  static descriptor = {
    description: 'Valide la longueur, filtre les termes interdits et contrôle les URL.',
    ports: [{ name: 'api', kind: 'ProvidedPort', interface: 'IModeration', methods: ['checkText', 'checkUrl'] }],
  };
  async checkText(text, { max = 280, required = true } = {}) {
    const t = String(text ?? '').trim();
    if (required && !t) throw E.invalid('Le contenu ne peut pas être vide');
    if (t.length > max) throw E.invalid(`Le contenu dépasse ${max} caractères`);
    const low = t.toLowerCase();
    const hit = BANNED.find((w) => low.includes(w));
    if (hit) throw E.invalid('Contenu refusé par la modération');
    return t;
  }
  async checkUrl(url, { allowLocal = false } = {}) {
    const u = String(url ?? '').trim();
    if (allowLocal && u.startsWith('/uploads/')) return u;
    try { const p = new URL(u); if (!['http:', 'https:'].includes(p.protocol)) throw new Error(); return p.toString(); }
    catch { throw E.invalid('URL invalide (http/https attendu)'); }
  }
}
module.exports = { ContentModerator };
