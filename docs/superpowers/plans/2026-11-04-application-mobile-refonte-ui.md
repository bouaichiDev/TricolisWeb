# Application mobile — refonte UI/UX

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD sur la logique ; le rendu réel se vérifie sur l'émulateur.

**Goal:** une application logistique professionnelle, rapide à utiliser, à la place d'une suite de formulaires. Refonte de l'interface, **pas** réécriture.

## Invariants (aucune exception)
- Aucun changement sous `src/offline`, `src/auth`, `src/sync` ; les domaines `src/depot` et `src/driver` ne changent que pour exposer une donnée déjà calculable à un écran, sans toucher une règle.
- API, permissions, opérations hors ligne, transitions : inchangés. Une opération en attente n'est **jamais** présentée comme confirmée : trois états distincts, enregistré sur l'appareil, reçu par le serveur, confirmé au dépôt.
- Aucun statut en dur : libellés et codes viennent des référentiels. Aucune valeur inventée : une donnée absente ne s'affiche pas.
- **Tous les `testID` existants restent**, sur l'élément qui fait le même geste. Si un texte attendu par un parcours change, mettre à jour `mobile/e2e/*.yaml` : le validateur `maestroFlows.test.ts` doit rester vert. Tests existants : ne les modifier que pour un libellé ou une structure voulus, jamais pour masquer un défaut.
- Fichiers ≤ 200 lignes, français (`src/i18n`), aucune dépendance sans nécessité : `react-native-svg`, `expo-image`, `reanimated`, `gesture-handler` sont déjà là.
- Zones tactiles ≥ 48 pt, zones sûres, tailles de texte système, contrastes AA, clair et sombre. Listes volumineuses virtualisées.

## Décisions de conception
- **Logo** : le fichier fourni (`474 x 326`, blanc sur anthracite), recadré et ré-échantillonné, jamais redessiné. Versions : blanc sur fond sombre et version sombre sur fond clair, par alpha. Il faudra un vectoriel pour une icône nette à 1024 px : à signaler.
- **Palette** : bleu profond dérivé du back-office, anthracite du logo, gris neutres, sémantiques (succès, alerte, danger, info).
- **Icônes** : composant `Icon` sur `react-native-svg`, tracés repris de Lucide (licence ISC, déjà utilisé par le back-office, `frontend/node_modules/lucide-react`) : aucune dépendance ni police à charger.
- **Navigation** : barre basse propre (`BottomNavigation`), posée par les layouts `driver/_layout.tsx` et `depot/_layout.tsx`, sur les seuls écrans racines. Les chemins existants ne changent pas, y compris pour les parcours. Scanner mis en avant au centre. Chauffeur : Accueil, Mes tournées, Scanner, Activité, Profil. Dépôt : Accueil, Réceptions, Scanner, Préparation, Stock. Onglets conditionnés par les permissions reçues.
- **Scanner** : un écran `scan` par espace, qui réutilise `CameraScanner` et `ScanField`, puis oriente selon ce que le code est, en réutilisant les commandes existantes. Il n'écrit rien de plus qu'aujourd'hui : il mène au bon geste, avec retour immédiat.
- **Actions** : une action principale par écran, le reste en secondaire ou dans une feuille.
- **Composants** : `src/ui` : AppHeader, BottomNavigation, StatusBadge, TourCard, PackageCard, ServiceCard, ProgressIndicator, QuantityStepper, ScanFeedback, SyncStatus, EmptyState, ErrorState, OfflineBanner, ConfirmBottomSheet, PhotoPicker, LoadingSkeleton.

## Tâches
1. **Socle** : logo et assets, design system, composants communs, navigation, connexion, profil, synchronisation, « À traiter ».
2. **Chauffeur** : tableau de bord, tournées, arrêts, chargement, scanner, prestations, fin de prestation avec compteurs, retour, clôture, journée.
3. **Dépôt** : tableau de bord, réceptions, scan et constat, stock, emplacements, étiquettes, préparation, retours et anomalies.
4. **Vérification** : plusieurs tailles d'écran sur l'émulateur, clair et sombre, grande police, parcours, hors ligne. Relecture UI/UX indépendante à partir de captures réelles, correctifs, Jest, typage, lint, commits locaux.
