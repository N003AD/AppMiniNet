'use strict';
const { E } = require('./errors');
const { csv } = require('./acme');

/**
 * CYCLE DE VIE d'un composant (géré par le Conteneur et l'Hôte) :
 *   CREATED      le composant est instancié (new)
 *   ENCAPSULATED le composant est placé dans son conteneur, le contexte lui est injecté (onInit)
 *   DEPLOYED     le conteneur est enregistré dans la structure d'accueil (Host), ports exposés
 *   CONNECTED    les connecteurs (bus logiciel, appels, files) sont attachés aux ports
 *   STARTED      le composant sert des requêtes (onStart)
 *   STOPPED      arrêt propre (onStop)
 */
const STATES = ['CREATED', 'ENCAPSULATED', 'DEPLOYED', 'CONNECTED', 'STARTED', 'STOPPED'];

class Container {
  constructor(name, component, host, spec) {
    this.name = name; this.component = component; this.host = host; this.spec = spec;
    this.descriptor = component.constructor.descriptor || { ports: [] };
    this.required = {}; this.queues = {}; this.connectors = {}; this.bus = null; this.publishPort = null;
    this.metrics = { calls: 0, errors: 0, totalMs: 0, events: 0, lastAt: 0 };
    this.state = null; this.history = [];
    this.transition('CREATED');
  }
  transition(state) {
    this.state = state; this.history.push({ state, at: Date.now() });
    this.host.monitor.trace({ kind: 'lifecycle', from: this.name, to: this.name, method: state, ok: true });
  }
  portProps(name) { return (this.spec.ports.find((p) => p.name === name) || {}).props || {}; }
  providedPort(name) { return this.descriptor.ports.find((p) => p.name === name && p.kind === 'ProvidedPort'); }

  /** Contexte injecté : l'UNIQUE fenêtre du composant sur le reste du système. */
  makeContext() {
    return {
      name: this.name, config: this.host.config, monitor: this.host.monitor,
      introspect: () => this.host.describe(), acme: () => this.host.acmeText,
      use: (port) => { const p = this.required[port]; if (!p) throw new Error(`${this.name}: port requis '${port}' non connecté`); return p; },
      publish: (topic, payload) => {
        const port = this.descriptor.ports.find((p) => p.kind === 'PublishPort');
        if (!this.bus || !port || !port.topics.includes(topic)) throw new Error(`${this.name}: publication de '${topic}' non déclarée dans l'architecture`);
        this.bus.publish(this.name, topic, payload);
      },
      enqueue: (port, msg) => { const q = this.queues[port]; if (!q) throw new Error(`${this.name}: file '${port}' non connectée`); q.enqueue(this.name, msg); },
      connector: (port) => this.connectors[port],
      log: (...a) => console.log(`[${this.name}]`, ...a),
    };
  }
  async encapsulate() { await this.component.onInit(this.makeContext()); this.transition('ENCAPSULATED'); }
  deploy() { this.transition('DEPLOYED'); }
  connect() {
    for (const p of this.descriptor.ports.filter((x) => x.kind === 'RequiredPort')) {
      if (!this.required[p.name]) throw new Error(`${this.name}: port requis '${p.name}' sans connecteur`);
    }
    this.transition('CONNECTED');
  }
  async start() { await this.component.onStart(); this.transition('STARTED'); }
  async stop() { if (this.state === 'STARTED') { await this.component.onStop(); this.transition('STOPPED'); } }

  /** Appel d'un port fourni : l'intercepteur du conteneur contrôle, mesure et isole le composant. */
  async invoke(port, method, args) {
    const def = this.providedPort(port);
    if (!def || !def.methods.includes(method)) throw new Error(`${this.name}.${port}: opération '${method}' absente du contrat`);
    if (this.state !== 'STARTED') throw E.unavailable(`${this.name} indisponible (${this.state})`);
    const t = Date.now(); this.metrics.calls++;
    try { return await this.component[method](...args); }
    catch (e) { if (!e.status || e.status >= 500) this.metrics.errors++; throw e; }
    finally { this.metrics.totalMs += Date.now() - t; this.metrics.lastAt = Date.now(); }
  }
  async deliver(topic, payload, meta) {
    const port = this.descriptor.ports.find((p) => p.kind === 'SubscribePort');
    if (!port || !port.topics.some((p) => require('./connectors').TYPES.EventBus.match(p, topic))) return;
    this.metrics.events++; this.metrics.lastAt = Date.now();
    await this.component.onEvent(topic, payload, meta);
  }
  async deliverQueue(port, message) { this.metrics.events++; this.metrics.lastAt = Date.now(); await this.component.onQueueMessage(port, message); }

  describe() {
    return {
      name: this.name, state: this.state, history: this.history, metrics: this.metrics,
      layer: this.spec.props.layer, description: this.descriptor.description || '', source: this.spec.props.source,
      type: this.spec.type, ports: this.spec.ports.map((p) => ({ name: p.name, kind: p.kind, ...p.props, methods: csv(p.props.methods), topics: csv(p.props.topics) })),
    };
  }
}
module.exports = { Container, STATES };
