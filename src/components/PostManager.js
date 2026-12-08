'use strict';
const { Component } = require('../kernel/Component');
const { E } = require('../kernel/errors');

/** Publications courtes (texte, image ou lien), likes et commentaires. */
class PostManager extends Component {
  static descriptor = {
    description: 'Création/suppression de publications (texte, image, lien), likes et commentaires.',
    ports: [
      { name: 'api', kind: 'ProvidedPort', interface: 'IPostManager', methods: ['createPost', 'getPost', 'deletePost', 'listUserPosts', 'like', 'unlike', 'addComment', 'listComments'] },
      { name: 'storage', kind: 'RequiredPort', interface: 'IStorage' },
      { name: 'moderation', kind: 'RequiredPort', interface: 'IModeration' },
      { name: 'publish', kind: 'PublishPort', topics: ['post.created', 'post.deleted', 'post.liked', 'post.commented'] },
    ],
  };
  async createPost(userId, { kind = 'text', content, mediaUrl, linkUrl } = {}) {
    if (!['text', 'image', 'link'].includes(kind)) throw E.invalid('Type de publication invalide');
    const mod = this.use('moderation');
    const text = await mod.checkText(content, { required: kind === 'text' });
    const post = { userId, kind, content: text };
    if (kind === 'image') post.mediaUrl = await mod.checkUrl(mediaUrl, { allowLocal: true });
    if (kind === 'link') post.linkUrl = await mod.checkUrl(linkUrl);
    const created = await this.use('storage').createPost(post);
    this.publish('post.created', { postId: created.id, authorId: userId });
    return created;
  }
  async getPost(id, viewerId) {
    const p = await this.use('storage').getPost(id, viewerId);
    if (!p) throw E.notFound('Publication introuvable'); return p;
  }
  async deletePost(userId, id) {
    const p = await this.getPost(id, userId);
    if (p.author.id !== userId) throw E.forbidden('Vous ne pouvez supprimer que vos publications');
    await this.use('storage').deletePost(id);
    this.publish('post.deleted', { postId: id, authorId: userId });
  }
  async listUserPosts(userId, viewerId, before) { return this.use('storage').listPostsByUser(userId, viewerId, before); }
  async like(userId, postId) {
    const p = await this.getPost(postId, userId);
    if (await this.use('storage').addLike(postId, userId) && p.author.id !== userId) this.publish('post.liked', { postId, authorId: p.author.id, actorId: userId });
    return this.getPost(postId, userId);
  }
  async unlike(userId, postId) { await this.getPost(postId, userId); await this.use('storage').removeLike(postId, userId); return this.getPost(postId, userId); }
  async addComment(userId, postId, content) {
    const p = await this.getPost(postId, userId);
    const text = await this.use('moderation').checkText(content, { max: 200 });
    const c = await this.use('storage').addComment({ postId, userId, content: text });
    if (p.author.id !== userId) this.publish('post.commented', { postId, authorId: p.author.id, actorId: userId, commentId: c.id });
    return c;
  }
  async listComments(postId) { await this.getPost(postId, 0); return this.use('storage').listComments(postId); }
}
module.exports = { PostManager };
