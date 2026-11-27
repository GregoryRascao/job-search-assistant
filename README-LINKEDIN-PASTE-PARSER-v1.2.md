# CareerPilot — amélioration du parsing des descriptions copiées (v1.2)

Ce patch améliore le parcours de secours lorsqu'une page, notamment LinkedIn, ne fournit pas sa description complète à l'analyse automatique de l'URL.

## Fichiers à remplacer

- `apps/api/src/jobs/job-preview.service.ts`
- `apps/api/src/jobs/job-preview.service.spec.ts`

Copie les deux fichiers en conservant leur arborescence, puis remplace les versions existantes dans ton projet.

## Utilisation

1. Dans Ajouter une offre, colle l'URL LinkedIn et clique sur **Analyser l'annonce**.
2. Sur LinkedIn, copie le texte de l'annonce visible, y compris le titre, l'entreprise et la partie « À propos de l'offre d'emploi ».
3. Remplace le texte court de la zone **Description complète de l'annonce** par ce texte copié.
4. Clique sur **Analyser la description**.
5. Vérifie les champs préremplis avant d'enregistrer.

Le parseur reconnaît désormais mieux les titres, les lignes d'entreprise autour de l'intitulé, la localisation, le mode hybride, le temps plein et le corps de l'annonce dans un texte copié avec liens/gras de type Markdown. Les dates relatives comme « il y a 18 heures » ne sont pas converties en date exacte : cela évite de fabriquer une date de publication.

## Limite LinkedIn

L'analyse URL côté API ne réutilise pas la session ouverte dans ton navigateur. LinkedIn peut donc ne renvoyer que des métadonnées publiques courtes au serveur. Ce correctif n'essaie pas de contourner une connexion ni les protections de la plateforme : la description complète doit être collée manuellement si elle n'est pas publiée dans les métadonnées accessibles.

## Tests

Depuis la racine du projet :

```bash
npm test
npm run build
```
