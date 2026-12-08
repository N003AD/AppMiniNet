'use strict';
const { Component } = require('../kernel/Component');

/** Passerelle temps réel (Server-Sent Events) : consomme la file de push et alimente les clients connectés. */
class RealtimeGateway extends Component {
  static descriptor = {
    description: 'Diffuse en push (SSE) notifications, messages et nouveautés du fil ; relaie aussi les traces d\'architecture.',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'IRealtime', methods: ['openStream', 'openArchitectureStream', 'connectedUsers'] },
      { name: 'friends', kind: 'RequiredPort', interface: 'IFriendship' },
      { name: 'subscribe', kind: 'SubscribePort', topics: ['post.created'] },
      { name: 'pushIn', kind: 'ConsumerPort', queue: 'push' },
      { name: 'stream', kind: 'StreamServerPort', protocol: 'SSE' },
    ],
  };
  users = new Map(); archClients = new Set();
  async onStart() {
    this.hb = setInterval(() => { for (const set of this.users.values()) for (const r of set) r.write(': ping\n\n'); for (const r of this.archClients) r.write(': ping\n\n'); }, 25000);
    this.hb.unref();
    this.onTrace = (t) => { for (const r of this.archClients) r.write(`event: trace\ndata: ${JSON.stringify(t)}\n\n`); };
    this.ctx.monitor.on('trace', this.onTrace);
  }
  async onStop() {
    clearInterval(this.hb); this.ctx.monitor.off('trace', this.onTrace);
    for (const set of this.users.values()) for (const r of set) r.end();
    for (const r of this.archClients) r.end();
  }
  sse(res) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
  }
  async openStream(userId, res) {
    this.sse(res);
    if (!this.users.has(userId)) this.users.set(userId, new Set());
    this.users.get(userId).add(res);
    res.write(`event: ready\ndata: ${JSON.stringify({ userId })}\n\n`);
    res.on('close', () => { const s = this.users.get(userId); if (s) { s.delete(res); if (!s.size) this.users.delete(userId); } });
  }
  async openArchitectureStream(res) {
    this.sse(res); this.archClients.add(res); res.write('event: ready\ndata: {}\n\n');
    res.on('close', () => this.archClients.delete(res));
  }
  async connectedUsers() { return [...this.users.keys()]; }
  send(userId, event, data) {
    const set = this.users.get(userId); if (!set) return;
    for (const r of set) r.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const c = this.ctx.connector('stream'); if (c) c.push(userId, event);
  }
  async onQueueMessage(port, { userId, event, data }) { this.send(userId, event, data); }
  async onEvent(topic, p) {
    if (topic !== 'post.created') return;
    for (const id of await this.use('friends').listFriendIds(p.authorId)) this.send(id, 'feed', { postId: p.postId, authorId: p.authorId });
  }
}
module.exports = { RealtimeGateway };
