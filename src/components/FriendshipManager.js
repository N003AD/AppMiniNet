'use strict';
const { Component } = require('../kernel/Component');
const { E } = require('../kernel/errors');

/** Graphe social : demandes d'amis, acceptation, suppression. */
class FriendshipManager extends Component {
  static descriptor = {
    description: 'Gestion du graphe d\'amitié (demandes, acceptation, suppression, relation entre deux membres).',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'IFriendship', methods: ['sendRequest', 'accept', 'decline', 'remove', 'listFriends', 'listFriendIds', 'incoming', 'outgoing', 'relation'] },
      { name: 'storage', kind: 'RequiredPort', interface: 'IStorage' },
      { name: 'publish', kind: 'PublishPort', topics: ['friend.requested', 'friend.accepted', 'friend.removed'] },
    ],
  };
  async relation(me, other) {
    if (me === other) return 'self';
    const f = await this.use('storage').getFriendship(me, other);
    if (!f) return 'none';
    if (f.status === 'accepted') return 'friends';
    return f.requesterId === me ? 'pending_out' : 'pending_in';
  }
  async sendRequest(me, other) {
    const storage = this.use('storage');
    if (me === other) throw E.badRequest('Vous ne pouvez pas vous ajouter vous-même');
    if (!(await storage.getUserById(other))) throw E.notFound('Utilisateur introuvable');
    const rel = await this.relation(me, other);
    if (rel === 'friends') throw E.conflict('Vous êtes déjà amis');
    if (rel === 'pending_out') throw E.conflict('Demande déjà envoyée');
    if (rel === 'pending_in') return this.accept(me, other); // demande croisée → acceptation automatique
    await storage.createFriendRequest(me, other);
    this.publish('friend.requested', { requesterId: me, addresseeId: other });
    return { relation: 'pending_out' };
  }
  async accept(me, requesterId) {
    if (!(await this.use('storage').acceptFriendship(requesterId, me))) throw E.notFound('Aucune demande en attente de cet utilisateur');
    this.publish('friend.accepted', { requesterId, addresseeId: me });
    return { relation: 'friends' };
  }
  async decline(me, requesterId) {
    if (!(await this.use('storage').deleteFriendship(requesterId, me))) throw E.notFound('Aucune demande à refuser');
    return { relation: 'none' };
  }
  async remove(me, friendId) {
    if (!(await this.use('storage').deleteFriendship(me, friendId))) throw E.notFound('Relation introuvable');
    this.publish('friend.removed', { userId: me, friendId });
    return { relation: 'none' };
  }
  async listFriends(userId) { return this.use('storage').listFriends(userId); }
  async listFriendIds(userId) { return this.use('storage').listFriendIds(userId); }
  async incoming(userId) { return this.use('storage').listIncomingRequests(userId); }
  async outgoing(userId) { return this.use('storage').listOutgoingRequests(userId); }
}
module.exports = { FriendshipManager };
