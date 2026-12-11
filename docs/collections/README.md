# Encaissements sur un service

Le chauffeur encaisse parfois pour le compte d'un donneur d'ordre (contre-remboursement, solde à la livraison). Le module
trace **ce qu'il faut encaisser**, **ce que le chauffeur dit avoir encaissé**, et **ce que le back-office a validé**.
Ce n'est ni une facture, ni un règlement, ni un paiement : rien n'est écrit dans la facturation.

Code : `app/Modules/Collections`, `app/Http/**/Collections`, `routes/collections.php`, `config/collections.php`.
Écrans : `frontend/src/modules/collections` (`/billing/collections`, `/billing/collections/:id`) et l'action
« Encaissement » du panneau d'un service, sur la fiche commande.

## Modèle

| Table | Rôle |
|---|---|
| `order_service_collections` | l'attendu d'un service (au plus un) : montant, devise, bénéficiaire, référence, statut |
| `collection_declarations` | une déclaration du chauffeur : montant, moyen, référence, heure appareil / serveur, `operation_id` unique, décision (`validated_by/at`, `rejected_by/at`, motif) |
| `documents` + `document_links` | justificatifs d'une déclaration (`collection_evidence`), par le module Documents existant |

Migrations : `2026_11_05_100000`, `2026_11_05_100001`, `2026_11_05_100002` (qui a refusé, et quand). Aucune table
préexistante n'est modifiée.

## Statuts

Référentiels semés par `CollectionStatusSeeder`, transitions dans `status_transitions` :

- encaissement (`order_service_collection`) : `pending` « À encaisser » ⇄ `settled` « Réglé », posé par le serveur d'après
  les montants (`CollectionStatus`), jamais à la main ;
- déclaration (`collection_declaration`) : `declared` → `validated` ou `rejected` (motif exigé). Une déclaration tranchée
  ne se retranche pas : 409.

## Montants

`CollectionTotals` (chaînes à deux décimales, `bcmath`) :

- **attendu** : `expected_amount` ; **déclaré** : somme des déclarations `declared` (provisoire) ;
  **validé** : somme des `validated` ; **refusé** : somme des `rejected`, rendue pour mémoire, **ne compte jamais** ;
- **reste** = attendu − validé − déclaré, jamais négatif ; une déclaration au-delà du reste est un `conflict`, jamais plafonnée ;
- **réglé** seulement quand le **validé** couvre l'attendu : un déclaré n'y suffit jamais ;
- encaissement partiel : plusieurs déclarations, de moyens différents, jusqu'au reste ;
- devise : celle de la commande, toujours. Un attendu dans une autre devise est refusé (422) ; une déclaration dans une
  autre devise aussi. Les totaux de la liste sont **par devise**, jamais additionnés entre devises.
- l'attendu ne descend jamais sous déclaré + validé (409).

## Opération mobile

`tour.collection.declare` (détail : `docs/mobile/sync-protocol-operations.md`). Hors ligne, la déclaration attend dans la
file de l'appareil ; reçue, elle est **toujours** `declared` jusqu'à la décision du back-office, et n'est jamais servie comme
réglée. Rejeu : le journal rend la réponse d'origine et `operation_id` est unique (même journal purgé : `retry`, rien de doublé).

Deux déclarations identiques sous **deux** opérations différentes ne sont **pas** fusionnées : c'est peut-être deux
encaissements réels. Même encaissement, même montant, même moyen, même référence, à moins de
`collections.duplicate_window_minutes` (10) : les deux portent « doublon possible » (`PossibleDuplicates`), à trancher.

## Justificatifs

