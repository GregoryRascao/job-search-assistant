# Règles de fiabilité de l'analyse

## Statuts d'exigence
- `supported`: une preuve liée au profil est présente.
- `partial`: preuve transférable, formation ou correspondance incomplète.
- `not_documented`: pas de preuve explicite dans les données actuelles.
- `review`: critère qui exige une décision humaine (ex. équivalence d'un diplôme, comportement à illustrer).
- `gap`: les périodes datées visibles semblent ne pas atteindre un seuil chiffré. L'écart reste « apparent » jusqu'à vérification de l'exhaustivité du profil.

## Durées
Les dates `YYYY-MM` sont converties en intervalles mensuels. Les intervalles qui se chevauchent sont fusionnés avant le calcul pour éviter le double comptage. Les rôles backend sont identifiés à partir du titre, du focus, des technologies et des responsabilités déjà stockés.

## Confiance
La confiance mesure la qualité des éléments disponibles pour évaluer le match. Elle n'est pas une probabilité de réussite. Les données de l'annonce, l'état des critères et la qualité des preuves liées aux exigences obligatoires entrent dans le calcul. Un score d'adéquation élevé ne doit pas automatiquement produire une confiance élevée.
