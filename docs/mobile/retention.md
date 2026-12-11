# Rétention, UTC et règle de pause

Les durées ci-dessous sont des **valeurs par défaut raisonnables, modifiables sans code**. Ce ne sont pas des obligations légales, et rien
ici ne vaut avis juridique : elles sont à valider, puis à adapter, avec le responsable de ces traitements.

## Rétention (`config/retention.php`)

| Donnée | Effet | Variable | Défaut |
|---|---|---|---|
| Journal `mobile_operations` | réponse réduite à l'accusé | `RETENTION_MOBILE_MINIMIZE_DAYS` | 90 jours |
| Journal `mobile_operations` | ligne supprimée, opération plus ancienne refusée | `RETENTION_MOBILE_DELETE_DAYS` | 365 jours |
| Champs personnels de l'audit (liste `audit_personal_fields`) | remplacés, marqueur `anonymizedAt` | `RETENTION_AUDIT_PERSONAL_DAYS` | 365 jours |
| Appareil : opérations acceptées (`settings.retention.acceptedDays`) | purgées sur l'appareil | `RETENTION_DEVICE_ACCEPTED_DAYS` | 7 jours |
| Appareil : fichiers d'une opération résolue (`resolvedFilesDays`) | purgés sur l'appareil | `RETENTION_DEVICE_RESOLVED_FILES_DAYS` | 30 jours |
| Tranche de traitement | lignes à la fois | `RETENTION_CHUNK` | 500 |

`tricolis:mobile-retention [--dry-run] [--organization=<id>]` tourne chaque jour à 03:10 UTC, sans chevauchement, organisation par organisation, par tranches.
Interrompue, elle reprend d'elle-même : la condition dit ce qui reste à faire. Chaque exécution réelle laisse par organisation une entrée d'audit
`mobile_retention.executed`, compteurs seulement. La simulation n'écrit rien. Durées incohérentes : la commande refuse, avec le motif, et n'écrit rien.

**Le journal est la garantie d'idempotence.** `delete_after_days` doit rester supérieur à `mobile.driver.max_offline_days`. Une opération inconnue dont l'heure d'appareil (corrigée de
`sentAtDevice` si elle est connue) dépasse ce délai est refusée, code `too_old`, et rien n'est appliqué. Une opération **sans** heure ne peut pas être jugée et suit le chemin habituel : l'application en
envoie toujours une. Une ligne n'est supprimée qu'une fois sa réception **et** son heure d'appareil passées.

**Jamais réduit, supprimé ni anonymisé :**
- un résultat `conflict` (`protected_results`) : le serveur ne sait pas si l'appareil l'a tranché ;
- ce qui concerne une anomalie de colis non résolue, une réclamation ouverte (`closed_at` vide), un retour de tournée non clos (`reconciled_at` vide). Une tournée est concernée par ce qui la
  nomme et par ce qui porte sur ses services ou ses colis ;
- un gel explicite : `php artisan tricolis:retention-hold <organisation> <type> <id> --by=<adresse d'un membre> --reason="…"`, levé par `--release`, avec un auteur et un motif lui aussi. Types : `tour`, `package`, `claim`, `package_anomaly`, `tour_return`, `user`, `mobile_operation`, `reception`.
  Refusé sur une entité qui n'existe pas dans l'organisation. Audité sous le compte de l'auteur, sans les motifs, qui restent dans `retention_holds` (`reason`, `release_reason`).

**Ce qu'un gel couvre.** Le journal ne garde pas la charge utile et sa cible est celle que dit l'appareil : à l'enregistrement, le serveur note dans `mobile_operation_references` ce qu'il a résolu dans l'organisation (tournée, service, ligne, colis, réception). Un gel protège ces références et ce qui se rattache à son entité (`RetentionHoldScope`), d'un pas :
un colis couvre sa ligne, son service, ses tournées, leurs retours, ses anomalies et réclamations ; une tournée, ses services, leurs colis, ses retours, anomalies et réclamations ; une réclamation, une anomalie ou un retour, leur tournée et leurs colis ; une réception, ses colis. La trace d'une preuve refusée porte les mêmes références. Une ligne d'avant ces références (aucune en production) n'est jugée que sur sa cible.

