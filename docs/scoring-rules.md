# Scoring initial

| Critère | Poids |
|---|---:|
| Intitulé / famille de poste | 20 |
| Compétences essentielles | 25 |
| Couverture des compétences reconnues dans l'annonce | 10 |
| Séniorité | 15 |
| Stack technique | 8 |
| Domaine et expérience transférable | 4 |
| Localisation et mode de travail | 6 |
| Type de contrat | 3 |
| Langues | 4 |
| Fraîcheur de l'annonce | 3 |
| Complétude de l'annonce | 2 |
| **Total** | **100** |

Chaque critère utilise l'état `matched`, `partial`, `missing` ou `unknown`. `matched = 1`, `partial = 0.5`, `missing = 0`; `unknown` est retiré du dénominateur pour que l'information absente ne soit pas considérée comme un échec. Le score est normalisé sur les poids évaluables. La confiance correspond au total des poids évaluables en pourcentage du poids global.

Seuils initiaux : 80+ priorité haute, 65–79 bonne correspondance, 50–64 à examiner, moins de 50 faible correspondance. Ces seuils sont des hypothèses de départ, non des probabilités d'embauche.

Le matching des intitulés, compétences, séniorité et domaines est heuristique et fondé sur des dictionnaires de synonymes. Il doit être évalué sur des annonces réelles et ajusté sans inventer des compétences ou des exigences absentes.
