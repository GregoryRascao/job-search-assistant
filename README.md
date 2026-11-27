# CareerPilot — Job Search Assistant (MVP local)

Application locale pour centraliser des offres d'emploi, les scorer en fonction de plusieurs profils de recherche, préparer un brouillon de lettre et suivre les candidatures.

**Stack** : React + TypeScript + Vite · NestJS + TypeScript · SQLite (`better-sqlite3`).

## Ce que le MVP fait déjà

- Précharge un profil fictif de démonstration, à remplacer par ses propres informations.
- Sépare les recherches en trois profils : backend Node.js/TypeScript medior, fullstack medior, Java junior/trainee/stage.
- Permet d’ajouter une offre manuellement ou d’importer jusqu’à 200 offres par CSV.
- Propose l’analyse d’une URL publique pour extraire les métadonnées accessibles (titre, entreprise, localisation, description, etc.). Si la plateforme bloque l’accès, la description copiée peut être analysée pour préremplir les champs détectables.
- Déduplique les annonces par URL canonique.
- Calcule un score explicable sur 100, avec niveau de confiance, détail critère par critère et drapeaux d'attention.
- Prépare localement un modèle de lettre de motivation et des recommandations de CV à partir des données présentes. Ce n'est pas une génération LLM et le résultat doit être relu.
- Suit le statut de la candidature et sauvegarde les brouillons.
- Stocke les données dans un fichier SQLite local.

## Ce qu'il ne fait pas encore

- Pas de collecte en masse ou de recherche automatique sur LinkedIn, Indeed, Google Jobs, Actiris, Le Forem ou Malt. L’analyse d’URL ne fait qu’une requête publique ponctuelle et peut échouer si le site exige une connexion, bloque les requêtes automatisées ou ne fournit pas de métadonnées. Dans ce cas, colle la description. Aucun mécanisme ne contourne une authentification, un paywall ou une protection anti-bot.
- Pas d'envoi automatique de candidatures.
- Pas d'appel à une API d'IA externe ; aucun coût IA n'est nécessaire pour utiliser cette version.
- Pas de garantie que le score correspond à la probabilité d'obtenir un entretien ou un emploi.

## Prérequis

- Node.js 20 ou plus récent (test recommandé avec Node 22 LTS)
- npm

## Démarrage sous Windows / PowerShell

À partir du répertoire `job-search-assistant` :

```powershell
npm install
npm run dev
```

- Frontend : `http://127.0.0.1:5173`
- API : `http://127.0.0.1:3000/api`
- Test de santé : `http://127.0.0.1:3000/api/health`

La base SQLite est créée au premier démarrage dans `apps/api/data/jobs.sqlite`. Ce répertoire est ignoré par Git et contient le profil, les offres et le suivi des candidatures. Pour réinitialiser les données, arrêter l'application puis supprimer la base ; le profil de démonstration sera ressemé au prochain démarrage.

La variable `DATABASE_PATH` est résolue depuis `apps/api/` lors du lancement de l'API. `PORT` permet de changer le port de l'API. Ces variables peuvent être définies dans l’environnement du processus.

## Build et tests

```powershell
npm run build
npm test
```

## Import CSV

Dans l'interface, cliquer sur **Modèle CSV** pour obtenir l'en-tête attendu. Colonnes conseillées :

- `title` (obligatoire)
- `sourceUrl` (obligatoire)
- `company`
- `locationText`
- `workMode` (`remote`, `hybrid`, `onsite`, `unknown`)
- `employmentType` (`permanent`, `fixed_term`, `contract_mission`, `internship`, `unknown`)
- `seniority` (`internship`, `junior`, `medior`, `senior`, `lead`, `unknown`)
- `publishedAt` (date ISO, ex. `2026-10-28`)
- `description` (texte intégral de l'annonce)
- `sourceName` (ex. `LinkedIn`, `Indeed`, `Malt`, `Actiris`, `Le Forem`)

Un CSV peut être séparé par des virgules ou points-virgules. Les champs contenant des virgules doivent être entourés de guillemets doubles. Un doublon d'URL est ignoré.

## API principale

- `GET /api/health`
- `GET /api/profile`
- `PUT /api/profile`
- `GET /api/profiles`
- `GET /api/jobs?profileId=nodejs-backend-medior&q=...`
- `POST /api/jobs/preview` avec `{ "sourceUrl": "https://...", "mode": "url" }` pour analyser les métadonnées accessibles, ou `{ "sourceUrl": "https://...", "mode": "description", "description": "..." }` pour analyser le texte collé.
- `POST /api/jobs`
- `POST /api/jobs/import` avec `{ "jobs": [...] }`
- `GET /api/jobs/:id`
- `POST /api/jobs/:id/draft` avec `{ "profileId": "..." }`
- `DELETE /api/jobs/:id`
- `GET /api/applications`
- `PUT /api/applications` (créer ou mettre à jour le suivi d'une offre/profil)
- `PATCH /api/applications/:id`
- `DELETE /api/applications/:id`

## Fonctionnement du scoring

Le barème initial suit les critères documentés dans `docs/scoring-rules.md`. Les critères évaluables sont normalisés sur leurs poids ; les inconnus ne sont pas considérés comme manquants. Le score et la confiance sont affichés séparément. Les scores sont des estimations heuristiques à calibrer après comparaison manuelle sur des annonces réelles.

## Profil de démonstration

Le profil seed est entièrement fictif et sert uniquement à montrer les fonctionnalités. Remplace-le dans l'interface ou via `PUT /api/profile` avant de préparer des candidatures. N'ajoute pas de CV, de coordonnées ni d'autres données personnelles aux fichiers suivis par Git.

## Confidentialité

Par défaut, l'API écoute uniquement sur `127.0.0.1` et le frontend est destiné à un usage local. Les bases SQLite, sauvegardes, fichiers `.env` et contenus du dossier `local-private/` sont ignorés par Git. Vérifie les fichiers préparés avec `git status` avant chaque commit et n'expose pas le port API sur Internet.
