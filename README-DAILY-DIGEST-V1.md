# CareerPilot — Résumé quotidien et notifications locales v1

## Objectif

Présenter un résumé agrégé des nouvelles offres collectées par les recherches Forem enregistrées, avec dédoublonnage inter-recherches et notification de bureau facultative.

## Fonctionnalités

- `GET /api/saved-searches/digest` agrège les offres non examinées des recherches enregistrées.
- Les offres sont dédoublonnées entre recherches par URL canonique ; le meilleur score disponible est conservé.
- Le résumé distingue les scores forts (>= 65), moyens (40–64), faibles (< 40) et inconnus.
- Les offres avec score >= 40 peuvent déclencher une notification navigateur, après consentement explicite.
- Une action permet de marquer globalement les nouvelles offres comme examinées.
- L’interface actualise le résumé après le rattrapage de démarrage puis toutes les 30 secondes tant que l’application reste ouverte.

## Comportement avec un PC éteint la nuit

Le planificateur existant continue de tourner uniquement dans l’API locale. Si le PC est éteint à l’heure prévue, aucune recherche ni notification ne peut être exécutée pendant l’arrêt. Au prochain démarrage de CareerPilot, le backend relance une fois chaque recherche active arrivée à échéance (rattrapage sur l’état actuel du marché ; les exécutions manquées ne sont pas rejouées une par une). L’interface actualise le résumé après le délai de démarrage du planificateur.

Les notifications proposées sont des notifications navigateur locales : elles apparaissent si le navigateur et l’onglet CareerPilot sont ouverts et si l’utilisateur a autorisé les notifications. Elles ne sont pas envoyées pendant que le PC est éteint, et il n’y a pas d’envoi e-mail ni de push cloud dans cette version. Pour recevoir une alerte lorsque le PC est complètement éteint, il faudra plus tard héberger le planificateur et un service de notification externe.

## Installation

1. Arrêter CareerPilot avec `Ctrl+C`.
2. Extraire le ZIP à la racine du dépôt `job-search-assistant`, en conservant l’arborescence et en remplaçant les fichiers présents.
3. Depuis la racine, exécuter :

```bash
npm test
npm run build
```

4. Si les deux commandes réussissent :

```bash
npm run dev
```

Aucune nouvelle dépendance ni migration SQLite n’est requise. Les tables existantes `saved_searches`, `saved_search_runs` et `saved_search_results` sont réutilisées. Les offres et dossiers de candidature existants ne sont pas modifiés.

## Test manuel

1. Démarrer CareerPilot avec au moins une recherche enregistrée.
2. Dans « Chercher des offres sur Le Forem », ouvrir le résumé des nouvelles offres.
3. Vérifier les compteurs et les annonces listées. Un même lien présent dans plusieurs recherches ne doit apparaître qu’une fois dans le digest.
4. Autoriser les notifications via « Activer les notifications » si souhaité. Les notifications concernent les offres avec un score préliminaire >= 40.
5. Cliquer « Tout marquer comme examiné » et vérifier que le résumé retombe à zéro.
6. Pour tester le rattrapage après arrêt : laisser une recherche active arriver à échéance pendant que le PC est éteint, rallumer le PC, démarrer CareerPilot et vérifier que le résumé est recalculé après le démarrage du backend.

## Fichiers inclus

- `apps/api/src/jobs/saved-searches.service.ts` — agrégation et dédoublonnage du digest.
- `apps/api/src/jobs/saved-searches.controller.ts` — endpoints digest.
- `apps/api/src/jobs/saved-searches.service.spec.ts` — tests de dédoublonnage et de notifications éligibles.
- `apps/web/src/api.ts` — nouveaux appels API.
- `apps/web/src/App.tsx` — résumé, demande d’autorisation et notification navigateur.
- `apps/web/src/styles.css` — présentation du résumé.

## Limites

- Pas d’e-mail, de SMS, de service worker push ni d’hébergement distant.
- Le badge et le résumé sont basés sur les offres Forem non examinées, pas sur la couverture de toutes les plateformes d’emploi.
- Le seuil de notification (score préliminaire >= 40) est heuristique et pourra être ajusté après observation des résultats réels.
