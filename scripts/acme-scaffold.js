'use strict';
/**
 * Outil de rédaction : produit un SQUELETTE ACME à partir des descripteurs du code et d'une table de câblage.
 * Usage : node scripts/acme-scaffold.js > architecture/mininet.acme   (puis on enrichit à la main)
 * Le fichier ACME est ensuite la source de vérité ; `npm run check:arch` vérifie sa conformité avec le code.
 */
const R = require('../src/components');
const LAYER = { WebClient: 'presentation', ApiGateway: 'api', RealtimeGateway: 'api', Storage: 'data', MediaStore: 'data', AuthService: 'infrastructure', ContentModerator: 'infrastructure', AuditLogger: 'infrastructure' };
const CTYPE = { WebClient: 'ClientT', ApiGateway: 'GatewayT', RealtimeGateway: 'GatewayT', Storage: 'DataT', MediaStore: 'DataT', AuthService: 'InfraT', ContentModerator: 'InfraT', AuditLogger: 'InfraT' };
const PC = `ApiGateway.users>UserManager.api ApiGateway.auth>AuthService.api ApiGateway.posts>PostManager.api ApiGateway.friends>FriendshipManager.api ApiGateway.feed>FeedService.api
ApiGateway.messages>MessageService.api ApiGateway.notifications>NotificationService.api ApiGateway.recommendations>RecommendationService.api ApiGateway.media>MediaStore.api
ApiGateway.realtime>RealtimeGateway.api ApiGateway.audit>AuditLogger.api UserManager.storage>Storage.data UserManager.auth>AuthService.api PostManager.storage>Storage.data
PostManager.moderation>ContentModerator.api FriendshipManager.storage>Storage.data FeedService.storage>Storage.data FeedService.friends>FriendshipManager.api
MessageService.storage>Storage.data MessageService.friends>FriendshipManager.api MessageService.moderation>ContentModerator.api NotificationService.storage>Storage.data
RecommendationService.storage>Storage.data RecommendationService.friends>FriendshipManager.api RealtimeGateway.friends>FriendshipManager.api`.split(/\s+/);
const out = [];
out.push(`Family MiniNetFam = {
  Port Type ProvidedPort; Port Type RequiredPort; Port Type PublishPort; Port Type SubscribePort; Port Type ProducerPort; Port Type ConsumerPort;
  Port Type HttpClientPort; Port Type HttpServerPort; Port Type StreamClientPort; Port Type StreamServerPort;
  Component Type ClientT; Component Type GatewayT; Component Type BusinessT; Component Type InfraT; Component Type DataT;
  Connector Type ProcedureCall = { Role caller; Role callee; };
  Connector Type EventBus = { Role publisher; Role subscriber; };
  Connector Type MessageQueue = { Role producer; Role consumer; };
  Connector Type RestConnector = { Role client; Role server; };
  Connector Type StreamConnector = { Role consumer; Role producer; };
}

System MiniNet : MiniNetFam = {`);
for (const [n, C] of Object.entries(R)) {
  out.push(`  Component ${n} : ${CTYPE[n] || 'BusinessT'} = {`);
  for (const p of C.descriptor.ports) {
    const props = [];
    if (p.interface) props.push(`Property interface = "${p.interface}";`);
    if (p.methods) props.push(`Property methods = "${p.methods.join(',')}";`);
    if (p.topics) props.push(`Property topics = "${p.topics.join(',')}";`);
    if (p.protocol) props.push(`Property protocol = "${p.protocol}";`);
    if (p.queue) props.push(`Property queue = "${p.queue}";`);
    out.push(`    Port ${p.name} : ${p.kind}${props.length ? ` = { ${props.join(' ')} }` : ''};`);
  }
  out.push(`    Property layer = "${LAYER[n] || 'business'}";`, `    Property source = "src/components/${n}.js";`, '  };');
}
const att = [];
const pcNames = PC.map((x) => { const [a, b] = x.split('>'); const name = `${a.split('.')[0]}_${a.split('.')[1]}__${b.split('.')[0]}`; out.push(`  Connector ${name} : ProcedureCall = new ProcedureCall;`); att.push(`${a} to ${name}.caller;`, `${b} to ${name}.callee;`); return name; });
out.push('  Connector MiniNetBus : EventBus = new EventBus;', '  Connector PushQueue : MessageQueue = new MessageQueue;', '  Connector RestApi : RestConnector = new RestConnector;', '  Connector LiveStream : StreamConnector = new StreamConnector;');
for (const [n, C] of Object.entries(R)) for (const p of C.descriptor.ports) {
  if (p.kind === 'PublishPort') att.push(`${n}.${p.name} to MiniNetBus.publisher;`);
  if (p.kind === 'SubscribePort') att.push(`${n}.${p.name} to MiniNetBus.subscriber;`);
}
att.push('NotificationService.pushOut to PushQueue.producer;', 'RealtimeGateway.pushIn to PushQueue.consumer;', 'WebClient.http to RestApi.client;', 'ApiGateway.http to RestApi.server;', 'WebClient.stream to LiveStream.consumer;', 'RealtimeGateway.stream to LiveStream.producer;');
out.push('', '  Attachments {', ...att.map((a) => '    ' + a), '  };', '}');
console.log(out.join('\n'));
