'use strict';
/**
 * VÉRIFICATION DE CONFORMITÉ « architecture → code ».
 * Compare le modèle ACME (spécification) avec le code (descripteurs statiques des composants)
 * et vérifie des règles d'isolation par analyse du code source.
 */
const fs = require('fs');
const path = require('path');
const { csv } = require('./acme');

const ROLE_FOR_KIND = { RequiredPort: 'caller', ProvidedPort: 'callee', PublishPort: 'publisher', SubscribePort: 'subscriber', ProducerPort: 'producer', ConsumerPort: 'consumer', HttpClientPort: 'client', HttpServerPort: 'server', StreamClientPort: 'consumer', StreamServerPort: 'producer' };

function checkModel(model, registry, root) {
  const v = [];
  const compByName = Object.fromEntries(model.components.map((c) => [c.name, c]));
  for (const c of model.components) {
    const Cls = registry[c.name];
    if (!Cls) { v.push(`[ACME→code] composant '${c.name}' sans classe d'implémentation`); continue; }
    if (c.props.source && root && !fs.existsSync(path.join(root, c.props.source))) v.push(`[ACME→code] fichier source '${c.props.source}' introuvable pour ${c.name}`);
    const code = (Cls.descriptor && Cls.descriptor.ports) || [];
    for (const p of c.ports) {
      const cp = code.find((x) => x.name === p.name);
      if (!cp) { v.push(`[ACME→code] port ${c.name}.${p.name} déclaré dans ACME mais absent du code`); continue; }
      if (cp.kind !== p.kind) v.push(`[ACME≠code] ${c.name}.${p.name}: type ${p.kind} (ACME) vs ${cp.kind} (code)`);
      if (p.kind === 'ProvidedPort') {
        const am = csv(p.props.methods).sort().join(','), cm = [...cp.methods].sort().join(',');
        if (am !== cm) v.push(`[ACME≠code] ${c.name}.${p.name}: méthodes ACME [${am}] vs code [${cm}]`);
        for (const m of cp.methods) if (typeof Cls.prototype[m] !== 'function') v.push(`[code] ${c.name}.${m}() déclarée mais non implémentée`);
      }
      if (p.kind === 'PublishPort' || p.kind === 'SubscribePort') {
        const at = csv(p.props.topics).sort().join(','), ct = [...cp.topics].sort().join(',');
        if (at !== ct) v.push(`[ACME≠code] ${c.name}.${p.name}: topics ACME [${at}] vs code [${ct}]`);
      }
    }
    for (const cp of code) if (!c.ports.find((p) => p.name === cp.name)) v.push(`[code→ACME] port ${c.name}.${cp.name} présent dans le code mais non spécifié dans ACME`);
  }
  for (const name of Object.keys(registry)) if (!compByName[name]) v.push(`[code→ACME] composant '${name}' implémenté mais absent de l'architecture ACME`);
  const connByName = Object.fromEntries(model.connectors.map((k) => [k.name, k]));
  const seen = {};
  for (const a of model.attachments) {
    const c = compByName[a.component], k = connByName[a.connector];
    if (!c) { v.push(`[ACME] attachement vers composant inconnu '${a.component}'`); continue; }
    if (!k) { v.push(`[ACME] attachement vers connecteur inconnu '${a.connector}'`); continue; }
    const p = c.ports.find((x) => x.name === a.port);
    if (!p) { v.push(`[ACME] port inconnu ${a.component}.${a.port}`); continue; }
    if (!k.roles.includes(a.role)) v.push(`[ACME] rôle '${a.role}' inexistant sur ${k.type} (${k.name})`);
    if (ROLE_FOR_KIND[p.kind] !== a.role) v.push(`[ACME] incompatibilité ${a.component}.${p.name} (${p.kind}) ↔ ${k.name}.${a.role}`);
    (seen[a.connector] = seen[a.connector] || []).push(a);
  }
  for (const c of model.components) for (const p of c.ports) {
    if (!model.attachments.some((a) => a.component === c.name && a.port === p.name)) v.push(`[ACME] port ${c.name}.${p.name} non attaché à un connecteur`);
  }
  for (const k of model.connectors) {
    const atts = seen[k.name] || [];
    for (const r of k.roles) if (!atts.some((a) => a.role === r)) v.push(`[ACME] connecteur ${k.name}: rôle '${r}' non satisfait`);
    if (k.type === 'ProcedureCall') {
      if (atts.filter((a) => a.role === 'callee').length !== 1) v.push(`[ACME] ${k.name}: un seul callee autorisé`);
    }
  }
  return v;
}

/** Règle d'isolation : un composant ne doit importer aucun autre composant (seul le noyau et les libs sont permis). */
function checkIsolation(componentsDir, names) {
  const v = [];
  for (const f of fs.readdirSync(componentsDir).filter((x) => x.endsWith('.js') && x !== 'index.js')) {
    const src = fs.readFileSync(path.join(componentsDir, f), 'utf8');
    for (const m of src.matchAll(/require\((['"])(\.[^'"]+)\1\)/g)) {
      const target = path.basename(m[2]).replace(/\.js$/, '');
      if (names.includes(target)) v.push(`[isolation] ${f} importe directement le composant ${target} (utiliser un port + connecteur)`);
    }
  }
  return v;
}
module.exports = { checkModel, checkIsolation };
