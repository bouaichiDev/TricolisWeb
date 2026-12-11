# Application mobile — audit du chiffrement et du stockage local

Audit en lecture du code au 2026-11-03 (`mobile/src/offline/vault.ts`, `secureFiles.ts`, `orphans.ts`, `retention.ts`, `mediaUploader.ts`,
`runtime/secureMedia.ts`, `runtime/photos.ts`, `runtime/device.ts`, `auth/session.ts`, `app.json`). **Rien n'a été observé sur un appareil** : ce qui suit vient du code et
des sources des modules. Essais à faire : `tests-terrain.md`, scénarios 2 et 13.

## Ce qui tient, d'après le code

- **AES-256-GCM** (`@noble/ciphers`) : nonce de 12 octets tiré pour chaque fichier (`expo-crypto`), version en tête, étiquette vérifiée au déchiffrement (une altération lève une erreur, l'opération passe « illisible », le fichier reste).
- **Clé** : tirée à l'installation, dans le Keychain ou le Keystore (`expo-secure-store`), `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, jamais sur le disque ni en base. Clé absente avec des fichiers existants : jamais remplacée sans choix explicite.
- **Copies en clair** : photo de la caméra effacée après scellement ; copie d'envoi dans `cache/upload`, effacée après l'envoi, réussi ou non ; balayée au démarrage après 10 minutes en cas d'arrêt brutal. Écritures atomiques (fichier temporaire puis déplacement).
- **Sauvegardes Android** : `allowBackup: false`, et les règles posées par `expo-secure-store` n'incluent que les préférences partagées (hors `SecureStore`), pour la sauvegarde comme pour le transfert entre appareils (Android 12 et plus) : ni la base ni les médias n'y figurent.
- **Rétention** : rien de `pending`, `conflict` ou `rejected` n'est purgé.
- **Journaux** : aucun `console.*` dans le code de l'application, jeton uniquement en en-tête, diagnostic réduit à des compteurs.

## Corrigé dans cette tâche

| Défaut | Gravité | Correction | Test |
|---|---|---|---|
| Deux premiers chiffrements simultanés créaient deux clés : les fichiers scellés par la première devenaient illisibles, sans alerte | **Élevée** (preuve perdue, fenêtre étroite) | Une seule lecture de clé à la fois (`vault.ts`) | `vault.test.ts`, vu rouge puis vert |
| Une photo refusée (disque plein, coffre en panne, trop lourde) laissait sa copie en clair dans le cache : rien ne la balaie | Moyenne | Effacée à l'échec (`photos.ts`) | `photos.test.tsx`, vu rouge puis vert |
| iOS : le gabarit Expo ouvre `NSAllowsArbitraryLoads` (lu par `expo config --type introspect`) | Moyenne | Refermé dans `app.json`, seul le réseau local reste autorisé | `nativeConfig.test.ts` |
| iOS : `NSFaceIDUsageDescription` et `NSMicrophoneUsageDescription` déclarés sans usage ; caméra expliquée en anglais | Faible | Retirés, caméra en français | `nativeConfig.test.ts` |

## Défauts restants

| # | Défaut | Gravité | Pourquoi pas corrigé ici | Piste |
|---|---|---|---|---|
| 1 | **La base locale est en clair** : `tricolis.db` et son WAL contiennent adresses, noms et téléphones de contacts, noms de destinataires, motifs, profil, file d'opérations. Protégée seulement par le bac à sable et le chiffrement du téléphone | **Élevée** sur un téléphone rooté ou perdu | Aucun chiffrement de base n'est en place ; SQLCipher n'est ni installé ni promis, et changerait le module natif et les performances | Décision métier ; à défaut, réduire ce qui est servi et purgé |
| 2 | **iOS : base et médias dans `Documents`, donc dans les sauvegardes iCloud et Finder.** Aucun des deux modules n'expose d'exclusion (`NSURLIsExcludedFromBackupKey` absent de leurs sources). Les médias restent chiffrés (clé attachée à l'appareil), **pas la base** | **Élevée** dès qu'iOS est livré | Exige du natif, et iOS ne se construit pas ici | Petit module ou plugin natif, à essayer sur appareil. À traiter avant toute livraison iOS |
| 3 | **Aucun verrouillage de l'application** : jeton de 30 jours (`MOBILE_TOKEN_TTL_MINUTES`), tout s'ouvre sur un téléphone déverrouillé | Moyenne à élevée | Décision produit (la phase 10 d'origine le demande), UX à arbitrer | Verrou par code ou biométrie après inactivité. Révocation à distance : `POST /mobile-devices/{id}/revoke`, permission `mobile_devices.manage`, écran « Appareils mobiles » du back-office |
| 4 | **La déconnexion volontaire laisse le cache** : seul un accès révoqué (`forgetPersonalData`) ou un autre compte l'efface. Non lisible depuis l'application, lisible sur un téléphone rooté | Moyenne | Effacer à la déconnexion oblige à retélécharger, et croise la règle « rien de non envoyé ne se perd » | Purger le cache en gardant la file et les médias, comme pour la révocation |
| 5 | **Jeton d'accès avec l'accessibilité par défaut** (`runtime/device.ts`) : `WHEN_UNLOCKED` sur iOS, sans `THIS_DEVICE_ONLY`. Il peut suivre une sauvegarde chiffrée, et un passage de fond téléphone verrouillé échoue sans perte (déjà noté au README) | Moyenne | Une ligne, mais inessayable sans iOS, sur le chemin de la connexion | Mêmes options que la clé du coffre ; essayer sur appareil avec reprise d'une session existante |
| 6 | Deux contextes JavaScript (tâche de fond et écran) peuvent encore se croiser au tout premier chiffrement d'une installation : la correction ne vaut que dans un contexte | Faible | Il faudrait un verrou inter-contextes pour un cas rarissime : la tâche de fond n'écrit pas de média | Surveiller `vault-key-lost` |
| 7 | Une photo `.enc` n'est pas liée à son nom (pas de données associées) : deux fichiers authentiques permutés se déchiffrent. L'empreinte recalculée par le serveur les refuse | Faible | Changer le format pour un gain faible | Vérifier l'empreinte à `open`, ou l'associer au chiffrement |
| 8 | Étiquette PDF : un arrêt brutal pendant l'impression laisse `etiquette-*.pdf` dans le cache ; le service d'impression du système en garde sa propre copie | Faible | Hors du dossier balayé | Étendre `sweepOrphans` |
| 9 | Pas d'épinglage de certificat, et `EXPO_PUBLIC_API_URL` absente au build retombe sur `http://10.0.2.2:8000` : une release échoue alors en « serveur injoignable », sans fuite (clair refusé) | Faible | Décision d'exploitation | Contrôle en CI de l'adresse HTTPS d'une build de production |
| 10 | Aperçu dans le sélecteur d'applications et captures d'écran non bloqués (`FLAG_SECURE`) | Faible | Décision produit, gêne au support | À arbitrer avec le point 3 |
| 11 | `NSAllowsLocalNetworking` reste vrai sur iOS pour le serveur de développement, y compris en production (`app.json` statique, pas de `app.config`) : seul le réseau local en bénéficie | Faible | Exige une configuration par environnement | `app.config.ts` si cela gêne |
| 12 | Conformité à l'export (chiffrement) à déclarer à la soumission App Store (`ITSAppUsesNonExemptEncryption`) | À décider | Décision juridique, non présumée ici | Avant soumission |

**Révocation d'un appareil, ce qu'elle fait et ne fait pas.** Elle pose `revoked_at` et supprime les jetons de cet appareil : il reçoit 401 à son prochain appel et sa reconnexion est refusée. Rien n'est effacé à distance : ni la file, ni les fichiers, ni le cache. Le code `access_revoked` (403) reste celui d'un jeton survivant ou d'un autre maillon tombé, et c'est lui seul qui déclenche `forgetPersonalData` : sur un téléphone volé, une révocation **ne purge donc pas le cache local** (points 1 et 4). Compte limité à `MOBILE_MAX_ACTIVE_DEVICES` appareils actifs (5).

Hors stockage, relevé en passant : les parcours et les tests ne couvrent ni le débit de chiffrement ni la mémoire sur un fichier de 10 Mo, lu entièrement en mémoire JavaScript.