`photoSha256s` (facultatif, 5 au plus) : photos envoyées d'abord par `POST mobile/sync/media`, rattachées par
`LinkMobileMedia` comme celles d'une réclamation, type `collection_evidence`, audit `collection_declaration.evidence_linked`.
Une photo inconnue du serveur refuse la déclaration d'un bloc ; sans photo, la déclaration vaut autant. Le back-office lit
`documents[]` sur la déclaration et télécharge par `GET collection-declarations/{id}/documents/{documentId}`
(`collections.view` suffit ; un document d'une autre entité répond 404).

## Moyens de paiement

`mobile.driver.collection.methods` (espèces, terminal, chèque). Une organisation peut n'en garder qu'une partie :
`organizations.settings.collections.methods = ["cash"]` (`CollectionMethods`). Un code inconnu de la configuration est
ignoré ; une liste vide retombe sur la configuration. L'appareil reçoit la liste de son organisation dans ses référentiels,
le back-office par `GET collections/settings`.

## Permissions

| Code | Qui | Ouvre |
|---|---|---|
| `collections.declare` | chauffeur (rôle `DRIVER`) | `tour.collection.declare` |
| `collections.view` | back-office | liste, totaux, fiche, historique, justificatifs |
| `collections.manage` | back-office | créer / corriger l'attendu d'un service |
| `collections.validate` | back-office | valider, refuser |

Une ressource d'une autre organisation répond 404. Les écrans masquent ce que le compte ne peut pas faire.

**« Quatre yeux » non appliqué** : aucune règle de ce genre n'existe ailleurs dans l'application, et le déclarant est
l'appareil du chauffeur, sans `collections.validate`. Recommandation : si un même compte devait un jour déclarer et valider,
refuser `validated_by = declared_by` dans `ReviewDeclaration`.

## Commande et encaissement

Une commande dont un service porte un encaissement **engagé** (une déclaration `declared` ou `validated`) refuse en 409,
message clair (`CollectionOrderGuard`, écouté au niveau des modèles : back-office, portail client, import) :

- retirer le service, ou l'annuler ; supprimer la commande, ou l'annuler ;
- changer sa devise ou son client ;
- réécrire son contenu (portail, import), qui recrée les services.

Le reste reste libre : articles, colis, adresses, créneaux, instructions, en-tête. Sans montant engagé :

- retirer le service retire l'encaissement et ses déclarations refusées, audités en entier (`collection.deleted`) ;
- changer la devise de la commande y fait passer l'attendu (`collection.updated`) ;
- une réécriture repose l'attendu sur le nouveau service de même séquence (`collection.carried_over`).

`OrderContentEngagement` ne compte plus un simple attendu comme un engagement : seulement un montant déclaré ou validé.

## Historique

Tout passe par `WriteAuditLog`, ancienne et nouvelle valeur : `collection.created|updated|deleted|carried_over`,
`collection_declaration.declared|evidence_linked|validated|rejected`, et `mobile_operation.rejected` pour une déclaration
refusée par le serveur. `GET collections/{id}/history` rend celles de l'encaissement et de ses déclarations, dans l'ordre.

## API (`/api/v1`, en-tête `X-Organization-Id`)

| Méthode | Chemin | Droit |
|---|---|---|
| GET | `collections` (filtres ci-dessous, pagination, tri) | view |
| GET | `collections/summary` (mêmes filtres) : `count`, `pendingReview`, `gaps`, `possibleDuplicates`, `totals[]` par devise | view |
| GET | `collections/settings` : moyens, statuts, fenêtre du doublon | view |
| GET | `collections/{id}`, `collections/{id}/history` | view |
| POST | `order-services/{orderService}/collection` `{expectedAmount, currencyCode?, beneficiary?, reference?}` : 201 / 200 / 409 | manage |
| GET | `collection-declarations`, `collection-declarations/{id}` | view |
| GET | `collection-declarations/{id}/documents/{documentId}` | view |
| POST | `collection-declarations/{id}/validate` ; `…/reject` `{reason}` : 200 / 409 / 422 | validate |

Filtres de la liste : `search`, `customerId`, `orderId`, `orderServiceId`, `driverId` (déclarant ou chauffeur de la
tournée), `providerId` (fournisseur de la tournée où le service est affecté), `periodField` (`created_at` ou
`declared_at`) avec `from` / `to` (jours de l'organisation), `status`, `pendingReview`, `gap`, `possibleDuplicate`.

Signaux d'une ligne (`flags`) : `pendingReview` (une déclaration à trancher), `gap` (issue du service connue —
`collections.gap_service_statuses` — et validé sous l'attendu), `possibleDuplicate`.

## Limites

- Pas de remise en caisse, de bordereau ni de rapprochement bancaire : la validation est la seule preuve retenue.
- Une déclaration validée ne s'annule pas ; une erreur se corrige hors module (aucune transition `validated → *`).
- Le chauffeur ne joint pas de justificatif après coup : il part avec la déclaration.
- Le doublon possible se calcule sur l'heure du serveur, pas celle de l'appareil.
- Les totaux ne convertissent pas les devises ; un écran multi-devises montre une ligne par devise.
