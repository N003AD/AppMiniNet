'use strict';
const { buildModel } = require('./acme');
const { Container } = require('./Container');
const { Monitor } = require('./Monitor');
const connectors = require('./connectors');
const { checkModel } = require('./conformance');

/**
 * STRUCTURE D'ACCUEIL (Host / plateforme) : instancie les composants décrits dans l'ACME,
 * les encapsule dans des conteneurs, les déploie, les met en contact via les connecteurs
 * (bus logiciel, appels, files), puis pilote leur démarrage/arrêt dans l'ordre des dépendances.
 */
class Host {
  constructor({ acmeText, registry, config }) {
    this.acmeText = acmeText; this.registry = registry; this.config = config;
    this.monitor = new Monitor(); this.containers = {}; this.connectors = {};
  }
  async assemble() {
    const model = this.model = buildModel(this.acmeText);
    const violations = checkModel(model, this.registry, this.config.root);
    if (violations.length) throw new Error('Architecture non conforme :\n - ' + violations.join('\n - '));
    // 1. CREATED
    for (const spec of model.components) this.containers[spec.name] = new Container(spec.name, new this.registry[spec.name](), this, spec);
    // 2. ENCAPSULATED
    for (const c of Object.values(this.containers)) await c.encapsulate();
    // 3. DEPLOYED
    for (const c of Object.values(this.containers)) c.deploy();
    // 4. CONNECTED (attachements ACME → connecteurs d'exécution)
    for (const k of model.connectors) this.connectors[k.name] = connectors.make(k.name, k.type, this);
    for (const a of model.attachments) this.connectors[a.connector].attach(a.role, this.containers[a.component], a.port);
    for (const k of Object.values(this.connectors)) k.finalize();
    for (const c of Object.values(this.containers)) c.connect();
    return this;
  }
  /** Ordre de démarrage : un fournisseur (callee) démarre avant ses clients (caller). */
  startOrder() {
    const deps = {}; // caller -> [callee]
    for (const k of Object.values(this.connectors)) if (k.type === 'ProcedureCall') for (const c of k.callers) (deps[c.container.name] = deps[c.container.name] || new Set()).add(k.callee.container.name);
    const out = [], seen = new Set();
    const visit = (n) => { if (seen.has(n)) return; seen.add(n); for (const d of deps[n] || []) visit(d); out.push(n); };
    Object.keys(this.containers).forEach(visit);
    return out;
  }
  async start() { for (const n of this.startOrder()) await this.containers[n].start(); return this; }
  async stop() { for (const n of this.startOrder().reverse()) await this.containers[n].stop(); }
  describe() {
    return {
      system: this.model.name, family: this.model.family, startOrder: this.startOrder(),
      components: Object.values(this.containers).map((c) => c.describe()),
      connectors: Object.values(this.connectors).map((k) => k.describe()),
      recentTraces: this.monitor.ring.slice(-60),
    };
  }
}
module.exports = { Host };
