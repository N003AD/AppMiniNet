'use strict';
const { Component } = require('../kernel/Component');
/**
 * Composant de la couche présentation. Son implémentation est le code navigateur (public/app.js) ;
 * ce stub le représente dans le modèle d'exécution pour que ses connecteurs (REST, SSE) soient vérifiés.
 */
class WebClient extends Component {
  static descriptor = {
    description: 'Application web monopage (HTML/CSS/JS) exécutée dans le navigateur.',
    ports: [
      { name: 'http', kind: 'HttpClientPort', protocol: 'HTTP/REST' },
      { name: 'stream', kind: 'StreamClientPort', protocol: 'SSE' },
    ],
  };
}
module.exports = { WebClient };
