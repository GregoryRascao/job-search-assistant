# CareerPilot — Import de flux RSS / Atom public v1

## Objectif

Ajouter une première source semi-automatique de collecte d'offres à CareerPilot. L'utilisateur peut fournir l'URL HTTPS publique d'un flux RSS/Atom, prévisualiser les annonces reconnues, sélectionner celles qui l'intéressent et les importer dans la base locale. Les doublons passent par le mécanisme de canonicalisation existant.

## Ce que cette version fait

- Lit les flux RSS 2.0 et Atom publics à la demande.
- Suit au maximum 3 redirections HTTPS.
- Limite la réponse à 2 Mo, la durée d'une requête à 12 secondes et l'aperçu à 50 annonces.
- Refuse les URL en HTTP, les hôtes locaux/privés et les redirections vers HTTP.
- Parse titre, lien, extrait/description, identifiant du flux et date de publication quand disponibles.
- Réutilise les règles de détection déjà présentes pour tenter d'inférer entreprise, localisation, mode de travail, contrat et niveau.
- Affiche un aperçu et laisse l'utilisateur sélectionner les offres avant import.
- Ne requiert aucune dépendance supplémentaire ni migration SQLite.

## Limites connues

- L'import est **déclenché manuellement** : cette version ne conserve pas de liste de flux et ne lance pas de collecte périodique en arrière-plan.
- Les flux contiennent souvent un court extrait et pas la description complète. Vérifier la fiche, ouvrir l'annonce et copier la description si l'analyse exige davantage de contexte.
- Un site peut ne pas publier de flux RSS/Atom ou publier un flux qui ne contient pas d'offres. Le flux doit être public et accessible en HTTPS.
- Ce mécanisme ne scrappe pas LinkedIn/Indeed et ne contourne aucun contrôle d'accès. Pour ces plateformes, continuer à utiliser les descriptions copiées ou des exports/alertes dans des formats autorisés.
- L'aperçu n'enregistre rien ; l'import définitif réutilise l'endpoint `/api/jobs/import` et la déduplication en place.

## Fichiers inclus

- `apps/api/src/jobs/job-feed.service.ts` (nouveau)
- `apps/api/src/jobs/job-feed.service.spec.ts` (nouveau)
- `apps/api/src/jobs/jobs.dto.ts`
- `apps/api/src/jobs/jobs.controller.ts`
- `apps/api/src/app.module.ts`
- `apps/web/src/api.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/styles.css`

## Installation et validation

1. Arrêter CareerPilot avec `Ctrl+C`.
2. Extraire l'archive à la racine du dépôt existant en conservant l'arborescence et en remplaçant les fichiers inclus.
3. Depuis la racine du dépôt :

```bash
npm test
npm run build
```

4. Si les deux commandes passent :

```bash
npm run dev
```

Aucune migration de base ne doit être exécutée.

## Utilisation

1. Dans **Offres d'emploi**, cliquer sur **Flux RSS/Atom**.
2. Coller l'URL HTTPS d'un flux public, puis **Analyser le flux**.
3. Vérifier les annonces, désélectionner ce qui n'est pas pertinent et cliquer sur **Importer la sélection**.
4. Les doublons sont comptabilisés par l'endpoint d'import existant. Les fiches importées peuvent être révisées et enrichies avant de préparer une candidature.
