'use strict';
const { EventEmitter } = require('events');
/** Observation de l'exécution : traces des connecteurs et du cycle de vie (alimente le tableau de bord). */
class Monitor extends EventEmitter {
  constructor() { super(); this.setMaxListeners(100); this.ring = []; }
  trace(entry) {
    const e = { at: Date.now(), ...entry };
    this.ring.push(e); if (this.ring.length > 300) this.ring.shift();
    this.emit('trace', e);
  }
}
module.exports = { Monitor };
