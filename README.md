# MiniNet — réseau social à composants et connecteurs

Projet ASA 2025/2026 (ALMA M2). Application web complète : **front SPA + API REST + base SQLite**, assemblée à partir d'une description **ACME** exécutable.

## Démarrage rapide
Prérequis : **Node.js ≥ 22.13** (SQLite intégré, aucune compilation native).
```bash
npm install
npm run seed      # (optionnel) données de démo : cheikh, fatou, mamadou, soda, anata, talla / password123
npm start         # http://localhost:3000
```
| URL | Contenu |
|---|---|
| `http://localhost:3000` | Application |
| `http://localhost:3000/#/architecture` | Tableau de bord d'architecture **en direct** |
| `http://localhost:3000/api-docs` | **Swagger UI** (OpenAPI 3, 32 chemins) |
| `http://localhost:3000/openapi.json` | Contrat OpenAPI brut |

Autres commandes : `npm test` (8 tests) · `npm run check:arch` (conformité ACME ↔ code) · `npm run reset` (supprime la base) · `PORT=8080 npm start`.

## Structure
```
architecture/mininet.acme     Spécification ACME (source de vérité, exécutée au démarrage)
openapi/openapi.yaml          Contrat REST (Swagger)
src/kernel/                   Noyau : parseur ACME, Container, Host, connecteurs, conformité
src/components/               15 composants (un fichier = un composant)
public/                       Composant WebClient (SPA : index.html, style.css, app.js)
scripts/                      seed, check-conformance, acme-scaffold
test/                         Tests d'intégration et de conformité
docs/ARCHITECTURE.md          Document d'architecture (diagrammes Mermaid)
docs/SOUTENANCE.md            Plan de présentation + script de démo
```

## Idée directrice
`mininet.acme` → `Host.assemble()` : **création** des composants, **encapsulation** dans des conteneurs, **déploiement** dans la structure d'accueil, **connexion** via des connecteurs (appel de procédure, bus d'événements, file de messages, REST, SSE), puis **démarrage** dans l'ordre des dépendances. Voir `docs/ARCHITECTURE.md`.

## Variables d'environnement
`PORT` (3000) · `DB_FILE` · `UPLOADS_DIR` · `JWT_SECRET` (à changer en production).
"# AppMiniNet" 
