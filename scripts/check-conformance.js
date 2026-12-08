'use strict';
const fs = require('fs');
const path = require('path');
const cfg = require('../src/config');
const registry = require('../src/components');
const { buildModel } = require('../src/kernel/acme');
const { checkModel, checkIsolation } = require('../src/kernel/conformance');

const model = buildModel(fs.readFileSync(cfg.acmeFile, 'utf8'));
const violations = [...checkModel(model, registry, cfg.root), ...checkIsolation(path.join(cfg.root, 'src', 'components'), Object.keys(registry))];
console.log(`ACME : système ${model.name} — ${model.components.length} composants, ${model.connectors.length} connecteurs, ${model.attachments.length} attachements`);
if (violations.length) { console.error('\n✘ NON CONFORME\n - ' + violations.join('\n - ')); process.exit(1); }
console.log('✔ Architecture conforme au code : ports, méthodes, topics, rôles de connecteurs, isolation des composants.');
