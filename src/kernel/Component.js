'use strict';
/**
 * Classe de base des composants. Un composant NE CONNAÎT PAS les autres composants :
 * il ne voit que son contexte (ctx) fourni par le Conteneur, et ses ports.
 *  - this.use('storage')       → port requis (appel de procédure via connecteur)
 *  - this.publish(topic, data) → port de publication (bus d'événements)
 *  - this.enqueue(port, msg)   → port producteur (file de messages asynchrone)
 */
class Component {
  async onInit(ctx) { this.ctx = ctx; }
  async onStart() {}
  async onStop() {}
  async onEvent(/* topic, payload, meta */) {}
  async onQueueMessage(/* port, message */) {}
  use(port) { return this.ctx.use(port); }
  publish(topic, payload) { return this.ctx.publish(topic, payload); }
  enqueue(port, msg) { return this.ctx.enqueue(port, msg); }
}
module.exports = { Component };
