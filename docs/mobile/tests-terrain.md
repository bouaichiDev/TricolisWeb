# Application mobile — parcours Maestro et scénarios terrain

**Rien de ce document n'a été exécuté.** Aucun appareil n'était branché et Maestro n'était pas installé quand il a été écrit.
Les parcours n'ont passé qu'une validation statique (`mobile/src/sync/__tests__/maestroFlows.test.ts` : YAML, `testID`, textes), et
les gestes qu'ils enchaînent ont été envoyés à l'API (`tests/Feature/Mobile/Phase10/DemoMobileFlowsTest.php`) : cela prouve la cohérence
des fichiers et l'accord du serveur, pas le comportement de l'application. Cocher une case seulement après l'avoir vue sur un appareil.

## Préparer

```bash
php artisan migrate:fresh --seed --env=testing
php artisan db:seed --class=DemoMobileSeeder --env=testing
php artisan serve --env=testing --host=0.0.0.0
```

- Base neuve à chaque série : le semis ne défait pas ce qu'un parcours a fait. Jamais pendant une suite Pest sur la même base.
- Comptes : `depot.agent@demo.test` et `chauffeur@demo.test`, mot de passe `password`. Le semis est refusé en production.
- Build de développement (`npx expo run:android`) sur la **dernière** configuration native : `app.json` a changé. `EXPO_PUBLIC_API_URL` vers ce serveur.
- Tournées datées du jour du semis : semer le jour de l'essai.

## Parcours Maestro, dans l'ordre

| # | Fichier | Compte | Couvre | Dépend de |
|---|---|---|---|---|
| 1 | `login-and-sync.yaml` | agent | connexion, synchronisation, déconnexion | — |
| 2 | `depot-reception.yaml` | agent | constat B-1 abîmé, B-2 hors ligne | — |
| 3 | `depot-store.yaml` | agent | rangement en A-01 | 2 |
| 4 | `depot-prepare.yaml` | agent | préparation de T-JOUR, B-2 endommagé | 3 |
| 5 | `offline.yaml` | agent | relance sans réseau, constat O-1 conservé | — |
| 6 | `driver-breaks.yaml` | chauffeur | service, pause, attente, journée | — |
| 7 | `driver-loading.yaml` | chauffeur | chargement de T-MOI, M-2 pas prêt, départ partiel | — |
| 8 | `driver-delivery.yaml` | même session | arrêt 1 : M-1 livré, R-2 refusé, prestation, preuve | 7 |
| 9 | `driver-service.yaml` | même session | arrêt 2 : montage, article abîmé, réclamation | 8 |
| 10 | `driver-return.yaml` | même session | déchargement de R-2, M-3 reste, fin déclarée | 9 |
| 11 | `driver-complete.yaml` | même session | clôture avec motif, retour seul | 10 |
| 12 | `depot-return.yaml` | agent | confirmation de R-2, clôture, M-3 manquant | 10, 11 |
| 13 | `restitution.yaml` | chauffeur puis agent | X-1 restitué sans rouvrir T-REPRISE, confirmé au dépôt | — |

Lancer un fichier à la fois, dans cet ordre (`mobile/`) : on ne s'appuie pas sur l'ordre que Maestro donnerait à un dossier entier.

```bash
for flow in login-and-sync depot-reception depot-store depot-prepare offline driver-breaks driver-loading driver-delivery \
  driver-service driver-return driver-complete depot-return restitution; do
  maestro test "e2e/$flow.yaml" || break
done
```

À surveiller au premier passage, car jamais vu tourner :
- `setAirplaneMode`, `back` et `pressKey: Enter` : prévus pour Android ; les parcours ne sont pas portables tels quels sur iOS. Un échec laisse le mode avion actif : le couper avant de relancer.
- Boutons sous le pli de l'accueil chauffeur (`open-sync`, sous le temps de travail et les restitutions) : ajouter `scrollUntilVisible` si l'écran est petit.
- Signature : le `swipe` de `driver-delivery.yaml` suit des coordonnées d'écran, et une preuve sans trait est refusée.
- Clavier ouvert au-dessus d'un bouton de pied d'écran : `depart-open`, `return-submit-open`.

## Scénarios à la main

