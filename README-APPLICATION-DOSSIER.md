# CareerPilot — dossier de candidature personnalisé (v1)

Cette mise à jour ajoute une analyse détaillée par offre et améliore le scoring à partir des critères « Must-have » explicitement présents dans la description.

## Fonctionnalités

- Dossier par candidature : synthèse de correspondance, compétences étayées par expérience professionnelle, compétences en formation/pratique limitée/à vérifier, exigences analysées, expériences à valoriser, points à contrôler, recommandations CV et lettre modifiable.
- Détection des sections « Must-have », « Nice-to-have », responsabilités et stack/technologies.
- Le score donne plus de poids aux exigences obligatoires explicites de l’annonce, et la confiance baisse quand des exigences restent insuffisamment documentées.
- La lettre est générée par des règles locales, sans appel à un modèle d’IA externe. Elle n’affirme pas une expérience professionnelle Ruby/Python/Go lorsque le profil ne la documente pas.
- Le contenu du dossier est conservé avec la candidature, dans SQLite.
- Migration SQLite additive de la colonne `application_analysis`; les offres et candidatures existantes ne sont pas supprimées.

## Installation

1. Arrêter CareerPilot (`Ctrl+C`).
2. Extraire cette archive à la racine du dépôt existant, en conservant les chemins et en remplaçant les fichiers concernés.
3. Depuis la racine du projet, exécuter :

   ```bash
   npm test
   npm run build
   ```

4. Si les tests et le build réussissent, relancer :

   ```bash
   npm run dev
   ```

Aucune nouvelle dépendance n’est ajoutée. Conserver les versions de dépendances déjà utilisées dans le projet, notamment la version de `better-sqlite3` réparée précédemment.

## Utilisation

1. Dans « Offres d’emploi », sélectionne une annonce dont la description complète est renseignée.
2. Clique sur « Préparer candidature ».
3. Le dossier affiche le score, le niveau de confiance, les forces, les éléments à confirmer, les exigences détectées et les expériences à valoriser.
4. Relis et modifie la lettre et les recommandations CV ; sauvegarde ensuite le dossier.

Les scores et statuts sont des heuristiques explicables, pas une décision automatique. « Non documenté » signifie que l’information actuelle du profil ne suffit pas à confirmer le critère ; cela ne signifie pas nécessairement que la compétence est absente. Les exigences détectées depuis le texte doivent être vérifiées manuellement, en particulier lorsqu’une annonce est mal structurée.

## Tests et vérifications

Les tests ajoutés couvrent la distinction entre expérience professionnelle, formation et compétences non documentées, la détection des sections « Must-have »/« Nice-to-have » et la génération d’une lettre en anglais fondée sur les informations du profil.

Dans l’environnement de préparation, les fichiers TypeScript/TSX modifiés ont passé une vérification de syntaxe ; les modules de scoring et d’analyse ont également passé une compilation TypeScript ciblée et un smoke test sur un exemple d’annonce AppTweak. Le jeu de tests Jest et le build complet doivent être exécutés localement après application du patch, car les dépendances de l’environnement de préparation ne sont pas installées.
