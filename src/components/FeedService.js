'use strict';
const { Component } = require('../kernel/Component');

/** Fil d'actualité : agrège les publications de l'utilisateur et de ses contacts. */
class FeedService extends Component {
  static descriptor = {
    description: 'Construit la timeline (publications de soi + amis, plus récentes d\'abord, pagination par curseur).',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'IFeed', methods: ['getFeed'] },
      { name: 'storage', kind: 'RequiredPort', interface: 'IStorage' },
      { name: 'friends', kind: 'RequiredPort', interface: 'IFriendship' },
    ],
  };
  async getFeed(userId, before) {
    const ids = [userId, ...(await this.use('friends').listFriendIds(userId))];
    const items = await this.use('storage').listPostsByUsers(ids, userId, before, 20);
    return { items, nextBefore: items.length === 20 ? items[items.length - 1].id : null };
  }
}
module.exports = { FeedService };
