# Finalisation du mobile Dépôt : suivi

Mission : `Project/Tricolis_Mobile/finalisation_mobile_phase.md` (reçue le 2026-11-15). Branche `feature/mobile-app`,
commits locaux, jamais poussés. Reprendre à la première case vide ; chaque ligne cite son commit.

Légende : ✅ fait et vérifié · 🟡 fait, vérification restante · ⬜ à faire · — sans objet.

| Objectif | Backend | Mobile Dépôt | Back-office | Chauffeur | Droits | Audit | Hors ligne | Tests auto | Android | Doc | Commit |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 Codes-barres alternatifs | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | `9cb232b` |
| 1 Emplacements depuis le mobile | ✅ | ✅ | — | — | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | `9cb232b` |
| 3 Création exceptionnelle de colis | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | `9cb232b` |
| 7 Étiquettes et impression | ✅ | ✅ | ✅ | — | ✅ | ✅ | — | ✅ | ✅ | ✅ | `9cb232b` |
| 4 Retrait client au dépôt | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | `9cb232b` `c8c553c2` `52bd29b5` |
| 5 Transferts entre dépôts | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | `9cb232b` `c8c553c2` `52bd29b5` |
| 6 Inventaire des colis | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | `9cb232b` `c8c553c2` `52bd29b5` |
| 8 Compatibilité Chauffeur | ✅ | — | — | ✅ | — | — | ✅ | ✅ | ✅ | ✅ | `9cb232b` |
| 9 Tableau de bord (ajouts) | ✅ | ✅ | — | — | ✅ | — | ✅ | ✅ | ✅ | ✅ | `9cb232b` `c8c553c2` |
| 10 Back-office | — | — | ✅ | — | ✅ | — | — | ✅ | — | ✅ | `9cb232b` `52bd29b5` |

Ordre suivi : 2, 1, 3, 7, puis 4, 5, 6, et 8, 9, 10 au fil de l'eau.

Documentation : `docs/depot/flux-depot.md` (retrait, transferts, inventaire), `docs/depot/impression.md`
(adaptateurs, modèles d'imprimante attendus), `docs/depot/decisions.md` (décisions encore ouvertes).

## Base de développement

Migrations de la mission appliquées à `tricolisweb` le 2026-11-15 (palettes comprises), après sauvegarde
`C:\Users\badz_\Desktop\PFE\backups\tricolisweb-2026-11-15-avant-finalisation-depot.sql`. Base du téléphone
`tricolisweb_test_device` migrée de même (sauvegarde `tricolisweb_test_device-2026-11-15-avant-finalisation.sql`).

## Journal

- 2026-11-15 : checklist créée ; état de départ `b351e65`.
- 2026-11-15 soir : essais réels sur le téléphone branché (captures 20 à 51) ; défauts trouvés et corrigés
  (`e60c089e`, `444da09e`) ; parcours Maestro de l'inventaire écrit, non exécuté (Maestro absent du poste).
- 2026-11-15 : objectifs 1, 2, 3, 7 complets et serveur de 4, 5, 6, 9 (`9cb232b`) ; mobile 4, 5, 6, 9 (`c8c553c2`) ;
  back-office (`52bd29b5`). Régression ciblée 939 tests (1 contrat de champs corrigé), tests mobiles 822 + 410,
  vitest du module 53.
