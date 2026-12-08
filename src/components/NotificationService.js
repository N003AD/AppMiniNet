'use strict';
const { Component } = require('../kernel/Component');

/** Abonné du bus : transforme les événements métier en notifications persistantes + poussées temps réel. */
class NotificationService extends Component {
  static descriptor = {
    description: 'Écoute le bus d\'événements, persiste les notifications et alimente la file de push temps réel.',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'INotifications', methods: ['list', 'markAllRead', 'unreadCount'] },
      { name: 'storage', kind: 'RequiredPort', interface: 'IStorage' },
      { name: 'subscribe', kind: 'SubscribePort', topics: ['post.liked', 'post.commented', 'friend.requested', 'friend.accepted', 'message.sent'] },
      { name: 'pushOut', kind: 'ProducerPort', queue: 'push' },
    ],
  };
  async list(userId) { return this.use('storage').listNotifications(userId); }
  async markAllRead(userId) { return { updated: await this.use('storage').markNotificationsRead(userId) }; }
  async unreadCount(userId) { return { count: await this.use('storage').countUnreadNotifications(userId) }; }

  async onEvent(topic, p) {
    const storage = this.use('storage');
    if (topic === 'message.sent') {
      const from = await storage.getUserById(p.message.senderId);
      return this.enqueue('pushOut', { userId: p.message.recipientId, event: 'message', data: { message: p.message, from } });
    }
    const map = {
      'post.liked': ['like', p.authorId, p.actorId], 'post.commented': ['comment', p.authorId, p.actorId],
      'friend.requested': ['friend_request', p.addresseeId, p.requesterId], 'friend.accepted': ['friend_accept', p.requesterId, p.addresseeId],
    };
    const [type, userId, actorId] = map[topic];
    const actor = await storage.getUserById(actorId);
    const notif = await storage.createNotification({ userId, type, data: { actor, postId: p.postId } });
    this.enqueue('pushOut', { userId, event: 'notification', data: notif });
  }
}
module.exports = { NotificationService };
