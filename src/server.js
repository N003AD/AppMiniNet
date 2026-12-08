'use strict';
const fs = require('fs');
const baseConfig = require('./config');
const registry = require('./components');
const { Host } = require('./kernel/Host');

/** Point d'entrée : lit l'architecture ACME et laisse la structure d'accueil assembler le système. */
async function createSystem(overrides = {}) {
  const config = { ...baseConfig, ...overrides };
  const host = new Host({ acmeText: fs.readFileSync(config.acmeFile, 'utf8'), registry, config });
  await host.assemble();
  await host.start();
  return host;
}
module.exports = { createSystem };

if (require.main === module) {
  createSystem().then((host) => {
    const c = host.config;
    console.log(`\n  MiniNet démarré — ${Object.keys(host.containers).length} composants, ${Object.keys(host.connectors).length} connecteurs`);
    console.log(`  Application  : http://localhost:${c.port}`);
    console.log(`  Swagger UI   : http://localhost:${c.port}/api-docs`);
    console.log(`  Ordre de démarrage : ${host.startOrder().join(' → ')}\n`);
    const bye = async () => { await host.stop(); process.exit(0); };
    process.on('SIGINT', bye); process.on('SIGTERM', bye);
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