Noter pour chacun : appareil, version du système, build, date. **Rien n'est coché : tout est à exécuter.**

### 1. Mode avion pendant 8 h
1. Se connecter en chauffeur, synchroniser, charger la tournée.
2. Mode avion. Travailler 8 h réelles : arrêts, livraisons, preuves, pause.
3. Quitter le mode avion sans ouvrir l'application, puis l'ouvrir.

Attendu : tout est lisible et saisissable hors ligne ; aucun geste présenté comme confirmé ; à la reconnexion, tout part, dans l'ordre, sans doublon au back-office.
- [ ] Android  - [ ] iOS

### 2. Redémarrage brutal
1. Hors ligne, enregistrer un constat avec photo, puis une preuve signée.
2. Dès l'écran revenu, couper l'alimentation (appui long ou batterie), sans fermer l'application.
3. Rallumer, ouvrir, rétablir le réseau, synchroniser.

Attendu : les gestes affichés comme enregistrés sont là ; leurs photos sont lisibles et partent ; aucune copie en clair dans le cache après 10 minutes.
- [ ] Android  - [ ] iOS

### 3. Caméra
1. Refuser la permission, puis l'accorder depuis l'écran et depuis les réglages du système.
2. Scanner codes-barres et QR, de près, de loin, en faible lumière, carton froissé. Essayer la douchette si elle existe.
3. Prendre une photo de constat.

Attendu : refus expliqué sans plantage ; texte de permission iOS en français ; aucune demande de micro ni de stockage ; le scan remplit le geste attendu.
- [ ] Android  - [ ] iOS

### 4. Signature
1. Signer au doigt, effacer, signer de nouveau, enregistrer. Essayer une signature absente avec motif.
2. Tourner l'écran, recevoir un appel pendant la signature.
3. Vérifier l'image au back-office.

Attendu : l'image reçue est lisible et fidèle ; sans trait, le motif est exigé ; rien n'est perdu après l'appel.
- [ ] Android  - [ ] iOS

### 5. Photos en série
1. Hors ligne, prendre 5 photos sur chaque geste qui en accepte, sur une dizaine de gestes.
2. Rétablir le réseau, sur un réseau lent si possible.

Attendu : ni plantage ni blocage ; 2048 px et 10 Mo au plus ; un envoi coupé reprend ; une photo refusée ne retient que son geste.
- [ ] Android  - [ ] iOS

### 6. Disque plein
1. Remplir le téléphone jusqu'à moins de 30 Mo libres.
2. Prendre une photo, enregistrer une signature, scanner un colis.
3. Libérer de la place et recommencer.

Attendu : message clair, rien de présenté comme enregistré à tort, aucune donnée déjà saisie perdue, reprise normale ensuite.
- [ ] Android  - [ ] iOS

### 7. Changement de compte
1. Hors ligne, en chauffeur, enregistrer un geste. Se déconnecter, puis tenter de se connecter en agent de dépôt.
2. Revenir au chauffeur, synchroniser, puis repasser en agent.
3. Provoquer un refus, puis changer de compte : refuser, puis accepter l'effacement.

Attendu : aucune opération ne part sous une autre identité ; la connexion est bloquée tant qu'il reste de l'attente ; un refus ne s'efface jamais sans choix explicite ; les données du compte précédent ne sont plus visibles.
- [ ] Android  - [ ] iOS

### 8. Réaffectation et restitution
1. Le chauffeur A charge une tournée et part. Au back-office, réaffecter la tournée au chauffeur B.
2. A synchronise : la tournée sort de sa liste, ses colis apparaissent dans « Colis à restituer ».
3. A restitue un colis (hors ligne, puis en ligne). Le dépôt le confirme.
4. Deux appareils simultanément hors ligne : A décharge pendant que B charge le même colis ; rétablir les deux réseaux.

Attendu : A n'a jamais accès aux arrêts, adresses ou clients ; refus lisibles dans « À traiter » ; pas de double mouvement ; le colis finit rapproché.
- [ ] Android  - [ ] iOS

### 9. Tâche de fond
1. Enregistrer un geste hors ligne, fermer l'application (sans la tuer), rétablir le réseau, laisser le téléphone plusieurs heures.
2. Recommencer téléphone verrouillé, en économie de batterie, application tuée.

