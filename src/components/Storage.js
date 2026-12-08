'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite'); // SQLite intégré à Node ≥ 22.5 : aucune compilation native
const { Component } = require('../kernel/Component');

const METHODS = ['createUser', 'getUserById', 'getUserByLogin', 'getUsersByIds', 'searchUsers', 'listNewestUsers', 'updateUser', 'getUserStats',
  'createPost', 'getPost', 'deletePost', 'listPostsByUser', 'listPostsByUsers', 'listTrending',
  'addLike', 'removeLike', 'addComment', 'listComments',
  'getFriendship', 'createFriendRequest', 'acceptFriendship', 'deleteFriendship', 'listFriends', 'listFriendIds', 'listIncomingRequests', 'listOutgoingRequests',
  'createMessage', 'listConversation', 'listConversations', 'markMessagesRead', 'countUnreadMessages',
  'createNotification', 'listNotifications', 'markNotificationsRead', 'countUnreadNotifications'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL COLLATE NOCASE, email TEXT UNIQUE NOT NULL COLLATE NOCASE,
  display_name TEXT NOT NULL, password_hash TEXT NOT NULL, bio TEXT DEFAULT '', avatar_color TEXT DEFAULT '#7c5cff', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('text','image','link')), content TEXT DEFAULT '', media_url TEXT, link_url TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id, id DESC);
