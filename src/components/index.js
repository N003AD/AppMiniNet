'use strict';
/** Registre : nom de composant ACME → classe d'implémentation. */
const names = ['WebClient', 'ApiGateway', 'RealtimeGateway', 'UserManager', 'PostManager', 'FriendshipManager', 'FeedService', 'MessageService',
  'NotificationService', 'RecommendationService', 'ContentModerator', 'AuthService', 'MediaStore', 'AuditLogger', 'Storage'];
module.exports = Object.fromEntries(names.map((n) => [n, require('./' + n)[n]]));
