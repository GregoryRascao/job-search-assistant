# CareerPilot — correctif import intelligent d’annonce

Ce patch ajoute un aperçu d’URL et une analyse de description, sans toucher à ta base SQLite.

## Installation

1. Ferme CareerPilot (`Ctrl+C` dans le terminal où tourne `npm run dev`).
2. Extrais le contenu de ce ZIP à la racine de ton dépôt `job-search-assistant`, en conservant l’arborescence `apps/...` et en acceptant le remplacement des fichiers.
3. Depuis la racine, exécute `npm install --workspace apps/api` pour synchroniser `package.json` et, le cas échéant, `package-lock.json`.
4. Si npm bloque le script d’installation natif de `better-sqlite3`, utilise uniquement l’autorisation que tu as déjà configurée pour ce paquet et exécute `npm rebuild better-sqlite3 --foreground-scripts` si nécessaire.
5. Lance `npm test` puis `npm run build`.
6. Redémarre avec `npm run dev`.

Le correctif ne supprime ni ne recrée `apps/api/data/jobs.sqlite` et n’exécute aucun script de migration.

## Utilisation

- Dans **Ajouter une offre**, colle l’URL puis clique **Analyser l’annonce**.
- CareerPilot tente de lire les métadonnées accessibles d’une page publique. Les champs détectés sont préremplis, sans écraser les valeurs déjà saisies (sauf les valeurs par défaut).
- Si le site demande une connexion, bloque l’accès ou ne fournit pas de description, copie le texte complet de l’annonce dans le champ de description puis clique **Analyser la description**.
- Vérifie tous les champs, puis clique **Enregistrer l’offre**. Rien n’est enregistré lors de l’analyse seule.

## Limites et sécurité

- L’analyse d’URL est une requête ponctuelle anonyme ; elle n’utilise ni cookie de navigateur ni session connectée. Elle ne contourne pas l’authentification, les paywalls ou les protections anti-bot. LinkedIn peut donc être inaccessible : dans ce cas, l’analyse de texte collé reste disponible.
- Les champs extraits sont des suggestions heuristiques. La détection de l’entreprise, de la localisation, du contrat ou du niveau peut échouer ou être ambiguë : vérifie-les avant enregistrement.
- L’API limite les URL aux protocoles HTTP/HTTPS, rejette les adresses locales/privées, contrôle les redirections et limite la durée et la taille de la réponse. La collecte de métadonnées doit rester limitée aux offres publiques que tu es autorisé à consulter.
- Aucune IA distante n’est appelée et aucun document n’est envoyé à un fournisseur tiers.
