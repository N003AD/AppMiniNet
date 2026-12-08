'use strict';
/* MiniNet — composant WebClient (couche présentation). Parle à l'ApiGateway via le connecteur REST (RestApi)
   et reçoit les événements poussés par le RealtimeGateway via le connecteur SSE (LiveStream). */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IC = {
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>', search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  mail: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>', bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>', comment: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>', image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>', send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>', out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  plus: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>', x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  back: '<polyline points="15 18 9 12 15 6"/>', check: '<polyline points="20 6 9 17 4 12"/>', fire: '<path d="M12 2s5 4 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24">${IC[n]}</svg>`;
const S = { token: localStorage.getItem('mn_token'), me: null, unreadMsg: 0, unreadNotif: 0, es: null, peer: null, archTimer: null, archES: null };

const toast = (msg, err) => { const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.innerHTML = msg; $('#toasts').append(t); setTimeout(() => t.remove(), 4200); };
async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api/v1' + path, { method, headers: { 'Content-Type': 'application/json', ...(S.token && { Authorization: 'Bearer ' + S.token }) }, body: body && JSON.stringify(body) });
  const j = r.status === 204 ? null : await r.json().catch(() => null);
  if (r.status === 401 && S.me) { logout(); throw new Error('Session expirée'); }
  if (!r.ok) { const e = new Error(j?.error?.message || 'Erreur'); e.details = j?.error?.details; throw e; }
  return j;
}
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(esc(e.message), true); } };
const ago = (ms) => { const s = (Date.now() - ms) / 1000; if (s < 60) return 'à l\'instant'; if (s < 3600) return Math.floor(s / 60) + ' min'; if (s < 86400) return Math.floor(s / 3600) + ' h'; if (s < 604800) return Math.floor(s / 86400) + ' j'; return new Date(ms).toLocaleDateString('fr-FR'); };
const hm = (ms) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const initials = (n) => (n || '?').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
const av = (u, cls = '', link = true) => `<${link ? `a href="#/profile/${u.id}"` : 'span'} class="av ${cls}" style="background:${esc(u.avatarColor)}" title="${esc(u.displayName)}">${esc(initials(u.displayName))}</${link ? 'a' : 'span'}>`;
const name = (u) => `<a href="#/profile/${u.id}"><b>${esc(u.displayName)}</b></a> <span class="muted small">@${esc(u.username)}</span>`;

/* ---------- Authentification ---------- */
function logout() { localStorage.removeItem('mn_token'); S.token = null; S.me = null; if (S.es) S.es.close(); S.es = null; location.hash = ''; renderAuth(); }
function renderAuth(mode = 'login') {
  $('#app').innerHTML = `<div class="auth"><section class="hero"><div class="row" style="gap:12px;z-index:1"><div class="logo" style="background:#fff;color:#7c5cff">M</div><b style="font-size:24px">MiniNet</b></div>
    <h1>Restez proche de ceux qui comptent.</h1><p>Un réseau social construit sur une architecture à composants et connecteurs : chaque fonctionnalité est un composant, chaque échange passe par un connecteur.</p>
    <ul><li>${icon('comment')} Publiez textes, images et liens</li><li>${icon('mail')} Messages privés en temps réel</li><li>${icon('users')} Amis, suggestions et notifications</li><li>${icon('cpu')} Tableau de bord d'architecture en direct</li></ul></section>
    <section class="authbox"><div class="card"><div class="tabs"><span class="tab ${mode === 'login' ? 'on' : ''}" data-act="auth-mode" data-m="login">Connexion</span><span class="tab ${mode === 'register' ? 'on' : ''}" data-act="auth-mode" data-m="register">Inscription</span></div>
    <form id="authform" data-mode="${mode}">${mode === 'register' ? `<div class="field"><label>Nom affiché</label><input class="inp" name="displayName" maxlength="40" placeholder="Léa Martin"></div>
      <div class="field"><label>Pseudo</label><input class="inp" name="username" required placeholder="lea_martin"><div class="err" data-e="username"></div></div>
      <div class="field"><label>Email</label><input class="inp" name="email" type="email" required placeholder="lea@exemple.fr"><div class="err" data-e="email"></div></div>`
      : `<div class="field"><label>Pseudo ou email</label><input class="inp" name="login" required autofocus placeholder="cheikh"></div>`}
      <div class="field"><label>Mot de passe</label><input class="inp" name="password" type="password" required placeholder="••••••••"><div class="err" data-e="password"></div></div>
      <button class="btn primary" style="width:100%;justify-content:center">${mode === 'login' ? 'Se connecter' : 'Créer mon compte'}</button></form>
    ${mode === 'login' ? `<p class="muted small" style="margin:16px 0 4px">Comptes de démo (mot de passe : password123)</p><div class="chips">${['cheikh', 'fatou', 'mamadou', 'soda', 'anta', 'talla'].map((u) => `<span class="chip" data-act="demo" data-u="${u}">${u}</span>`).join('')}</div>` : ''}</div></section></div>`;
}
async function doAuth(mode, data) {
  try {
    const r = await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: data });
    S.token = r.token; localStorage.setItem('mn_token', r.token); S.me = r.user; boot();
  } catch (e) { toast(esc(e.message), true); for (const [k, v] of Object.entries(e.details || {})) { const el = $(`[data-e=${k}]`); if (el) el.textContent = v; } }
}

/* ---------- Coque applicative ---------- */
const NAV = [['home', 'Accueil', 'home'], ['explore', 'Explorer', 'search'], ['friends', 'Amis', 'users'], ['messages', 'Messages', 'mail'], ['notifications', 'Notifications', 'bell'], ['architecture', 'Architecture', 'cpu']];
async function boot() {
  if (!S.token) return renderAuth();
  try { S.me = await api('/auth/me'); } catch { return renderAuth(); }
  $('#app').innerHTML = `<div class="shell"><nav class="nav"><div class="brand"><div class="logo">M</div><span>MiniNet</span></div>
    ${NAV.map(([k, l, i]) => `<a href="#/${k}" data-nav="${k}">${icon(i)}<span>${l}</span>${k === 'messages' ? '<em class="badge" id="b-msg" data-n="0"></em>' : ''}${k === 'notifications' ? '<em class="badge" id="b-notif" data-n="0"></em>' : ''}</a>`).join('')}
    <div class="me">${av(S.me, 's')}<div class="grow ellip"><b class="ellip">${esc(S.me.displayName)}</b><small>@${esc(S.me.username)}</small></div>
    <button class="icon-btn" data-act="theme" title="Thème">${icon('moon')}</button><button class="icon-btn" data-act="logout" title="Déconnexion">${icon('out')}</button></div></nav>
    <main id="view"></main><aside id="aside"></aside></div>`;
  const [m, n] = await Promise.all([api('/messages/unread'), api('/notifications')]);
  setBadge('msg', m.count); setBadge('notif', n.count);
  connectStream(); route();
}
function setBadge(k, n) { S[k === 'msg' ? 'unreadMsg' : 'unreadNotif'] = n; const b = $('#b-' + k); if (b) { b.dataset.n = n; b.textContent = n || ''; } }
function connectStream() {
  if (S.es) S.es.close();
  const es = S.es = new EventSource('/api/v1/stream?token=' + encodeURIComponent(S.token));
  es.addEventListener('message', (e) => onLiveMessage(JSON.parse(e.data)));
  es.addEventListener('notification', (e) => { const n = JSON.parse(e.data); setBadge('notif', S.unreadNotif + 1); toast(`${icon('bell')} ${notifText(n)}`); if (curRoute()[0] === 'notifications') views.notifications(); });
  es.addEventListener('feed', () => { const b = $('#newposts'); if (b) b.hidden = false; });
}
function onLiveMessage({ message, from }) {
  if (curRoute()[0] === 'messages' && S.peer === message.senderId) { appendBubble(message); api(`/messages/${message.senderId}/read`, { method: 'POST' }); refreshConvs(); }
  else { setBadge('msg', S.unreadMsg + 1); toast(`${icon('mail')} <b>${esc(from.displayName)}</b> : ${esc(message.content.slice(0, 60))}`); if (curRoute()[0] === 'messages') refreshConvs(); }
}

/* ---------- Routeur ---------- */
const curRoute = () => (location.hash.replace(/^#\//, '') || 'home').split('/');
async function route() {
  if (!S.me) return;
  const [r, arg] = curRoute();
  stopArch();
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === r || (r === 'profile' && false)));
  const v = $('#view'); v.innerHTML = '<div class="skel"></div><div class="skel"></div>';
  window.scrollTo(0, 0);
  try { await (views[r] || views.home)(arg); } catch (e) { v.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
  if (r !== 'architecture') loadAside(); else $('#aside').innerHTML = '';
}
window.addEventListener('hashchange', route);

/* ---------- Composants UI ---------- */
function postCard(p) {
  const mine = p.author.id === S.me.id;
  let host = ''; if (p.kind === 'link') try { host = new URL(p.linkUrl).hostname; } catch {}
  return `<article class="card post" data-post="${p.id}"><header>${av(p.author)}<div class="grow">${name(p.author)}<div class="muted small">${ago(p.createdAt)}</div></div>
    ${mine ? `<button class="icon-btn" data-act="del-post" title="Supprimer">${icon('trash')}</button>` : ''}</header>
    ${p.content ? `<p class="content">${esc(p.content)}</p>` : ''}
    ${p.kind === 'image' ? `<img class="media" loading="lazy" src="${esc(p.mediaUrl)}" alt="" onerror="this.style.opacity=.3">` : ''}
    ${p.kind === 'link' ? `<a class="linkcard" href="${esc(p.linkUrl)}" target="_blank" rel="noopener noreferrer">${icon('link')}<div class="grow ellip"><b>${esc(host)}</b><div class="muted small ellip">${esc(p.linkUrl)}</div></div></a>` : ''}
    <div class="actions"><button class="act ${p.likedByMe ? 'liked' : ''}" data-act="like">${icon('heart')}<span>${p.likes}</span></button>
    <button class="act" data-act="comments">${icon('comment')}<span>${p.comments}</span></button></div><div class="comments" hidden></div></article>`;
}
const personRow = (u, extra = '') => `<div class="person">${av(u)}<div class="grow ellip">${name(u)}<div class="muted small ellip">${esc(u.reason || u.bio || '')}</div></div>${extra}</div>`;
const relButtons = (id, rel) => ({
  none: `<button class="btn sm primary" data-act="friend-add" data-id="${id}">${icon('plus')} Ajouter</button>`,
  pending_out: `<button class="btn sm" data-act="friend-remove" data-id="${id}">Demande envoyée · Annuler</button>`,
  pending_in: `<button class="btn sm primary" data-act="friend-accept" data-id="${id}">Accepter</button><button class="btn sm" data-act="friend-decline" data-id="${id}">Refuser</button>`,
  friends: `<a class="btn sm" href="#/messages/${id}">${icon('mail')} Message</a><button class="btn sm danger" data-act="friend-remove" data-id="${id}">Retirer</button>`, self: '',
}[rel] || '');
async function loadAside() {
  const [sug, tr] = await Promise.all([api('/friends/suggestions').catch(() => []), api('/trending').catch(() => [])]);
  const a = $('#aside'); if (!a) return;
  a.innerHTML = `<div class="card"><h3>Suggestions pour vous</h3>${sug.slice(0, 4).map((u) => personRow(u, `<button class="btn sm" data-act="friend-add" data-id="${u.id}">${icon('plus')}</button>`)).join('') || '<div class="muted small">Aucune suggestion</div>'}</div>
  <div class="card"><h3>${icon('fire')} Tendances</h3>${tr.slice(0, 4).map((p) => `<div class="person" style="align-items:flex-start">${av(p.author, 's')}<div class="grow"><b class="small">${esc(p.author.displayName)}</b><div class="small muted" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(p.content || (p.kind === 'image' ? '📷 Image' : '🔗 Lien'))}</div><span class="small muted">${p.likes} ♥ · ${p.comments} 💬</span></div></div>`).join('') || '<div class="muted small">Rien pour le moment</div>'}</div>
  <div class="muted small" style="padding:0 6px">MiniNet · Projet ASA 2025/2026</div>`;
}

/* ---------- Vues ---------- */
const views = {};
const comp = { kind: 'text', media: null, mediaFile: null };
views.home = async () => {
  comp.kind = 'text'; comp.media = null;
  $('#view').innerHTML = `<h1 class="page-title">Accueil</h1>
  <div class="card composer"><div class="row" style="align-items:flex-start">${av(S.me)}<div class="grow"><textarea id="c-text" class="inp" maxlength="400" placeholder="Quoi de neuf, ${esc(S.me.displayName.split(' ')[0])} ?"></textarea><div id="c-extra"></div></div></div>
  <div class="row" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap"><div class="pills"><span class="pill on" data-act="kind" data-k="text">Texte</span><span class="pill" data-act="kind" data-k="image">${icon('image')} Image</span><span class="pill" data-act="kind" data-k="link">${icon('link')} Lien</span></div>
  <div class="row"><span class="counter" id="c-count">0 / 280</span><button class="btn primary" data-act="publish">Publier</button></div></div></div>
  <div id="newposts" class="newposts" hidden><button class="btn primary" data-act="reload-feed">↑ Nouvelles publications</button></div><div id="feed"></div><div id="more" class="newposts"></div>`;
  await loadFeed(true);
};
let feedNext = null;
async function loadFeed(reset) {
  const f = await api('/feed' + (!reset && feedNext ? `?before=${feedNext}` : ''));
  const box = $('#feed'); if (reset) box.innerHTML = '';
  box.insertAdjacentHTML('beforeend', f.items.map(postCard).join('') || (reset ? `<div class="card empty">Votre fil est vide.<br>Ajoutez des amis depuis l'onglet <a href="#/friends"><b>Amis</b></a> ou publiez votre premier message !</div>` : ''));
  feedNext = f.nextBefore; $('#more').innerHTML = feedNext ? '<button class="btn" data-act="more-feed">Charger plus</button>' : '';
}
views.explore = async () => {
  $('#view').innerHTML = `<h1 class="page-title">Explorer</h1><input id="q" class="inp" placeholder="Rechercher des membres…" style="margin-bottom:14px"><div id="res"></div><h3 style="margin:22px 0 12px">${icon('fire')} Publications tendance</h3><div id="trend"></div>`;
  const search = async () => { const u = await api('/users?q=' + encodeURIComponent($('#q').value)); const rels = await Promise.all(u.filter((x) => x.id !== S.me.id).map((x) => api('/users/' + x.id))); $('#res').innerHTML = `<div class="card">${rels.map((x) => personRow(x, `<div class="row">${relButtons(x.id, x.relation)}</div>`)).join('') || '<div class="muted">Aucun résultat</div>'}</div>`; };
  let t; $('#q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(guard(search), 250); }); await search();
  $('#trend').innerHTML = (await api('/trending')).map(postCard).join('');
};
views.friends = async (tab = 'list') => {
  const tabs = [['list', 'Mes amis'], ['requests', 'Demandes'], ['suggest', 'Suggestions']];
  const [friends, reqs, sug] = await Promise.all([api('/friends'), api('/friends/requests'), api('/friends/suggestions')]);
  const body = { list: friends.map((u) => personRow(u, relButtons(u.id, 'friends'))).join('') || '<div class="empty">Pas encore d\'amis — consultez les suggestions !</div>',
    requests: `${reqs.incoming.length ? '<h4 class="muted">Reçues</h4>' : ''}${reqs.incoming.map((u) => personRow(u, relButtons(u.id, 'pending_in'))).join('')}${reqs.outgoing.length ? '<h4 class="muted">Envoyées</h4>' : ''}${reqs.outgoing.map((u) => personRow(u, relButtons(u.id, 'pending_out'))).join('')}${!reqs.incoming.length && !reqs.outgoing.length ? '<div class="empty">Aucune demande en attente</div>' : ''}`,
    suggest: sug.map((u) => personRow(u, relButtons(u.id, 'none'))).join('') || '<div class="empty">Aucune suggestion</div>' }[tab];
  $('#view').innerHTML = `<h1 class="page-title">Amis</h1><div class="tabs">${tabs.map(([k, l]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/friends/${k}">${l}${k === 'requests' && reqs.incoming.length ? ` (${reqs.incoming.length})` : ''}</a>`).join('')}</div><div class="card">${body}</div>`;
};
views.profile = async (id) => {
  const u = await api('/users/' + id); const posts = await api(`/users/${id}/posts`);
  $('#view').innerHTML = `<div class="card"><div class="banner" style="background:linear-gradient(135deg,${esc(u.avatarColor)},#ff5c8a)"></div><div class="profile-head">${av(u, 'l')}<div class="grow"><h2 style="margin:0">${esc(u.displayName)}</h2><span class="muted">@${esc(u.username)}</span></div>
    <div class="row">${u.relation === 'self' ? '<button class="btn" data-act="edit-profile">Modifier le profil</button>' : relButtons(u.id, u.relation)}</div></div>
    <p style="margin:14px 0 0">${esc(u.bio) || '<span class="muted">Pas de bio.</span>'}</p><div class="stats"><div><b>${u.stats.posts}</b><span class="muted small">publications</span></div><div><b>${u.stats.friends}</b><span class="muted small">amis</span></div><div><b>${new Date(u.createdAt).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })}</b><span class="muted small">inscrit</span></div></div></div>
    <div id="feed">${posts.map(postCard).join('') || '<div class="card empty">Aucune publication</div>'}</div>`;
  S.profile = u;
};
views.notifications = async () => {
  const { items, count } = await api('/notifications');
  $('#view').innerHTML = `<div class="row" style="justify-content:space-between"><h1 class="page-title">Notifications</h1>${count ? '<button class="btn sm" data-act="read-all">Tout marquer comme lu</button>' : ''}</div>${items.map((n) => `<div class="notif ${n.read ? '' : 'unread'}">${av(n.data.actor, 's')}<div class="grow">${notifText(n, true)}<div class="muted small">${ago(n.createdAt)}</div></div></div>`).join('') || '<div class="card empty">Rien à signaler.</div>'}`;
};
const notifText = (n, html) => { const a = esc(n.data.actor.displayName); const b = html ? `<a href="#/profile/${n.data.actor.id}"><b>${a}</b></a>` : `<b>${a}</b>`;
  return { like: `${b} a aimé votre publication`, comment: `${b} a commenté votre publication`, friend_request: `${b} vous a envoyé une demande d'ami`, friend_accept: `${b} a accepté votre demande d'ami` }[n.type] || ''; };

/* Messages */
views.messages = async (id) => {
  S.peer = id ? Number(id) : null;
  $('#view').innerHTML = `<h1 class="page-title">Messages</h1><div class="msgs ${S.peer ? 'has-thread' : ''}"><div class="convs" id="convs"></div><div class="thread" id="thread"></div></div>`;
  await refreshConvs();
  if (!S.peer) return $('#thread').innerHTML = '<div class="empty" style="margin:auto">Sélectionnez une conversation<br>ou écrivez à un ami.</div>';
  const [peer, hist] = await Promise.all([api('/users/' + S.peer), api('/messages/' + S.peer)]);
  $('#thread').innerHTML = `<header><a class="icon-btn back" href="#/messages">${icon('back')}</a>${av(peer, 's')}<div>${name(peer)}</div></header><div class="bubbles" id="bubbles"></div>
    <form class="compose" id="sendform"><input class="inp" id="msgtxt" placeholder="${peer.relation === 'friends' ? 'Votre message…' : 'Seuls les amis peuvent échanger'}" ${peer.relation === 'friends' ? '' : 'disabled'} autocomplete="off"><button class="btn primary" ${peer.relation === 'friends' ? '' : 'disabled'}>${icon('send')}</button></form>`;
  hist.forEach(appendBubble); $('#msgtxt')?.focus();
  const r = await api(`/messages/${S.peer}/read`, { method: 'POST' }); if (r.updated) { setBadge('msg', Math.max(0, S.unreadMsg - r.updated)); refreshConvs(); }
};
async function refreshConvs() {
  const [convs, friends] = await Promise.all([api('/messages'), api('/friends')]); const box = $('#convs'); if (!box) return;
  const known = new Set(convs.map((c) => c.peer.id));
  box.innerHTML = convs.map((c) => `<a class="conv ${c.peer.id === S.peer ? 'on' : ''}" href="#/messages/${c.peer.id}">${av(c.peer, 's', false)}<div class="grow ellip"><b>${esc(c.peer.displayName)}</b><div class="small muted ellip">${c.lastMessage.fromMe ? 'Vous : ' : ''}${esc(c.lastMessage.content)}</div></div>${c.unread ? `<em class="badge">${c.unread}</em>` : ''}</a>`).join('')
    + (friends.filter((f) => !known.has(f.id)).length ? '<div class="muted small" style="padding:12px 14px 4px">Nouveau message</div>' : '') + friends.filter((f) => !known.has(f.id)).map((f) => `<a class="conv ${f.id === S.peer ? 'on' : ''}" href="#/messages/${f.id}">${av(f, 's', false)}<div class="grow ellip"><b>${esc(f.displayName)}</b></div></a>`).join('');
}
function appendBubble(m) { const b = $('#bubbles'); if (!b) return; b.insertAdjacentHTML('beforeend', `<div class="bub ${m.senderId === S.me.id ? 'me' : ''}">${esc(m.content)}<time>${hm(m.createdAt)}</time></div>`); b.scrollTop = b.scrollHeight; }

/* ---------- Tableau de bord d'architecture ---------- */
const LAYERS = [['presentation', 'Client · présentation'], ['api', 'API · passerelles'], ['business', 'Métier'], ['infrastructure', 'Services techniques'], ['data', 'Données']];
const LIFE = ['CREATED', 'ENCAPSULATED', 'DEPLOYED', 'CONNECTED', 'STARTED'];
const CDESC = { ProcedureCall: 'Appel synchrone', EventBus: 'Bus publish/subscribe', MessageQueue: 'File asynchrone', RestConnector: 'HTTP / REST', StreamConnector: 'Flux SSE' };
views.architecture = async () => {
  const acme = await fetch('/api/v1/architecture/acme', { headers: { Authorization: 'Bearer ' + S.token } }).then((r) => r.text());
  $('#view').innerHTML = `<h1 class="page-title">${icon('cpu')} Architecture en direct</h1><p class="muted">Ce tableau de bord interroge la structure d'accueil (Host) en cours d'exécution : chaque composant, son état dans le cycle de vie et chaque échange sur les connecteurs. Faites une action dans l'application et regardez les traces.</p>
  <div class="arch-flow"><span class="step">1 · CREATED</span>→<span class="step">2 · ENCAPSULATED (conteneur)</span>→<span class="step">3 · DEPLOYED (hôte)</span>→<span class="step">4 · CONNECTED (bus/connecteurs)</span>→<span class="step">5 · STARTED</span></div>
  <div id="arch"></div><div class="card"><h3>Trafic en direct</h3><div class="tr" id="tr"></div></div>
  <details class="card"><summary><b>Spécification ACME (source de vérité)</b></summary><pre class="acme">${esc(acme)}</pre></details>`;
  const draw = guard(async () => {
    const m = await api('/architecture'); const el = $('#arch'); if (!el) return;
    el.innerHTML = `<div class="muted small" style="margin-bottom:10px">Système <b>${esc(m.system)}</b> (${esc(m.family)}) — ${m.components.length} composants · ${m.connectors.length} connecteurs · démarrage : ${m.startOrder.map(esc).join(' → ')}</div>` +
      LAYERS.map(([l, t]) => `<div class="layer"><h4>${t}</h4><div class="comps">${m.components.filter((c) => c.layer === l).map((c) => `<div class="comp" data-comp="${c.name}"><h5>${c.name}<span class="state ${c.state === 'STARTED' ? '' : 'x'}">${c.state}</span></h5>
        <div class="muted small" style="margin-top:4px">${esc(c.description)}</div><div class="dots">${LIFE.map((s) => `<i class="${LIFE.indexOf(s) <= LIFE.indexOf(c.state) ? 'f' : ''}"></i>`).join('')}</div>
        <div class="small muted">${c.metrics.calls} appels · ${c.metrics.calls ? Math.round(c.metrics.totalMs / c.metrics.calls) : 0} ms moy · ${c.metrics.events} événements reçus</div>
        <div class="ports">${c.ports.map((p) => `<span class="port ${p.kind}" title="${esc(p.kind)}${p.topics.length ? ' : ' + esc(p.topics.join(', ')) : ''}">${esc(p.name)}</span>`).join('')}</div></div>`).join('')}</div></div>`).join('') +
      `<div class="card"><h3>Connecteurs (${m.connectors.length})</h3>${Object.keys(CDESC).map((t) => { const ks = m.connectors.filter((k) => k.type === t); return `<div style="margin-bottom:12px"><b>${CDESC[t]}</b> <span class="muted small">(${t} · ${ks.length})</span><div class="ctype" style="margin-top:6px">${ks.map((k) => {
        const lab = t === 'ProcedureCall' ? k.attached.filter((a) => a.role === 'caller').map((a) => a.component).concat('→', k.attached.filter((a) => a.role === 'callee').map((a) => a.component)).join(' ') : `${k.attached.length} ports`;
        return `<span class="cx" title="${esc(k.attached.map((a) => `${a.component}.${a.port} (${a.role})`).join('\n'))}"><b>${k.stats.messages}</b> ${esc(t === 'ProcedureCall' ? lab : k.name + ' · ' + lab)}</span>`; }).join('')}</div></div>`; }).join('')}</div>`;
  });
  await draw(); S.archTimer = setInterval(draw, 3000);
  const tr = $('#tr'); (await api('/architecture')).recentTraces.slice(-25).forEach((t) => addTrace(t, tr, true));
  S.archES = new EventSource('/api/v1/architecture/stream?token=' + encodeURIComponent(S.token));
  S.archES.addEventListener('trace', (e) => { const t = JSON.parse(e.data); addTrace(t, $('#tr')); [t.from, t.to].forEach((n) => String(n).split(',').forEach((x) => { const c = $(`[data-comp="${x}"]`); if (c) { c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 500); } })); });
};
function addTrace(t, box, append) {
  if (!box || (t.kind === 'http' && t.method.includes('/architecture'))) return;
  const d = document.createElement('div');
  d.innerHTML = `<span class="muted">${hm(t.at)}</span> <span class="k ${t.kind}">${t.kind}</span>${esc(t.from)} → ${esc(t.to)} <b>${esc(t.method)}</b>${t.ms !== undefined ? ` <span class="muted">${t.ms}ms</span>` : ''}${t.connector ? ` <span class="muted">[${esc(t.connector)}]</span>` : ''}`;
  box.prepend(d); while (box.children.length > 70) box.lastChild.remove();
}
function stopArch() { clearInterval(S.archTimer); if (S.archES) S.archES.close(); S.archES = null; }

/* ---------- Actions (délégation d'événements) ---------- */
const A = {
  'auth-mode': (t) => renderAuth(t.dataset.m),
  demo: (t) => doAuth('login', { login: t.dataset.u, password: 'password123' }),
  theme: () => { const d = document.documentElement; const n = d.dataset.theme === 'light' ? 'dark' : 'light'; d.dataset.theme = n; localStorage.setItem('mn_theme', n); },
  logout,
  kind: (t) => { comp.kind = t.dataset.k; $$('.pill').forEach((p) => p.classList.toggle('on', p === t)); const x = $('#c-extra'); comp.media = null;
    x.innerHTML = comp.kind === 'image' ? `<input type="file" id="c-file" accept="image/*" hidden><div class="row" style="margin-top:6px"><button class="btn sm" data-act="pick">Téléverser une image</button><input class="inp" id="c-url" placeholder="ou coller une URL d'image (https://…)" style="padding:7px 12px"></div><div id="c-prev"></div>`
      : comp.kind === 'link' ? '<input class="inp" id="c-url" placeholder="https://…" style="margin-top:6px">' : ''; },
  pick: () => $('#c-file').click(),
  publish: guard(async () => {
    const body = { kind: comp.kind, content: $('#c-text').value };
    if (comp.kind === 'image') body.mediaUrl = comp.media ? (await api('/media', { method: 'POST', body: { dataUrl: comp.media } })).url : $('#c-url').value;
    if (comp.kind === 'link') body.linkUrl = $('#c-url').value;
    const p = await api('/posts', { method: 'POST', body }); $('#feed').insertAdjacentHTML('afterbegin', postCard(p));
    $('#c-text').value = ''; $('#c-count').textContent = '0 / 280'; $('.pill[data-k=text]').click(); toast('Publication envoyée ✨'); loadAside();
  }),
  'reload-feed': () => { $('#newposts').hidden = true; loadFeed(true); },
  'more-feed': () => loadFeed(false),
  like: guard(async (t) => { const card = t.closest('[data-post]'); const liked = t.classList.contains('liked');
    const p = await api(`/posts/${card.dataset.post}/like`, { method: liked ? 'DELETE' : 'PUT' }); t.classList.toggle('liked', p.likedByMe); t.querySelector('span').textContent = p.likes; }),
  comments: guard(async (t) => { const card = t.closest('[data-post]'); const box = $('.comments', card);
    if (!box.hidden) return box.hidden = true; box.hidden = false; const list = await api(`/posts/${card.dataset.post}/comments`);
    box.innerHTML = list.map(cmtHtml).join('') + `<form class="row" data-cform><input class="inp" placeholder="Écrire un commentaire…" maxlength="200"><button class="btn sm primary">${icon('send')}</button></form>`; }),
  'del-post': guard(async (t) => { if (!confirm('Supprimer cette publication ?')) return; const c = t.closest('[data-post]'); await api('/posts/' + c.dataset.post, { method: 'DELETE' }); c.remove(); toast('Publication supprimée'); }),
  'friend-add': guard(async (t) => { await api('/friends/requests', { method: 'POST', body: { userId: Number(t.dataset.id) } }); toast('Demande d\'ami envoyée'); route(); }),
  'friend-accept': guard(async (t) => { await api(`/friends/requests/${t.dataset.id}/accept`, { method: 'POST' }); toast('Vous êtes maintenant amis 🎉'); route(); }),
  'friend-decline': guard(async (t) => { await api(`/friends/requests/${t.dataset.id}/decline`, { method: 'POST' }); route(); }),
  'friend-remove': guard(async (t) => { await api('/friends/' + t.dataset.id, { method: 'DELETE' }); route(); }),
  'read-all': guard(async () => { await api('/notifications/read', { method: 'POST' }); setBadge('notif', 0); views.notifications(); }),
  'edit-profile': () => { const u = S.profile; $('.profile-head').nextElementSibling.outerHTML = `<form id="pform" style="margin-top:14px"><input class="inp" name="displayName" value="${esc(u.displayName)}" maxlength="40" style="margin-bottom:8px"><textarea class="inp" name="bio" maxlength="160" placeholder="Votre bio">${esc(u.bio)}</textarea><div class="row" style="margin-top:8px"><input type="color" name="avatarColor" value="${esc(u.avatarColor)}"><button class="btn primary sm">Enregistrer</button></div></form>`; },
};
const cmtHtml = (c) => `<div class="cmt">${av(c.author, 's')}<div class="b">${name(c.author)}<div>${esc(c.content)}</div></div></div>`;
document.addEventListener('click', (e) => { const t = e.target.closest('[data-act]'); if (t && A[t.dataset.act]) { e.preventDefault(); A[t.dataset.act](t, e); } });
document.addEventListener('input', (e) => { if (e.target.id === 'c-text') { const n = e.target.value.length; const c = $('#c-count'); c.textContent = `${n} / 280`; c.classList.toggle('over', n > 280); } });
document.addEventListener('change', (e) => { if (e.target.id !== 'c-file') return; const f = e.target.files[0]; if (!f) return;
  const img = new Image(); img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = img.width * k; cv.height = img.height * k; cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    comp.media = cv.toDataURL('image/jpeg', 0.85); $('#c-prev').innerHTML = `<div class="preview"><img src="${comp.media}" alt=""><button class="x" data-act="rm-media">✕</button></div>`; }; img.src = URL.createObjectURL(f); });
A['rm-media'] = () => { comp.media = null; $('#c-prev').innerHTML = ''; };
document.addEventListener('submit', guard(async (e) => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'authform') return doAuth(f.dataset.mode, Object.fromEntries(new FormData(f)));
  if (f.id === 'sendform') { const i = $('#msgtxt'); const text = i.value.trim(); if (!text) return; i.value = ''; appendBubble(await api('/messages/' + S.peer, { method: 'POST', body: { content: text } })); return refreshConvs(); }
  if (f.id === 'pform') { await api('/users/me', { method: 'PATCH', body: Object.fromEntries(new FormData(f)) }); toast('Profil mis à jour'); S.me = await api('/auth/me'); return route(); }
  if (f.hasAttribute('data-cform')) { const i = $('input', f); const card = f.closest('[data-post]'); const c = await api(`/posts/${card.dataset.post}/comments`, { method: 'POST', body: { content: i.value } });
    f.insertAdjacentHTML('beforebegin', cmtHtml(c)); i.value = ''; const n = $('[data-act=comments] span', card); n.textContent = Number(n.textContent) + 1; }
}));
document.documentElement.dataset.theme = localStorage.getItem('mn_theme') || 'dark';
boot();
