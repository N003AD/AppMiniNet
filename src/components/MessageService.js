'use strict';
const { Component } = require('../kernel/Component');
const { E } = require('../kernel/errors');

/** Messagerie privée entre amis. */
class MessageService extends Component {
  static descriptor = {
    description: 'Messages privés (réservés aux amis) : envoi, historique, conversations, lecture.',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'IMessageService', methods: ['send', 'history', 'conversations', 'markRead', 'unreadCount'] },
      { name: 'storage', kind: 'RequiredPort', interface: 'IStorage' },
      { name: 'friends', kind: 'RequiredPort', interface: 'IFriendship' },
      { name: 'moderation', kind: 'RequiredPort', interface: 'IModeration' },
      { name: 'publish', kind: 'PublishPort', topics: ['message.sent'] },
    ],
  };
  async send(senderId, recipientId, content) {
    if (senderId === recipientId) throw E.badRequest('Impossible de s\'écrire à soi-même');
    if (await this.use('friends').relation(senderId, recipientId) !== 'friends') throw E.forbidden('Les messages privés sont réservés aux amis');
    const text = await this.use('moderation').checkText(content, { max: 1000 });
    const message = await this.use('storage').createMessage({ senderId, recipientId, content: text });
    this.publish('message.sent', { message });
    return message;
  }
  async history(userId, peerId) {
    if (!(await this.use('storage').getUserById(peerId))) throw E.notFound('Utilisateur introuvable');
    return this.use('storage').listConversation(userId, peerId);
  }
  async conversations(userId) { return this.use('storage').listConversations(userId); }
  async markRead(userId, peerId) { return { updated: await this.use('storage').markMessagesRead(userId, peerId) }; }
  async unreadCount(userId) { return { count: await this.use('storage').countUnreadMessages(userId) }; }
}
module.exports = { MessageService };
