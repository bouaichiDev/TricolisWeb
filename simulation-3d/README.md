# Tricolis — Simulateur 3D de la chaîne logistique

Démonstration 3D interactive du cycle de vie d’un colis dans Tricolis V2 :
**donneur d’ordre → enlèvement → transport → dépôt → réception → palette →
emplacement → préparation → chargement → départ → livraison → destinataire**,
plus dix scénarios alternatifs.

> **Module autonome, données fictives.** Le simulateur ne parle à aucune API et
> n’écrit dans aucune table : toutes les données viennent de `src/sim/data`,
> rejouées par un moteur local. Un test vérifie l’absence de tout appel réseau.

![Happy Flow — réception](docs/screenshots/happy-08.png)

## Lancer le simulateur

Prérequis : Node 22, npm 11.

```bash
cd simulation-3d
npm install
npm run dev          # http://localhost:5190
```

Un scénario peut être ouvert directement : `http://localhost:5190/#/transfer`.

| Commande | Rôle |
| --- | --- |
| `npm run build` | build de production (`dist/`) |
| `npm test` | tests unitaires (Vitest) |
| `npm run test:e2e` | parcours navigateur (Playwright, desktop + tablette) |
| `npm run screenshots` | régénère `docs/screenshots/` |
| `npm run typecheck` / `npm run lint` | TypeScript strict / oxlint |

Sous Windows, lancez Vitest et Playwright depuis PowerShell (`C:\…`) : un
chemin `c:\…` en minuscule fait charger Vitest deux fois.

## Utilisation

- **Panneau gauche** : les 11 scénarios.
- **Scène 3D** : rotation (clic gauche), déplacement (clic droit), zoom
  (molette). Cliquer un colis, une palette ou un véhicule l’affiche dans
  l’inspecteur. « Caméra auto » cadre chaque étape et suit les véhicules en
  trajet ; « Vue d’ensemble » recadre tout.
- **Carte d’étape** (en haut à gauche) : qui agit, quand, ce qui se passe,
  document associé (commande, tournée, étiquette ZPL, photo, décision,
  signature, chronomètre, encaissement…) et « ce qui change ».
- **Terminal mobile** (en bas à droite) : l’écran de l’appli **Tricolis
  Dépôt** (magasinier) ou **Tricolis Chauffeur** utilisé pendant l’étape —
  scan avec compteur, chargement, itinéraire, preuve de livraison,
  prestation chronométrée, encaissement, constat, retrait. Pour une étape de
  bureau, un rappel indique qu’elle se fait dans l’application web.
- **Inspecteur** (droite) : référence, type, client, destinataire, commande,
  localisation, statuts, services, dernier événement, historique.
- **Timeline** : lecture/pause, étape précédente/suivante, recommencer,
  vitesse ×1/×2/×4, clic sur une étape. Clavier : `Espace`, `←`, `→`, `Début`.
- **Récapitulatif** en fin de scénario : état final et timeline du colis.

## Scénarios

| Code | Scénario | Étapes |
| --- | --- | --- |
| HF | Happy Flow — livraison réussie | 20 |
| A | Code-barres inconnu (alias + étiquette ZPL) | 7 |
| B | Colis non déclaré (colis provisoire `TRC-P-…`) | 7 |
| C | Colis endommagé (photo, anomalie, réclamation, décision) | 7 |
| D | Colis manquant à la réception (écart, réception partielle) | 5 |
| E | Transfert entre dépôts (Lyon-Est → Grenoble) | 8 |
| F | Livraison échouée (motif, retour, nouvelle tentative) | 9 |
| G | Retour au dépôt (refus, déchargement, zone retours) | 6 |
| H | Retrait client au dépôt (mandataire, preuve sans arrêt) | 5 |
| I | Inventaire avec écart (validation sans effet sur le stock) | 6 |
| J | Livraison avec prestations (montage chronométré, encaissement) | 8 |

## Architecture

