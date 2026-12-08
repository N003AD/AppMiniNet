'use strict';
const { Component } = require('../kernel/Component');

/** Composant bonus : recommandations d'amis (amis d'amis) et contenus tendance. */
class RecommendationService extends Component {
  static descriptor = {
    description: 'Suggestions d\'amis (amis en commun) et publications tendance ; cache invalidé par les événements d\'amitié.',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'IRecommendation', methods: ['suggestFriends', 'trending'] },
      { name: 'storage', kind: 'RequiredPort', interface: 'IStorage' },
      { name: 'friends', kind: 'RequiredPort', interface: 'IFriendship' },
      { name: 'subscribe', kind: 'SubscribePort', topics: ['friend.accepted', 'friend.removed'] },
    ],
  };
  cache = new Map();
  async onEvent() { this.cache.clear(); }
  async trending(viewerId) { return this.use('storage').listTrending(viewerId, 8); }
  async suggestFriends(userId, limit = 6) {
    const hit = this.cache.get(userId);
    if (hit && Date.now() - hit.at < 30000) return hit.data;
    const friends = this.use('friends'), storage = this.use('storage');
    const mine = new Set(await friends.listFriendIds(userId));
    const exclude = new Set([userId, ...mine, ...(await friends.incoming(userId)).map((u) => u.id), ...(await friends.outgoing(userId)).map((u) => u.id)]);
    const score = new Map();
    for (const f of mine) for (const ff of await friends.listFriendIds(f)) if (!exclude.has(ff)) score.set(ff, (score.get(ff) || 0) + 1);
    const ranked = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
    const users = await storage.getUsersByIds(ranked.map(([id]) => id));
    let data = ranked.map(([id, n]) => ({ ...users.find((u) => u.id === id), mutualFriends: n, reason: `${n} ami${n > 1 ? 's' : ''} en commun` }));
    if (data.length < limit) {
      const taken = new Set([...exclude, ...data.map((u) => u.id)]);
      const fill = (await storage.listNewestUsers(30)).filter((u) => !taken.has(u.id)).slice(0, limit - data.length);
      data = data.concat(fill.map((u) => ({ ...u, mutualFriends: 0, reason: 'Nouveau sur MiniNet' })));
    }
    this.cache.set(userId, { at: Date.now(), data });
    return data;
  }
}
module.exports = { RecommendationService };
