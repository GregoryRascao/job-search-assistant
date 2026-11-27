# CareerPilot — Recherches enregistrées et actualisation périodique v1

## Objectif

Conserver les critères de recherche Forem et détecter les nouvelles annonces sans devoir relancer manuellement chaque recherche.

## Fonctionnalités

- Enregistrer la recherche Forem courante : nom, mots-clés complémentaires, zone, profils sélectionnés et fréquence.
- Fréquences disponibles : 6 h, 12 h, 24 h, 48 h ou 72 h.
- Lancer immédiatement une première recherche, puis actualiser les recherches actives aux échéances prévues.
- Contrôler les échéances toutes les 60 secondes lorsque l’API locale est lancée ; au démarrage, relancer les recherches actives qui auraient dû s’exécuter pendant que la machine était éteinte.
- Enregistrer les résultats détectés dans des tables SQLite dédiées, distinctes de la bibliothèque d’offres.
- Compter les nouvelles offres non encore examinées et afficher un badge dans le bouton « Chercher sur Le Forem ».
- Consulter les résultats enregistrés, ouvrir la fiche source, marquer les résultats comme examinés et importer une sélection dans CareerPilot.
- Mettre une recherche en pause, la reprendre, l’actualiser à la demande ou supprimer son historique.
- Les offres ne sont jamais importées automatiquement dans la bibliothèque : une sélection explicite reste nécessaire.
- Le dédoublonnage réutilise les URL canoniques et vérifie également les offres déjà présentes dans la bibliothèque.

## Comportement de l’actualisation

Le planificateur tourne dans le processus NestJS local. Le PC et le backend CareerPilot doivent donc rester allumés pour effectuer les recherches à l’heure prévue. Si le PC est éteint, les recherches actives en retard sont rattrapées après le prochain démarrage de l’API.

Les résultats sont stockés dans `saved_search_results`. Ils ne deviennent des offres de la bibliothèque qu’après l’action « Importer la sélection ». La suppression d’une recherche supprime ses résultats et son historique, mais ne supprime pas les offres précédemment importées.

La source Forem Open Data peut ne contenir qu’un titre, un résumé ou des métadonnées. Le score reste un pré-classement et la fiche d’origine doit être vérifiée.

## Installation

1. Arrêter CareerPilot avec `Ctrl+C`.
2. Extraire l’archive du patch à la racine du dépôt `job-search-assistant`, en conservant l’arborescence et en remplaçant les fichiers indiqués.
3. Exécuter à la racine :

```bash
npm test
npm run build
```

4. Si les tests et le build réussissent :

```bash
npm run dev
```

Aucune nouvelle dépendance ni modification du `package.json` n’est requise. La création des trois tables et de leurs index est additive et se fait au démarrage ; aucune migration manuelle n’est nécessaire. Les tables existantes d’offres et de candidatures ne sont pas supprimées.

## Test manuel conseillé

1. Ouvrir « Chercher des offres sur Le Forem ».
2. Choisir les profils, la zone et éventuellement des mots-clés supplémentaires.
3. Choisir une fréquence et cliquer « Enregistrer et lancer ».
4. Vérifier que la recherche apparaît dans « Mes recherches enregistrées » avec son dernier passage et sa prochaine actualisation.
5. Cliquer « Voir les offres », sélectionner une annonce non importée, puis l’importer.
6. Vérifier que le badge des nouvelles offres baisse après l’import ou après « Marquer tout comme examiné ».
7. Mettre la recherche en pause et vérifier que son état change. La reprendre pour réactiver la planification.
8. Redémarrer CareerPilot et vérifier que les recherches dont l’échéance est passée sont relancées.

## Fichiers fournis

- `apps/api/src/database/database.service.ts` — tables SQLite additives.
- `apps/api/src/app.module.ts` — enregistrement du contrôleur et du planificateur.
- `apps/api/src/jobs/saved-searches.dto.ts` — validation des paramètres.
- `apps/api/src/jobs/saved-searches.controller.ts` — API REST.
- `apps/api/src/jobs/saved-searches.service.ts` — persistance, actualisation et planificateur.
- `apps/api/src/jobs/saved-searches.service.spec.ts` — tests des échéances.
- `apps/web/src/api.ts` — appels API.
- `apps/web/src/App.tsx` et `apps/web/src/styles.css` — interface.

## Limites

- Cette version ne crée pas de service Windows ni de tâche planifiée système : le planificateur dépend du backend local en cours d’exécution.
- Les recherches automatiques utilisent le connecteur Forem existant et les profils actuels (backend Node.js/TypeScript, fullstack et Java junior/stage). Le profil DevOps junior reste hors périmètre de cette itération.
- Les offres nouvelles restent à examiner par l’utilisateur avant import et candidature.
