# CareerPilot — Classement et détection de doublons du Forem (v1)

## Fonctionnalités

- Classe chaque résultat selon le profil de recherche actif : backend Node.js/TypeScript, fullstack, ou Java junior/stage.
- Ajoute un score de pertinence préliminaire, un libellé explicite et quelques raisons compréhensibles.
- Trie les annonces par pertinence puis par date de publication.
- Marque les doublons probables dans les résultats (même intitulé, employeur et première localité normalisés).
- Signale les offres qui semblent déjà présentes dans la base CareerPilot (URL canonique ou même intitulé/employeur/localité).
- Pré-sélectionne uniquement les annonces avec une pertinence d'au moins 40/100, qui ne sont ni probablement dupliquées ni déjà importées. Les résultats restent sélectionnables manuellement ; « Tout sélectionner » demeure disponible.

## Installation

1. Arrêter CareerPilot avec `Ctrl+C`.
2. Extraire cette archive à la racine du dépôt existant `job-search-assistant`, en conservant l'arborescence et en remplaçant les six fichiers inclus.
3. À la racine du projet, exécuter :

```bash
npm test
npm run build
```

4. Si les deux commandes réussissent :

```bash
npm run dev
```

Aucune migration SQLite et aucune nouvelle dépendance ne sont nécessaires. Les offres et dossiers déjà enregistrés ne sont pas modifiés.

## Limites connues

- Le score est un classement de recherche basé sur les champs présents dans Open Data du Forem (souvent titre et résumé), pas le score complet de dossier de candidature.
- « Doublon probable » est heuristique : deux postes légitimes peuvent partager titre, employeur et lieu. L'étiquette demande de vérifier, elle ne supprime pas l'annonce.
- « Déjà importée » est détecté sur l'URL ou le trio intitulé/employeur/localité normalisé. Le marquage ne supprime rien.
- La sélection par défaut laisse les offres sous 40/100, les doublons probables et les offres déjà importées non sélectionnés, mais l'utilisateur peut choisir « Tout sélectionner » puis réviser sa sélection.
