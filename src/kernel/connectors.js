'use strict';
/**
 * CONNECTEURS : ils définissent les modes d'interaction entre composants.
 *  ProcedureCall  – appel synchrone (requête/réponse), rôles caller / callee
 *  EventBus       – publish/subscribe asynchrone, rôles publisher / subscriber
 *  MessageQueue   – file point-à-point asynchrone, rôles producer / consumer
 *  RestConnector  – HTTP/REST, rôles client / server
 *  StreamConnector– Server-Sent Events (push), rôles consumer / producer
 */
class Connector {
  constructor(name, type, host) { this.name = name; this.type = type; this.host = host; this.attached = []; this.stats = { messages: 0, errors: 0, totalMs: 0 }; }
  attach(role, container, port) { this.attached.push({ role, component: container.name, port }); this.onAttach(role, container, port); }
  onAttach() {}
  finalize() {}
  record(ms, ok = true) { this.stats.messages++; this.stats.totalMs += ms; if (!ok) this.stats.errors++; }
  describe() { return { name: this.name, type: this.type, attached: this.attached, stats: this.stats }; }
}

class ProcedureCall extends Connector {
  constructor(...a) { super(...a); this.callers = []; this.callee = null; }
  onAttach(role, container, port) {
    if (role === 'caller') this.callers.push({ container, port });
    else if (role === 'callee') this.callee = { container, port };
    else throw new Error(`${this.name}: rôle inconnu ${role}`);
  }
  finalize() {
    if (!this.callee || !this.callers.length) throw new Error(`${this.name}: rôles caller/callee non satisfaits`);
    for (const c of this.callers) c.container.required[c.port] = this.proxy(c.container.name);
  }
  proxy(from) {
    const self = this, { container, port } = this.callee;
    return new Proxy({}, {
      get: (_, method) => (typeof method !== 'string' || method === 'then') ? undefined : async (...args) => {
        const t = Date.now(); let ok = true;
        try { return await container.invoke(port, method, args); }
        catch (e) { ok = false; throw e; }
        finally {
          const ms = Date.now() - t; self.record(ms, ok);
          self.host.monitor.trace({ kind: 'call', connector: self.name, from, to: container.name, method, ms, ok });
        }
      },
    });
  }
}

class EventBus extends Connector {
  constructor(...a) { super(...a); this.subs = []; this.history = []; this.topicStats = {}; this.seq = 0; }
  onAttach(role, container, port) {
    if (role === 'publisher') { container.bus = this; container.publishPort = port; }
    else if (role === 'subscriber') {
      const topics = require('./acme').csv(container.portProps(port).topics);
      this.subs.push({ container, topics });
    } else throw new Error(`${this.name}: rôle inconnu ${role}`);
  }
  static match(pattern, topic) {
    return pattern === '#' || pattern === topic || (pattern.endsWith('.*') && topic.startsWith(pattern.slice(0, -1)));
  }
  publish(from, topic, payload) {
    const meta = { id: ++this.seq, topic, from, at: Date.now() };
    const targets = this.subs.filter((s) => s.topics.some((p) => EventBus.match(p, topic)));
    this.history.push({ ...meta, to: targets.map((t) => t.container.name) }); if (this.history.length > 200) this.history.shift();
    this.topicStats[topic] = (this.topicStats[topic] || 0) + 1;
    this.host.monitor.trace({ kind: 'event', connector: this.name, from, to: targets.map((t) => t.container.name).join(','), method: topic, ok: true });
    for (const s of targets) setImmediate(async () => {
      const t = Date.now(); let ok = true;
      try { await s.container.deliver(topic, payload, meta); } catch (e) { ok = false; console.error(`[bus] ${s.container.name} a échoué sur ${topic}:`, e.message); }
      this.record(Date.now() - t, ok);
    });
  }
  describe() { return { ...super.describe(), topics: this.topicStats }; }
}

class MessageQueue extends Connector {
  constructor(...a) { super(...a); this.consumer = null; this.queue = []; this.draining = false; }
  onAttach(role, container, port) {
    if (role === 'producer') container.queues[port] = this;
    else if (role === 'consumer') this.consumer = { container, port };
    else throw new Error(`${this.name}: rôle inconnu ${role}`);
  }
  enqueue(from, message) {
    this.queue.push({ from, message });
    this.host.monitor.trace({ kind: 'queue', connector: this.name, from, to: this.consumer.container.name, method: 'enqueue', ok: true });
    setImmediate(() => this.drain());
  }
  async drain() {
    if (this.draining) return; this.draining = true;
    while (this.queue.length) {
      const { message } = this.queue.shift(); const t = Date.now(); let ok = true;
      try { await this.consumer.container.deliverQueue(this.consumer.port, message); } catch (e) { ok = false; console.error(`[queue] ${this.name}:`, e.message); }
      this.record(Date.now() - t, ok);
    }
    this.draining = false;
  }
  describe() { return { ...super.describe(), depth: this.queue.length }; }
}

class Passive extends Connector {
  onAttach(role, container, port) { container.connectors[port] = this; }
}
class RestConnector extends Passive {
  hit(method, path, status, ms) {
    this.record(ms, status >= 500);
    this.host.monitor.trace({ kind: 'http', connector: this.name, from: 'WebClient', to: 'ApiGateway', method: `${method} ${path}`, status, ms, ok: status < 500 });
  }
}
class StreamConnector extends Passive {
  push(to, event) { this.record(0); this.host.monitor.trace({ kind: 'stream', connector: this.name, from: 'RealtimeGateway', to: 'WebClient', method: `SSE ${event} → user ${to}`, ok: true }); }
}

const TYPES = { ProcedureCall, EventBus, MessageQueue, RestConnector, StreamConnector };
module.exports = { make: (name, type, host) => { const C = TYPES[type]; if (!C) throw new Error(`Type de connecteur inconnu: ${type}`); return new C(name, type, host); }, TYPES };
