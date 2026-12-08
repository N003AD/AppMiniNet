
'use strict';

/**
 * Peuple la base MiniNet avec des données de démonstration
 * en passant par l'API Gateway.
 */

const { createSystem } = require('../src/server');
const fs = require('fs');
const path = require('path');
const cfg = require('../src/config');

// Illustrations SVG locales
const PAL = {
  nantes: ['#134e4a', '#34d399', '#fde68a'],
  desk: ['#1e1b4b', '#7c5cff', '#f472b6'],
  loire: ['#7c2d12', '#fb923c', '#fde047']
};

const pic = (s) => {
  const [a, b, c] = PAL[s];

  if (!a) {
    throw new Error(`Palette inconnue : ${s}`);
  }

  fs.mkdirSync(cfg.uploadsDir, { recursive: true });

  fs.writeFileSync(
    path.join(cfg.uploadsDir, `demo-${s}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 560">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${a}"/>
          <stop offset="1" stop-color="${b}"/>
        </linearGradient>
      </defs>
      <rect width="900" height="560" fill="url(#g)"/>
      <circle cx="650" cy="190" r="80" fill="${c}" opacity=".9"/>
      <path d="M0 400 Q200 320 380 400 T900 380 V560 H0Z"
        fill="${a}" opacity=".55"/>
      <path d="M0 460 Q250 400 480 470 T900 450 V560 H0Z"
        fill="${a}" opacity=".85"/>
    </svg>`
  );

  return `/uploads/demo-${s}.svg`;
};

(async () => {
  let host;

  try {
    console.log('\n🚀 Démarrage du système MiniNet...\n');

    host = await createSystem({ port: 0 });

    const port =
      host.containers.ApiGateway.component.server.address().port;

    const base = `http://127.0.0.1:${port}/api/v1`;

    console.log(`API Gateway démarrée sur le port ${port}\n`);

    // Appels API
    const call = async (
      endpoint,
      {
        method = 'GET',
        body,
        token
      } = {}
    ) => {
      const headers = {
        'Content-Type': 'application/json'
      };

      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch(base + endpoint, {
        method,
        headers,
        body: body !== undefined
          ? JSON.stringify(body)
          : undefined
      });

      const text = await response.text();

      let data = null;

      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { message: text };
      }

      if (!response.ok) {
        const message =
          data?.error?.message ||
          data?.message ||
          response.statusText;

        throw new Error(
          `${method} ${endpoint} [${response.status}] : ${message}`
        );
      }

      return data;
    };

    // Comptes de démonstration
    const people = [
      ['cheikh', 'Cheikh Tidiane DIOP'],
      ['fatou', 'Fatou DIOP'],
      ['mamadou', 'Mamadou Guèye'],
      ['soda', 'Soda Ndiaye'],
      ['anta', 'anta DIOP'],
      ['talla', 'Talla DIOP']
    ];

    const T = {};
    const ID = {};

    // Inscription ou connexion
    console.log('👥 Création / connexion des utilisateurs...\n');

    for (const [username, displayName] of people) {
      let result;

      try {
        result = await call('/auth/register', {
          method: 'POST',
          body: {
            username,
            email: `${username}@mininet.dev`,
            displayName,
            password: 'password123'
          }
        });

        console.log(`✔ Compte créé : ${username}`);

      } catch (registerError) {

        console.log(`ℹ Inscription impossible pour ${username}, tentative de connexion...`);

        result = await call('/auth/login', {
          method: 'POST',
          body: {
            login: username,
            password: 'password123'
          }
        });

        console.log(`✔ Connexion réussie : ${username}`);
      }

      if (!result?.token || !result?.user?.id) {
        throw new Error(
          `Authentification invalide pour ${username} : token ou ID utilisateur absent.`
        );
      }

      T[username] = result.token;
      ID[username] = result.user.id;
    }

    console.log('\n✔ Tous les utilisateurs sont authentifiés.\n');

    // Vérification des tokens
    for (const [username] of people) {
      if (!T[username]) {
        throw new Error(`Token manquant pour ${username}`);
      }
    }

    // Relations amicales
    const friend = async (a, b) => {
      try {
        await call('/friends/requests', {
          method: 'POST',
          token: T[a],
          body: {
            userId: ID[b]
          }
        });

        await call(`/friends/requests/${ID[a]}/accept`, {
          method: 'POST',
          token: T[b]
        });

        console.log(`✔ Amitié : ${a} → ${b}`);

      } catch (error) {
        console.log(`ℹ Amitié non créée (${a}, ${b}) : ${error.message}`);
      }
    };

    console.log('🤝 Création des relations amicales...\n');

    await friend('cheikh', 'fatou');
    await friend('cheikh', 'mamadou');
    await friend('fatou', 'soda');
    await friend('mamadou', 'soda');
    await friend('mamadou', 'anta');

    try {
      await call('/friends/requests', {
        method: 'POST',
        token: T.talla,
        body: {
          userId: ID.cheikh
        }
      });
    } catch (error) {
      console.log('ℹ Demande supplémentaire :', error.message);
    }

    // Publications
    const post = (username, body) => {
      if (!T[username]) {
        throw new Error(`Token introuvable pour ${username}`);
      }

      return call('/posts', {
        method: 'POST',
        token: T[username],
        body
      });
    };

    console.log('\n📝 Création des publications...\n');

    const p1 = await post('cheikh', {
      kind: 'text',
      content: 'Premier jour sur MiniNet 🎉 Une architecture composants & connecteurs, ça change tout !'
    });

    console.log('✔ Publication de Cheikh');

    const p2 = await post('fatou', {
      kind: 'image',
      content: 'Balade du dimanche à Nantes 🌿',
      mediaUrl: pic('nantes')
    });

    console.log('✔ Publication de Fatou');

    const p3 = await post('mamadou', {
      kind: 'link',
      content: 'La spec ACME, pour celles et ceux qui veulent comprendre la soutenance.',
      linkUrl: 'https://www.cs.cmu.edu/~acme/'
    });

    console.log('✔ Publication de Mamadou');

    const p4 = await post('soda', {
      kind: 'image',
      content: 'Setup du jour ☕💻',
      mediaUrl: pic('desk')
    });

    console.log('✔ Publication de Soda');

    await post('anta', {
      kind: 'text',
      content: "Qui a déjà essayé un bus d'événements pour découpler ses services ?"
    });

    console.log('✔ Publication de Anta');

    await post('cheikh', {
      kind: 'image',
      content: 'Coucher de soleil sur la Loire',
      mediaUrl: pic('loire')
    });

    console.log('✔ Publication supplémentaire de Cheikh');

    // Likes
    console.log('\n❤️ Ajout des likes...\n');

    const likes = [
      ['fatou', p1],
      ['mamadou', p1],
      ['cheikh', p2],
      ['soda', p2],
      ['cheikh', p3],
      ['fatou', p4],
      ['mamadou', p4]
    ];

    for (const [username, publication] of likes) {
      await call(`/posts/${publication.id}/like`, {
        method: 'PUT',
        token: T[username]
      });

      console.log(`✔ Like : ${username}`);
    }

    // Commentaires
    console.log('\n💬 Ajout des commentaires...\n');

    await call(`/posts/${p1.id}/comments`, {
      method: 'POST',
      token: T.fatou,
      body: {
        content: 'Bienvenue cheikh ! Le bus fonctionne bien 😄'
      }
    });

    await call(`/posts/${p3.id}/comments`, {
      method: 'POST',
      token: T.cheikh,
      body: {
        content: 'Merci pour le lien, très utile.'
      }
    });

    console.log('✔ Commentaires ajoutés');

    // Messages privés
    console.log('\n✉️ Création des messages privés...\n');

    const dm = (a, b, content) => {
      return call(`/messages/${ID[b]}`, {
        method: 'POST',
        token: T[a],
        body: {
          content
        }
      });
    };

    await dm(
      'fatou',
      'cheikh',
      'Salut cheikh, tu as fini le diagramme C&C ?'
    );

    await dm(
      'cheikh',
      'fatou',
      'Presque ! Il me reste les connecteurs de messagerie.'
    );

    await dm(
      'fatou',
      'cheikh',
      'Top, on répète la démo demain ?'
    );

    await dm(
      'mamadou',
      'cheikh',
      'Hello ! Tu viens à la soutenance ?'
    );

    console.log('✔ Messages privés créés');

    // Attente du traitement des événements
    await new Promise(resolve => setTimeout(resolve, 300));

    console.log('\n======================================');
    console.log('✔ DONNÉES DE DÉMONSTRATION CRÉÉES');
    console.log('======================================');
    console.log('Comptes : cheikh, fatou, mamadou, soda, anta, talla');
    console.log('Mot de passe : password123');
    console.log('======================================\n');

  } catch (error) {
    console.error('\n❌ ERREUR DURANT LE SEED :');
    console.error(error);

    process.exitCode = 1;

  } finally {
    if (host) {
      try {
        await host.stop();
        console.log('🛑 Système MiniNet arrêté.');
      } catch (stopError) {
        console.error('Erreur lors de l’arrêt :', stopError.message);
        process.exitCode = 1;
      }
    }
  }
})();
