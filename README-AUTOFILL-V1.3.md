# CareerPilot — import d'offre et préremplissage v1.3

## Objectif

Corrige le parcours d'import pour que l'analyse de la description collée remplace les valeurs partielles/stales extraites de l'URL, puis préremplisse autant de champs que le texte permet réellement d'identifier.

## Fichiers à remplacer

Depuis la racine de `job-search-assistant`, remplace ces fichiers par ceux de l'archive :

- `apps/web/src/App.tsx`
- `apps/api/src/jobs/job-preview.service.ts`
- `apps/api/src/jobs/job-preview.service.spec.ts`

L'`App.tsx` inclus conserve les boutons d'analyse URL/description et le dossier de candidature de la version précédente.

## Comportement corrigé

- L'analyse du texte collé devient prioritaire par rapport aux métadonnées incomplètes obtenues via URL : titre, entreprise, localisation, mode de travail, contrat, niveau, date (si explicite) et description peuvent être remplacés par les valeurs détectées dans le texte collé.
- Le message de résultat indique les champs effectivement mis à jour.
- Le parseur reconnaît plus de localisations belges (dont Wavre et les régions wallonne/flamande) et les intitulés LinkedIn aplatis tels que `Back-End Developer at Sunrise — Wavre, Walloon Region, Belgium`.
- Le niveau LinkedIn `Mid-Senior` est classé `medior` dans le modèle actuel. C'est une approximation explicite, à vérifier, pas une équivalence universelle.
- Une annonce nouvelle ne part plus avec une localisation Bruxelles et un contrat CDI supposés : ces champs commencent par « non précisé » et sont renseignés seulement lorsqu'ils sont détectés ou confirmés manuellement.
- Les dates relatives comme `il y a 18 heures` ne sont toujours pas converties en date exacte pour éviter d'inventer une date.
- Aucun contournement de connexion ou de restriction de LinkedIn n'est ajouté.

## Installation et vérification

Depuis la racine du projet :

```bash
npm test
npm run build
npm run dev
```

La modification d'un formulaire ne migre pas et ne supprime pas de données dans SQLite. Pour une offre déjà enregistrée, le nouveau parsing s'applique lors de la création/analyse suivante ; il ne modifie pas automatiquement les anciennes offres.

## Limitation

L'analyse de description est un parseur à règles, pas une IA générative. Elle remplit uniquement ce qu'elle sait détecter. Si la description copiée ne contient pas le nom d'entreprise, le mode de travail, le niveau ou la date, ces champs restent non précisés plutôt que d'être devinés.