CREATE TABLE IF NOT EXISTS likes(post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, PRIMARY KEY(post_id,user_id));
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, content TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS friendships(requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('pending','accepted')), created_at INTEGER NOT NULL, PRIMARY KEY(requester_id,addressee_id));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL, created_at INTEGER NOT NULL, read_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_msg_pair ON messages(sender_id, recipient_id, id);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL, data TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, id DESC);`;

const pubUser = (r) => r && ({ id: r.id, username: r.username, displayName: r.display_name, bio: r.bio, avatarColor: r.avatar_color, createdAt: r.created_at });
const postDto = (r) => ({ id: r.id, kind: r.kind, content: r.content, mediaUrl: r.media_url, linkUrl: r.link_url, createdAt: r.created_at, likes: r.likes, comments: r.comments, likedByMe: !!r.liked,
  author: { id: r.user_id, username: r.username, displayName: r.display_name, avatarColor: r.avatar_color } });
const POST_SELECT = `SELECT p.*, u.username, u.display_name, u.avatar_color,
  (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id) likes, (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id) comments,
  EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=?) liked FROM posts p JOIN users u ON u.id=p.user_id`;

/** Composant d'accès aux données (couche persistance) : SQLite. Seul composant qui connaît le SQL. */
class Storage extends Component {
  static descriptor = {
    description: 'Persistance SQLite : seul composant à connaître le schéma et le SQL.',
    ports: [{ name: 'data', kind: 'ProvidedPort', interface: 'IStorage', methods: METHODS }],
  };
  async onStart() {
    fs.mkdirSync(path.dirname(this.ctx.config.dbFile), { recursive: true });
    this.db = new DatabaseSync(this.ctx.config.dbFile);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;'); this.db.exec(SCHEMA);
  }
  async onStop() { if (this.db) this.db.close(); }

  // ---- Utilisateurs
  createUser({ username, email, displayName, passwordHash, avatarColor }) {
    const r = this.db.prepare('INSERT INTO users(username,email,display_name,password_hash,avatar_color,created_at) VALUES(?,?,?,?,?,?)').run(username, email, displayName, passwordHash, avatarColor, Date.now());
    return this.getUserById(r.lastInsertRowid);
  }
  getUserById(id) { return pubUser(this.db.prepare('SELECT * FROM users WHERE id=?').get(id)); }
  getUserByLogin(login) {
    const r = this.db.prepare('SELECT * FROM users WHERE username=? OR email=?').get(login, login);
    return r && { ...pubUser(r), email: r.email, passwordHash: r.password_hash };
  }
  getUsersByIds(ids) { return ids.length ? this.db.prepare(`SELECT * FROM users WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids).map(pubUser) : []; }
  searchUsers(q, limit = 20) { const like = `%${q.replace(/[%_]/g, '')}%`; return this.db.prepare('SELECT * FROM users WHERE username LIKE ? OR display_name LIKE ? ORDER BY display_name LIMIT ?').all(like, like, limit).map(pubUser); }
  listNewestUsers(limit = 20) { return this.db.prepare('SELECT * FROM users ORDER BY id DESC LIMIT ?').all(limit).map(pubUser); }
  updateUser(id, { displayName, bio, avatarColor }) {
    this.db.prepare('UPDATE users SET display_name=COALESCE(?,display_name), bio=COALESCE(?,bio), avatar_color=COALESCE(?,avatar_color) WHERE id=?').run(displayName ?? null, bio ?? null, avatarColor ?? null, id);
    return this.getUserById(id);
  }
  getUserStats(id) {
    return {
      posts: this.db.prepare('SELECT COUNT(*) n FROM posts WHERE user_id=?').get(id).n,
      friends: this.db.prepare("SELECT COUNT(*) n FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)").get(id, id).n,
    };
  }
  // ---- Publications
  createPost({ userId, kind, content, mediaUrl, linkUrl }) {
    const r = this.db.prepare('INSERT INTO posts(user_id,kind,content,media_url,link_url,created_at) VALUES(?,?,?,?,?,?)').run(userId, kind, content || '', mediaUrl || null, linkUrl || null, Date.now());
    return this.getPost(r.lastInsertRowid, userId);
  }
  getPost(id, viewerId) { const r = this.db.prepare(`${POST_SELECT} WHERE p.id=?`).get(viewerId || 0, id); return r && postDto(r); }
  deletePost(id) { return this.db.prepare('DELETE FROM posts WHERE id=?').run(id).changes > 0; }
  listPostsByUser(userId, viewerId, before, limit = 20) { return this.listPostsByUsers([userId], viewerId, before, limit); }
  listPostsByUsers(userIds, viewerId, before, limit = 20) {
    if (!userIds.length) return [];
    return this.db.prepare(`${POST_SELECT} WHERE p.user_id IN (${userIds.map(() => '?').join(',')}) AND (? IS NULL OR p.id < ?) ORDER BY p.id DESC LIMIT ?`)
      .all(viewerId || 0, ...userIds, before ?? null, before ?? null, limit).map(postDto);
  }
  listTrending(viewerId, limit = 10) {
    return this.db.prepare(`${POST_SELECT} ORDER BY (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id)*3 + (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id)*2 + (p.created_at/86400000.0) DESC LIMIT ?`).all(viewerId || 0, limit).map(postDto);
  }
  addLike(postId, userId) { return this.db.prepare('INSERT OR IGNORE INTO likes(post_id,user_id,created_at) VALUES(?,?,?)').run(postId, userId, Date.now()).changes > 0; }
  removeLike(postId, userId) { return this.db.prepare('DELETE FROM likes WHERE post_id=? AND user_id=?').run(postId, userId).changes > 0; }
  addComment({ postId, userId, content }) {
    const r = this.db.prepare('INSERT INTO comments(post_id,user_id,content,created_at) VALUES(?,?,?,?)').run(postId, userId, content, Date.now());
    return this.listComments(postId).find((c) => c.id === Number(r.lastInsertRowid));
  }
  listComments(postId) {
    return this.db.prepare('SELECT c.*, u.username, u.display_name, u.avatar_color FROM comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=? ORDER BY c.id').all(postId)
      .map((r) => ({ id: r.id, postId: r.post_id, content: r.content, createdAt: r.created_at, author: { id: r.user_id, username: r.username, displayName: r.display_name, avatarColor: r.avatar_color } }));
  }
  // ---- Amitiés
  getFriendship(a, b) {
    const r = this.db.prepare('SELECT * FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)').get(a, b, b, a);
    return r && { requesterId: r.requester_id, addresseeId: r.addressee_id, status: r.status, createdAt: r.created_at };
  }
  createFriendRequest(from, to) { this.db.prepare("INSERT INTO friendships(requester_id,addressee_id,status,created_at) VALUES(?,?, 'pending', ?)").run(from, to, Date.now()); }
  acceptFriendship(requesterId, addresseeId) { return this.db.prepare("UPDATE friendships SET status='accepted' WHERE requester_id=? AND addressee_id=? AND status='pending'").run(requesterId, addresseeId).changes > 0; }
  deleteFriendship(a, b) { return this.db.prepare('DELETE FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)').run(a, b, b, a).changes > 0; }
  listFriendIds(userId) {
    return this.db.prepare("SELECT CASE WHEN requester_id=? THEN addressee_id ELSE requester_id END id FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)").all(userId, userId, userId).map((r) => r.id);
  }
  listFriends(userId) { return this.getUsersByIds(this.listFriendIds(userId)).sort((a, b) => a.displayName.localeCompare(b.displayName)); }
  listIncomingRequests(userId) { return this.db.prepare("SELECT u.* FROM friendships f JOIN users u ON u.id=f.requester_id WHERE f.addressee_id=? AND f.status='pending' ORDER BY f.created_at DESC").all(userId).map(pubUser); }
  listOutgoingRequests(userId) { return this.db.prepare("SELECT u.* FROM friendships f JOIN users u ON u.id=f.addressee_id WHERE f.requester_id=? AND f.status='pending' ORDER BY f.created_at DESC").all(userId).map(pubUser); }
  // ---- Messages privés
  createMessage({ senderId, recipientId, content }) {
    const r = this.db.prepare('INSERT INTO messages(sender_id,recipient_id,content,created_at) VALUES(?,?,?,?)').run(senderId, recipientId, content, Date.now());
    return this.msg(this.db.prepare('SELECT * FROM messages WHERE id=?').get(r.lastInsertRowid));
  }
  msg(r) { return { id: r.id, senderId: r.sender_id, recipientId: r.recipient_id, content: r.content, createdAt: r.created_at, readAt: r.read_at }; }
  listConversation(a, b, limit = 100) {
    return this.db.prepare('SELECT * FROM (SELECT * FROM messages WHERE (sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?) ORDER BY id DESC LIMIT ?) ORDER BY id').all(a, b, b, a, limit).map((r) => this.msg(r));
  }
  listConversations(userId) {
    return this.db.prepare(`SELECT peer.*, m.content last_content, m.created_at last_at, m.sender_id last_sender,
        (SELECT COUNT(*) FROM messages x WHERE x.sender_id=peer.id AND x.recipient_id=? AND x.read_at IS NULL) unread
      FROM messages m JOIN users peer ON peer.id = CASE WHEN m.sender_id=? THEN m.recipient_id ELSE m.sender_id END
      WHERE m.id IN (SELECT MAX(id) FROM messages WHERE sender_id=? OR recipient_id=? GROUP BY CASE WHEN sender_id=? THEN recipient_id ELSE sender_id END)
      ORDER BY m.id DESC`).all(userId, userId, userId, userId, userId)
      .map((r) => ({ peer: pubUser(r), lastMessage: { content: r.last_content, createdAt: r.last_at, fromMe: r.last_sender === userId }, unread: r.unread }));
  }
  markMessagesRead(userId, peerId) { return this.db.prepare('UPDATE messages SET read_at=? WHERE recipient_id=? AND sender_id=? AND read_at IS NULL').run(Date.now(), userId, peerId).changes; }
  countUnreadMessages(userId) { return this.db.prepare('SELECT COUNT(*) n FROM messages WHERE recipient_id=? AND read_at IS NULL').get(userId).n; }
  // ---- Notifications
  createNotification({ userId, type, data }) {
    const r = this.db.prepare('INSERT INTO notifications(user_id,type,data,created_at) VALUES(?,?,?,?)').run(userId, type, JSON.stringify(data), Date.now());
    return this.notif(this.db.prepare('SELECT * FROM notifications WHERE id=?').get(r.lastInsertRowid));
  }
  notif(r) { return { id: r.id, type: r.type, data: JSON.parse(r.data), read: !!r.read, createdAt: r.created_at }; }
  listNotifications(userId, limit = 50) { return this.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT ?').all(userId, limit).map((r) => this.notif(r)); }
  markNotificationsRead(userId) { return this.db.prepare('UPDATE notifications SET read=1 WHERE user_id=? AND read=0').run(userId).changes; }
  countUnreadNotifications(userId) { return this.db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0').get(userId).n; }
}
module.exports = { Storage };