Attendu : l'opération part quand le système réveille l'application, **sans promesse de régularité** ; rien n'est perdu ni doublé ; à l'ouverture, tout part de toute façon.
- [ ] Android  - [ ] iOS

### 10. Changement d'heure et horloge fausse
1. Hors ligne, enregistrer des gestes autour d'un changement d'heure (ou le simuler en changeant le fuseau du téléphone).
2. Avancer puis reculer l'horloge du téléphone de plusieurs heures, puis synchroniser.
3. Démarrer une prestation et une pause avant le changement, les terminer après.

Attendu : durées justes (ni négatives ni décalées d'une heure) ; heures du serveur retenues si l'horloge est invraisemblable ; le jour affiché reste celui de l'organisation.
- [ ] Android  - [ ] iOS

### 11. `Intl` et fuseau de Casablanca sous Hermes
1. Sur l'application construite (Hermes, pas Node ni le débogueur), fuseau d'organisation `Africa/Casablanca`.
2. Afficher une heure venue de l'API valant `2026-11-03T23:30:00Z`.
3. Recommencer téléphone réglé sur un autre fuseau, puis sur une langue autre que le français.

Attendu : **`00:30`, le `04/11/2026`**, quel que soit le réglage du téléphone. Ces formats sont vérifiés par Jest sous Node, pas sous Hermes.
- [ ] Android  - [ ] iOS

### 12. 50 000 colis
1. Un dépôt à 50 000 colis (jeu de données à générer : le semis de démonstration n'en porte que quelques-uns).
2. Premier téléchargement sur un réseau moyen, interrompu au milieu (mode avion, arrêt de l'application), puis repris.
3. Recherche, scan, défilement des longues listes. Mesurer la durée, la mémoire, la batterie et le poids de la base.

Attendu : reprise sans repartir de la première page ; l'interface reste fluide ; un scan répond en moins d'une seconde ; ni 429 en boucle, ni dépassement de mémoire.
- [ ] Android  - [ ] iOS

### 13. Chiffrement AES sous Hermes
1. Prendre une photo, puis ouvrir le dossier privé de l'application (`adb shell run-as` sur un build de développement).
2. Vérifier que le fichier `.enc` ne s'ouvre pas comme une image, et qu'aucun `.jpg` ne reste dans `media/` ni dans `cache/upload/`.
3. Synchroniser : l'image reçue au back-office est lisible, son empreinte correspond.
4. Modifier un octet d'un fichier `.enc` : l'envoi est refusé (« illisible »), l'opération passe « à traiter », le reste de la file part.
5. Chronométrer le chiffrement d'une photo de 10 Mo.

Attendu : AES-GCM fonctionne sous Hermes (`@noble/ciphers`, `btoa`, `atob`, `expo-crypto`), sans geler l'écran plus que quelques secondes.
- [ ] Android  - [ ] iOS

### 14. Impression de l'étiquette
1. En ligne, ouvrir la fiche d'un colis et réimprimer son étiquette vers une imprimante réelle (non couvert par Maestro : dialogue du système).
2. Annuler l'impression, puis recommencer hors ligne.

Attendu : PDF lisible, annulation sans plantage, message clair hors ligne, aucun fichier d'étiquette laissé en cache.
- [ ] Android  - [ ] iOS

### 15. Permissions réellement fusionnées
1. Android : `aapt dump permissions` sur l'APK de release ; iOS : lire `Info.plist` du build.

Attendu Android : `CAMERA`, `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE` (NetInfo), `RECEIVE_BOOT_COMPLETED` (gestionnaire de tâches), plus ce que WorkManager ajoute pour la tâche de fond (à relever) ; ni micro, ni stockage, ni `SYSTEM_ALERT_WINDOW`, ni `VIBRATE`. Le débogage garde `SYSTEM_ALERT_WINDOW` et le trafic en clair.
Attendu iOS : `NSCameraUsageDescription` en français, ni micro ni Face ID, `UIBackgroundModes` et `BGTaskSchedulerPermittedIdentifiers` présents, `NSAllowsArbitraryLoads` à faux.
- [ ] Android  - [ ] iOS (**ne se construit pas sur cette machine**)