La protection levée, la ligne repasse à l'exécution suivante.

**L'audit** n'a ni chaînage ni déclencheur : rien n'interdit techniquement d'y écrire, c'est une discipline. `WriteAuditLog` reste le seul chemin qui y ajoute, `AuditPersonalRetention` le seul qui y réécrit, et seulement
les champs listés. Action, entité, acteur, date et résultat restent. Compléter la liste selon ce que la validation demandera : seule `mobile_operation.rejected` y figure.

Hors de ce périmètre : photos et médias rattachés (`documents`), `driver_activities`, les motifs en texte libre des autres actions d'audit.

**Médias jamais rattachés.** `tricolis:mobile-media-purge [--dry-run]`, chaque jour à 03:40 UTC : les `mobile_upload` d'il y a plus de `MOBILE_UNATTACHED_MEDIA_DAYS` jours (30 par défaut), ligne et fichier, avec une entrée d'audit `mobile_media.purged` par organisation touchée, compteurs seulement. Jamais un média rattaché, retypé ou cité par une preuve de livraison ou une pièce jointe. Le délai doit dépasser `mobile.driver.max_offline_days`, sinon la commande refuse : une opération encore en file citerait un média disparu.

## Session UTC

**Constat.** La session MySQL héritait de `@@global.time_zone` (en dev, `SYSTEM`, soit « Maroc ») et l'application écrit de l'UTC. MySQL prenait ces chaînes pour de l'heure locale : `2026-03-22 02:43:41` (le trou du changement d'heure) échouait à l'écriture, et basculer
simplement la session en `+00:00` aurait reculé d'une heure toutes les valeurs écrites en heure d'été.

**Ce qui change.** `config/database.php` : `'timezone' => env('DB_TIMEZONE', '+00:00')`. La migration `2026_11_03_120000_convert_timestamps_to_utc_session` donne à chaque `TIMESTAMP` pour instant la chaîne que l'application lisait, et ne touche pas aux `DATETIME`.

**Le fuseau d'origine se lit : `@@global.time_zone`,** avant le `SET`. `SYSTEM` et un décalage numérique se convertissent sans les tables de fuseaux. Déjà UTC (`+00:00`, `UTC`, ou `SYSTEM` avec `@@system_time_zone` à `UTC`) : rien ne change. Fuseau nommé sans ces tables : arrêt, rien d'écrit. `DB_UTC_SOURCE_ZONE` le remplace si le réglage du serveur a changé depuis les écritures : c'est au fuseau des écritures de décider, pas à celui du moment.

**Procédure.** Sauvegarde, puis tout à l'arrêt, **avant de poser le nouveau code** : il ouvre une session en `+00:00`, et une écriture faite avant ou pendant la conversion serait décalée. `deploy-production.yml` suit cet ordre (`docs/DEPLOYMENT_VPS.md`) ; à la main :

```bash
php artisan down
php artisan queue:restart       # un job commencé va à son terme, jusqu'à 1800 s
php artisan schedule:interrupt
# la première fois : attendre que `SELECT COUNT(*) FROM jobs WHERE reserved_at IS NOT NULL` vaille 0, et poser le nouveau code
php artisan migrate --force --isolated=1
php artisan tricolis:db-timezone-check
php artisan up
```

Après une panne, relancer `migrate` : la conversion reprend là où elle s'est arrêtée (`utc_conversion_progress`), avec le fuseau noté au début, sans rien convertir deux fois, même si la panne est survenue juste avant l'écriture dans `migrations`. Deux `migrate` simultanés : le second échoue (verrou nommé de MySQL). Le marqueur disparaît à la migration suivante (`2026_11_03_120001`).

