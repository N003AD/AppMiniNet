'use strict';
const fs = require('fs');
const path = require('path');
const { Component } = require('../kernel/Component');

/** Observateur universel du bus (topic '#') : journal d'audit fichier + compteurs. */
class AuditLogger extends Component {
  static descriptor = {
    description: 'Abonné « # » du bus : journalise tous les événements métier (fichier + mémoire).',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'IAudit', methods: ['recent', 'stats'] },
      { name: 'subscribe', kind: 'SubscribePort', topics: ['#'] },
    ],
  };
  ring = []; counts = {};
  async onStart() { fs.mkdirSync(path.dirname(this.ctx.config.auditFile), { recursive: true }); }
  async onEvent(topic, payload, meta) {
    const line = { at: meta.at, id: meta.id, topic, from: meta.from, payload };
    this.ring.push(line); if (this.ring.length > 200) this.ring.shift();
    this.counts[topic] = (this.counts[topic] || 0) + 1;
    fs.appendFile(this.ctx.config.auditFile, JSON.stringify(line) + '\n', () => {});
  }
  async recent(limit = 50) { return this.ring.slice(-limit).reverse(); }
  async stats() { return { total: Object.values(this.counts).reduce((a, b) => a + b, 0), byTopic: this.counts }; }
}
module.exports = { AuditLogger };
