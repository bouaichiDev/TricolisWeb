# Tricolis Mobile — direction artistique

Méthode : skill `frontend-design` (lu dans `claude-plugins-official`, le plugin n'est pas activé dans cet environnement ; ses instructions sont suivies telles quelles). Validation : captures réelles sur émulateur, le rendu prime sur les tests.

## Sujet et public
Un chauffeur debout près de son camion, d'une main, en plein soleil. Un agent de quai, douchette en main, qui enchaîne des centaines de colis dans un entrepôt sombre. Leur travail principal : savoir **quoi faire maintenant** et lire **un code colis** en une seconde. Ce n'est ni une appli grand public ni un tableau de bord SaaS.

## Le parti pris : le quai et la facette
Le logo Tricolis est un colis déplié en plans isométriques, anthracite et blanc. Tout en vient.

- **Une seule audace : la coupe.** L'écran se partage entre une **plaque anthracite** et une **zone claire**, séparées par une coupe en biais à l'angle exact d'une facette du logo. Sur le login, elle structure tout l'écran ; sur les écrans racines, elle ferme l'en-tête. Rien d'autre n'est décoratif.
- **Le manifeste plutôt que la carte.** Une liste de colis est une feuille de route : lignes denses sur une même surface, séparées par un filet, code en grand. Pas de pile de cartes arrondies identiques. Une carte n'existe que pour un objet unique qui demande une action.
- **La route comme jauge.** La progression d'une tournée est une barre à segments, un par arrêt : on lit où on en est et ce qu'il reste, pas un pourcentage.

## Couleurs
| Nom | Valeur | Rôle |
|---|---|---|
| Anthracite | `#23282B` | la plaque, la couleur du logo |
| Encre | `#14181B` | texte principal |
| Bleu quai | `#114A86` | action principale |
| Bleu signal | `#6FB1F2` | action et état actif sur la plaque, thème sombre |
| Béton | `#E9ECEF` | fond clair, gris froid (ni crème, ni blanc pur) |
| Blanc | `#FFFFFF` | surface, logo sur plaque |

Sémantiques : succès `#067647` (réservé à « confirmé »), alerte `#8A5A00`, danger `#B42318`. Sombre : même plaque, fond `#14181B`.

## Typographie
**Barlow**, licence OFL. Dessinée d'après les plaques, panneaux routiers et lettrages de camions : c'est le vocabulaire du métier, et elle reste lisible en petit. Embarquée dans l'application, sans chargement réseau.
- **Barlow Semi Condensed** (SemiBold, Bold) : titres, chiffres, codes colis. Plus de caractères par ligne sur un petit écran.
- **Barlow** (Regular, Medium, SemiBold) : texte et libellés.
- Chiffres tabulaires pour les compteurs et les codes. Pas de capitales d'étiquette ni de surtitres.

## Composition
```
LOGIN                          ACCUEIL CHAUFFEUR
+--------------------+         +--------------------+
| ANTHRACITE         |         | ANTHRACITE         |
|  [logo]            |         | T-MOI     En cours |
|                    |         | ▮▮▮▯▯▯ arrêt 3 / 6 |
|  Votre tournée,    |         | 12 livrés  3 à bord|
|  votre quai.       |         |  [Continuer]       |
|               ___/ |         |               ___/ |
|        ___---      |         |        ___---      |
|---BLANC            |         |  Prochain arrêt    |
|  Adresse e-mail    |         |  Temps de travail  |
|  Mot de passe      |         |  Synchronisation   |
|  [ Se connecter ]  |         | [nav]  (Scan) [nav]|
+--------------------+         +--------------------+
```
Alignement à gauche, partout. Marge de page 20. Une seule action pleine par écran, en bas sous le pouce. Le reste en lignes ou en icônes.

## Revue contre les clichés
- Ai écarté le fond crème, le noir et acide, la mise en page journal, et le kit de cartes SaaS.
- `A · B` retiré : deux lignes, ou un seul fait.
- Pas de `→` dans les boutons, pas de monospace pour faire technique : les codes sont en Barlow Semi Condensed à chiffres tabulaires.
- Mouvement : un seul moment, à l'arrivée sur le login (le logo et la coupe). Le reste répond à un geste. Mouvement réduit respecté.

## Qualité minimale
Zones tactiles 48 pt, zones sûres, tailles de texte système, contrastes AA vérifiés, clair et sombre, 320 à 430 pt de large.