```
src/
  sim/                 moteur, sans dépendance 3D (testable seul)
    data/              jeu de données FICTIF (clients, commandes, colis, véhicules)
    model/             types de l’état simulé, phases et transitions autorisées
    layout/            plan : lieux, emplacements, routes, trajectoires véhicules
    engine/            opérations, rejeu, lecture, placements, invariants
    scenarios/         un fichier (ou dossier) par scénario
  scene/               rendu React Three Fiber
    env/               décor : sol, routes, bâtiments, quais, rayonnages, bureau
    objects/           colis, palettes, véhicules, chariot, personnages
    labels/            étiquettes DOM projetées (une seule couche, sans <Html>)
  ui/                  panneaux : scénarios, carte d’étape, inspecteur,
                       timeline, terminal mobile, récapitulatif
  app/                 assemblage et état de l’application
```

- **Un scénario est une suite d’étapes** ; chaque étape porte des opérations
  pures (`move`, `phase`, `drive`, `status`, `track`…).
- **Rejeu** (`engine/timeline.ts`) : l’état après l’étape *n* est obtenu en
  appliquant les étapes 0..n à une copie de l’état initial. Les états sont
  figés : revenir en arrière relit un état calculé, rien n’est « défait ».
- **Lecture** (`engine/playback.ts`) : réducteur pur (lecture, pause, étape,
  vitesse, saut) ; une boucle `requestAnimationFrame` l’alimente.
- **Placements** (`engine/positions.ts`, `carryPath.ts`) : à l’instant *t*,
  chaque objet est interpolé entre l’état avant et l’état après le long d’une
  trajectoire de manutention (sortie par les portes arrière d’un véhicule,
  approche du rayonnage par l’allée, palette au chariot élévateur). Un objet
  n’a qu’une localisation : il ne peut pas être à deux endroits.

## Cohérence métier

Le modèle simulé reprend le backend (`app/Modules/*`) :

- le cycle de vie réel du colis est la ligne `order_service_packages.status`
  (`pending → prepared → loaded → delivered`, et `missing`, `damaged`,
  `refused`, `not_delivered`, `unloaded`, `returned`) ; la « phase » affichée
  en est une lecture, montrée à côté des statuts réels ;
- la réception porte `presence` (expected/received/missing) et `condition`
  (unknown/intact/damaged/refused) ; une réception est créée par l’import,
  jamais par un scan ;
- donneur d’ordre ≠ destinataire (adresse et contacts du service), commande ≠
  colis, colis ≠ palette (`PAL-…`, sans commande, colis de plusieurs commandes) ;
- préparé ≠ chargé ≠ départ (`tour.depart` passe la tournée « en cours ») ;
- transfert `TRF-…` : preparing → shipped, réception attendue créée à
  destination, « reçu » déduit des réceptions clôturées ;
- inventaire `INV-…` : la validation **ne modifie pas** le stock ;
- encaissement déclaré par le chauffeur, validé séparément par le back-office ;
- le Happy Flow passe par un dépôt, mais une commande peut être livrée en direct.

Les références `TRC-PKG-…` sont des références de démonstration ; le backend
ne génère des codes `TRC-` que pour les colis provisoires (`TRC-P-…`).

## Tests

- **Unitaires (117)** : chargement des 11 scénarios, invariants physiques à
  chaque étape (une case par objet, statut compatible avec la localisation,
  références existantes, colis manquant jamais présent), transitions de statut
  autorisées, retour arrière, lecture et vitesses, trajectoires, absence de
  doublons visuels, coût de calcul d’une image (< 1 ms), terminal mobile,
  absence d’appel réseau, fichiers ≤ 200 lignes.
- **Navigateur (16)** : chargement sans erreur console, navigation, vitesses,
  récapitulatif, cohérence des statuts et localisations (y compris en arrière),
  clic réel dans le canevas, palette/véhicule/document, absence de requête
  d’écriture ou externe, cadence d’animation, terminaux mobiles, tablette
  paysage et portrait.

Playwright tourne en rendu WebGL logiciel (SwiftShader) : ~10 images/s sans
GPU ; avec une carte graphique, la scène tourne à la fréquence de l’écran.