**Retour arrière.** `php artisan migrate:rollback --path=database/migrations/2026_11_03_120000_convert_timestamps_to_utc_session.php`, et `DB_TIMEZONE=SYSTEM` (ou le fuseau d'origine). Une heure écrite entre-temps et tombée dans le trou d'un changement d'heure de ce fuseau n'y existe pas et ressort décalée. Le retour lit `@@global.time_zone` à ce moment-là, ou `DB_UTC_SOURCE_ZONE`.

**Contrôle.** `php artisan tricolis:db-timezone-check` : code de sortie non nul si la session n'est pas en UTC ou si une conversion est restée inachevée. Il dit aussi `@@global.time_zone` et `@@system_time_zone`, avec un avertissement sans échec s'ils ne valent pas UTC : l'application pose son fuseau de session, mais un client SQL qui n'en pose pas y lit un décalage.

## Fuseau de l'organisation

Le serveur et l'API sont en UTC (ISO-8601). L'affichage suit `organizations.timezone`, servi dans le profil de chaque application, repli `Africa/Casablanca` (`tricolis.default_timezone`, `TRICOLIS_DEFAULT_TIMEZONE`) :

| Application | Champ |
|---|---|
| Back-office, `auth/me` | `user.organizations[].timezone` |
| Portail client, portail fournisseur, `auth/me` | `carrier.timezone` |
| Suivi public | `organization.timezone` |
| Application mobile, `auth/me` | `organization.timezone` |

- **Dates pures** (`AAAA-MM-JJ`, `tour_date`, `requested_date`) : un jour du calendrier, jamais décalé.
- **Instants** (`created_at`, `actual_start_at`…) : convertis, y compris les champs de saisie.
- **Heures planifiées** (`planned_start_at`, `planned_arrival_at`, `planned_departure_at`, créneaux) : saisies et stockées comme heure du lieu. L'API les rend avec un suffixe UTC : les chiffres sont l'heure, sans conversion (`formatPlannedDateTime`).

Les organisations existantes gardent leur fuseau : aucune n'est modifiée. La colonne garde son défaut `Europe/Paris` (pas d'`ALTER`) : la valeur par défaut des nouvelles organisations se pose dans le code.

**Jour métier côté serveur** : `OrganizationClock`. Au Maroc l'heure légale est UTC+1, et UTC+0 pendant le Ramadan, à des dates qui changent chaque année : on passe par le fuseau, jamais par un décalage écrit en dur.

**Restent au jour UTC, sans effet que sur des rapports** : les séries `DATE(...)` du tableau de bord (`CommunicationsData`, `OperationsData`) et les bornes d'instants de sa période : un événement de 00:30 tombe au jour UTC. Les fenêtres mobiles `today()` (`DepotTours`, `DriverTours`, `ReturnTours`)
gardent une marge d'un jour ou plus : elles ne ferment aucun geste légitime.

## Règle de pause

**Règle opérationnelle, paramétrable, qui ne vaut pas validation de conformité légale.** Par défaut, 45 min après 4 h. Rappel jamais bloquant.

Adapter après validation métier et réglementaire :

1. Poser `MOBILE_BREAK_AFTER_MINUTES` et `MOBILE_BREAK_DURATION_MINUTES` (et `MOBILE_LONG_BREAK_MINUTES`, l'alerte de pause longue), puis `php artisan config:clear` ou `config:cache`.
2. Le serveur calcule aussitôt avec (`BreakRule`, `ActivityAnomaly`, résumés, `/driver-activities/settings`).
3. Les appareils reçoivent `settings.breaks` et `settings.anomalies` au passage de synchronisation suivant, et calculent pareil hors ligne. Aucune publication d'application n'est nécessaire. Le changement vaut aussi pour les journées passées relues après coup : les heures, elles, ne sont pas réécrites.
4. Si la règle cesse d'être provisoire, mettre à jour le texte `driverTimes.ruleNote` (back-office) et la décision ouverte du README : c'est à cette validation seule de le dire.

Une règle plus complexe (cumuls hebdomadaires, repos quotidien, plusieurs pauses) n'est pas modélisée : elle demanderait du code.
