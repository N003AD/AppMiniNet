'use strict';
/**
 * Mini-parseur ACME (sous-ensemble : Family, System, Component, Connector, Port, Role,
 * Property, Attachments). Le fichier .acme est la SOURCE DE VÉRITÉ de l'architecture :
 * c'est lui qui pilote l'assemblage du système (voir Host.assemble()).
 */
function tokenize(src) {
  const re = /(\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)|"((?:[^"\\]|\\.)*)"|([A-Za-z_][\w.]*)|(-?\d+(?:\.\d+)?)|([{};:=,])/g;
  const toks = []; let m, last = 0;
  while ((m = re.exec(src))) {
    if (m.index !== last) throw new Error(`ACME: caractère inattendu à la position ${last}`);
    last = re.lastIndex;
    if (m[1] !== undefined) continue;
    if (m[2] !== undefined) toks.push({ t: 'str', v: m[2] });
    else if (m[3] !== undefined) toks.push({ t: 'id', v: m[3] });
    else if (m[4] !== undefined) toks.push({ t: 'num', v: Number(m[4]) });
    else toks.push({ t: 'sym', v: m[5] });
  }
  if (last !== src.length) throw new Error(`ACME: caractère inattendu à la position ${last}`);
  return toks;
}

function parse(src) {
  const toks = tokenize(src); let i = 0;
  const isSym = (t, s) => t && t.t === 'sym' && t.v === s;
  const expect = (s) => { const t = toks[i++]; if (!isSym(t, s)) throw new Error(`ACME: '${s}' attendu, trouvé '${t && t.v}'`); };
  function block() { const items = []; while (toks[i] && !isSym(toks[i], '}')) items.push(item()); expect('}'); return items; }
  function item() {
    const kw = toks[i++];
    if (!kw || kw.t !== 'id') throw new Error(`ACME: mot-clé attendu, trouvé '${kw && kw.v}'`);
    if (kw.v === 'Attachments') {
      expect('{'); const atts = [];
      while (!isSym(toks[i], '}')) {
        const from = toks[i++].v; const to = toks[i++];
        if (!to || to.v !== 'to') throw new Error("ACME: 'to' attendu dans Attachments");
        atts.push({ from, to: toks[i++].v }); expect(';');
      }
      expect('}'); if (isSym(toks[i], ';')) i++;
      return { kw: 'Attachments', atts };
    }
    let isType = false;
    if (toks[i] && toks[i].t === 'id' && toks[i].v === 'Type') { i++; isType = true; }
    const name = toks[i++].v; const types = []; let value = null, children = null;
    if (isSym(toks[i], ':')) { i++; types.push(toks[i++].v); while (isSym(toks[i], ',')) { i++; types.push(toks[i++].v); } }
    if (isSym(toks[i], '=')) {
      i++;
      if (isSym(toks[i], '{')) { i++; children = block(); }
      else if (toks[i].t === 'id' && toks[i].v === 'new') { i += 2; }
      else value = toks[i++].v;
    }
    if (isSym(toks[i], ';')) i++;
    return { kw: kw.v, isType, name, types, value, children };
  }
  const items = []; while (i < toks.length) items.push(item());
  return items;
}

const props = (children) => Object.fromEntries((children || []).filter((c) => c.kw === 'Property').map((c) => [c.name, c.value]));
const csv = (s) => (s ? String(s).split(',').map((x) => x.trim()).filter(Boolean) : []);

/** Transforme l'arbre syntaxique en modèle d'architecture exploitable. */
function buildModel(src) {
  const items = parse(src);
  const fam = items.find((x) => x.kw === 'Family');
  const sys = items.find((x) => x.kw === 'System');
  if (!fam || !sys) throw new Error('ACME: Family et System requis');
  const connectorTypes = {};
  for (const c of fam.children) {
    if (c.kw === 'Connector' && c.isType) connectorTypes[c.name] = (c.children || []).filter((r) => r.kw === 'Role').map((r) => r.name);
  }
  const components = [], connectors = [], attachments = [];
  for (const c of sys.children) {
    if (c.kw === 'Component') {
      components.push({
        name: c.name, type: c.types[0], props: props(c.children),
        ports: (c.children || []).filter((p) => p.kw === 'Port').map((p) => ({ name: p.name, kind: p.types[0], props: props(p.children) })),
      });
    } else if (c.kw === 'Connector') {
      connectors.push({ name: c.name, type: c.types[0], roles: connectorTypes[c.types[0]] || [], props: props(c.children) });
    } else if (c.kw === 'Attachments') {
      for (const a of c.atts) {
        const [component, port] = a.from.split('.'); const [connector, role] = a.to.split('.');
        attachments.push({ component, port, connector, role });
      }
    }
  }
  return { family: fam.name, name: sys.name, connectorTypes, components, connectors, attachments };
}

module.exports = { parse, buildModel, csv };
