# CareerPilot — Recherche intégrée Le Forem Open Data v1

## Objectif

Remplacer la recherche manuelle d'un flux RSS par une recherche d'offres belge préconfigurée, directement depuis la page « Offres d'emploi ».

Le backend utilise l'API Explore v2.1 publique du jeu de données `offres-d-emploi-forem` sur ODWB. Le Forem indique que ces données sont gratuites et mises à jour en temps réel. Le jeu de données expose notamment le titre, l'employeur, le lieu, le contrat, le régime de travail, l'expérience requise, les études, la source, l'URL et les dates de diffusion.

## Fonctionnalités

- Bouton « Chercher sur Le Forem » dans le tableau de bord.
- Requêtes préremplies en fonction du profil CareerPilot actif (backend Node.js, fullstack, Java junior), modifiables avant recherche.
- Mots-clés séparés par virgules, traités comme des alternatives.
- Zones : Bruxelles et périphérie (Bruxelles, Brabant wallon, Brabant flamand), Wallonie ou Belgique entière.
- Résultats prévisualisés ; aucune offre n'est sauvegardée tant que l'utilisateur n'a pas sélectionné et confirmé l'import.
- Liens vers la fiche originale du Forem, détection des doublons via l'import existant.
- Filtrage des annonces expirées lorsque la date de fin de diffusion est fournie.
- Pas de clé API requise, pas de nouvelle dépendance et pas de migration SQLite.

## Limites connues

- Le jeu Open Data est un résumé des offres publiées/diffusées par Le Forem, y compris certaines offres de partenaires ; il ne remplace pas LinkedIn, Indeed ni tous les sites d'emploi.
- Les descriptions complètes ne sont pas systématiquement présentes. Les résultats conservent un lien de la fiche officielle pour consulter les détails et compléter manuellement les informations.
- La recherche est déclenchée manuellement. Il n'y a pas encore de synchronisation quotidienne en arrière-plan.
- L'intégration requiert une connexion Internet depuis l'ordinateur où tourne le backend.

## Fichiers du patch

- `apps/api/src/jobs/job-forem.service.ts` — client API, construction de requête, conversion du schéma Forem, filtrage des dates expirées.
- `apps/api/src/jobs/job-forem.service.spec.ts` — tests unitaires sans appels réseau.
- `apps/api/src/jobs/jobs.dto.ts` — DTO de recherche.
- `apps/api/src/jobs/jobs.controller.ts` et `apps/api/src/app.module.ts` — endpoint NestJS et provider.
- `apps/web/src/api.ts` — client frontend.
- `apps/web/src/App.tsx` et `apps/web/src/styles.css` — modal de recherche et prévisualisation des résultats.

## Installation

1. Arrêter CareerPilot (`Ctrl+C`).
2. Extraire ce patch à la racine du projet existant en conservant les chemins, et accepter le remplacement des fichiers inclus.
3. Depuis la racine :

```bash
npm test
npm run build
```

4. Si tout passe :

```bash
npm run dev
```

## Utilisation

1. Dans « Offres d'emploi », cliquer sur **Chercher sur Le Forem**.
2. Choisir/adapter les mots-clés et la zone géographique.
3. Cliquer sur **Rechercher les offres**.
4. Ouvrir les annonces pertinentes pour vérifier leur description complète, cocher les offres voulues, puis cliquer sur **Importer la sélection**.
5. CareerPilot importera les offres choisies, en évitant les doublons déjà connus.
