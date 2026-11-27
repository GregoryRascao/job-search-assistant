# CareerPilot — Recherche Forem multi-profils v1

## Objectif

Améliorer la recherche Forem en lançant une recherche ciblée pour chacun des trois profils existants, en fusionnant les résultats, en les dédoublonnant et en rendant explicites les offres dont la description n'est pas présente dans le jeu de données.

Les profils pris en charge dans cette version restent :
- Développeur backend Node.js / TypeScript
- Développeur fullstack TypeScript / React / Node.js
- Développeur Java junior / trainee / stage

Le profil DevOps junior n'est pas ajouté dans cette itération, conformément à la feuille de route convenue.

## Fonctionnalités

- Sélection de un, deux ou trois profils dans la fenêtre de recherche Forem. Par défaut, les trois profils actuels sont sélectionnés.
- Requête de recherche distincte par profil : des intitulés et technologies ciblés sont ajoutés automatiquement.
- Champ de mots-clés complémentaires facultatif. Jusqu'à deux termes sont ajoutés à chaque recherche pour conserver des requêtes ciblées.
- Fusion des résultats retournés par les différentes requêtes, avec priorité à la version contenant la description la plus riche lorsque l'URL canonique est identique.
- Calcul d'un score pour chaque profil sélectionné ; chaque annonce indique son profil de meilleure correspondance ainsi que les scores par profil.
- Sélection équilibrée des résultats avant la limite finale, pour éviter qu'une seule recherche trop large ne masque les annonces provenant des autres profils.
- Détection améliorée des doublons probables, notamment lorsque le titre inclut le nom de l'employeur ou un suffixe de type `(H/F/X)`.
- Les offres sans description ne sont pas écartées : elles portent un indicateur de qualité des données et un avertissement est conservé lors de leur import.
- Si l'une des recherches du Forem échoue, les résultats des recherches réussies restent utilisables ; un avertissement indique qu'une partie des profils n'a pas pu être recherchée.

## Installation

1. Arrêter CareerPilot avec `Ctrl+C`.
2. Extraire cette archive à la racine du dépôt existant `job-search-assistant`, en conservant l'arborescence et en remplaçant les fichiers correspondants.
3. À la racine du projet, exécuter :

```bash
npm test
npm run build
```

4. Si les deux commandes réussissent :

```bash
npm run dev
```

Aucune nouvelle dépendance ni migration SQLite n'est nécessaire. Les offres et dossiers de candidature existants sont conservés.

## Test manuel conseillé

1. Ouvrir `Chercher des offres sur Le Forem`.
2. Garder les trois profils sélectionnés et laisser les mots-clés complémentaires vides pour le premier test.
3. Choisir Bruxelles et périphérie, puis lancer la recherche.
4. Vérifier que la notification indique le nombre de résultats par profil et que les annonces affichent le profil correspondant le mieux.
5. Vérifier qu'une annonce sans description complète reste visible avec un avertissement.
6. Importer une annonce pertinente et vérifier que l'avertissement de description manquante est conservé dans la description importée.
7. Vérifier que des annonces similaires sont signalées comme doublons probables et restent sélectionnables manuellement.

## Limites

- Le jeu Open Data du Forem ne fournit pas toujours la description complète et peut ne pas couvrir toutes les annonces.
- Le score de recherche est une pré-sélection sur les métadonnées disponibles ; il ne remplace pas l'analyse détaillée d'une annonce complète.
- La détection de doublons reste heuristique et ne supprime aucune annonce.
- Les mots-clés complémentaires sont ajoutés comme alternatives (OR) et élargissent la recherche ; ce ne sont pas des filtres stricts.
- Cette version ne lance pas encore de recherche planifiée en arrière-plan.
