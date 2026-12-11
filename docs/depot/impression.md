# Étiquettes et impression (objectif 7, écart 10)

État au 2026-11-15, commit `9cb232b`.

## Ce qui est fait

- **Génération sur l'appareil, hors ligne.** `mobile/src/labels/` : contenu (`sources.ts`), document HTML/SVG
  (`document.ts`), code-barres Code128 (`code128.ts`, même table que le serveur, sortie vérifiée identique par test).
- **Types d'étiquette** : colis, colis sans fiche (`TRC-P-…`), palette (`PAL-…`), emplacement. Les motifs
  « code abîmé » et « étiquette externe non conforme » sont des **motifs d'impression** d'un colis existant.
- **Formats configurables** : 100×150, 100×50, 60×40 mm (`LABEL_FORMATS`). Aperçu à l'écran avant impression.
- **Réimprimer ne crée jamais de colis** : l'étiquette relit un colis, une palette ou un emplacement existant.
- **Historique** : chaque tentative part en opération `label.print` (sujet, code imprimé, format, motif, destination,
  issue déclarée, erreur) dans `label_prints` ; visible au back-office dans la fiche colis.

## Adaptateurs (`mobile/src/labels/adapters.ts`)

| Adaptateur | État | Ce qu'il fait |
|---|---|---|
| Système Android | branché | `expo-print` ouvre la boîte d'impression d'Android (PDF, imprimantes installées). |
| Bluetooth | déclaré, **indisponible** | Refuse avec : « Modèle d'imprimante non communiqué ». |
| Réseau (IP/port) | déclaré, **indisponible** | Même refus. |

**Aucune impression matérielle n'est simulée.** L'issue enregistrée pour l'impression système est `dispatched`
(« envoyée à l'impression ») : Android ne renvoie pas de confirmation physique, l'écran le dit tel quel.

## Ce qui manque pour brancher Bluetooth et réseau (décision métier)

1. Marque et modèle des imprimantes du dépôt (Zebra, Honeywell, Brother, TSC…).
2. Langage attendu : ZPL, TSPL, ESC/POS, ou PDF via le service d'impression.
3. Bluetooth classique (SPP) ou BLE ; appairage fait par qui.
4. Imprimantes réseau : adresse, port (9100 ?), réseau du dépôt accessible au téléphone.
5. Rouleau : largeur et hauteur réelles des étiquettes, pour caler les formats.

Avec ces réponses, un adaptateur se branche sans toucher aux écrans : il reçoit le même document (HTML aujourd'hui,
ou un rendu ZPL/TSPL à ajouter dans `document.ts`) et renvoie son issue réelle.
