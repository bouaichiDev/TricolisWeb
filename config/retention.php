<?php

declare(strict_types=1);

/*
 * Durées de conservation de la synchronisation mobile : des valeurs par défaut raisonnables, à adapter
 * sans déploiement de code, **pas des obligations légales** (`docs/mobile/retention.md`).
 *
 * `tricolis:mobile-retention` n'y touche jamais à ce qui concerne une anomalie de colis non résolue, une
 * réclamation ouverte, un retour de tournée non clos ou un gel explicite (`tricolis:retention-hold`).
 */
return [
    // Lignes traitées à la fois : chaque tranche est brève, aucun verrou ne dure.
    'chunk' => (int) env('RETENTION_CHUNK', 500),

    'mobile_operations' => [
        // Après ce délai, la réponse enregistrée ne garde que de quoi rejouer un accusé cohérent.
        'minimize_after_days' => (int) env('RETENTION_MOBILE_MINIMIZE_DAYS', 90),
        // Après ce délai, la ligne disparaît, et une opération inconnue plus ancienne est refusée (`too_old`) : le
        // journal est la garantie d'idempotence. Doit rester supérieur à `mobile.driver.max_offline_days`.
        'delete_after_days' => (int) env('RETENTION_MOBILE_DELETE_DAYS', 365),
        // Un conflit reste à trancher : le serveur ne sait pas si l'appareil l'a fait, la ligne reste entière.
        'protected_results' => ['conflict'],
    ],

    // Après ce délai, les champs personnels listés ci-dessous sont remplacés dans l'audit ; action, entité, acteur,
    // date, résultat restent, avec le marqueur `anonymizedAt`.
    'audit_personal_after_days' => (int) env('RETENTION_AUDIT_PERSONAL_DAYS', 365),
    // Par action : `new_values.…`, `old_values.…` (chemins à points), ou `ip_address`. Liste à compléter ici.
    'audit_personal_fields' => [
        'mobile_operation.rejected' => [
            'new_values.fields.recipientName', 'new_values.fields.remark', 'new_values.fields.noSignatureReason', 'new_values.fields.reason', 'ip_address',
        ],
    ],

    // Servies à l'application (`settings.retention`) : ce qu'elle garde sur l'appareil. Rien qui attend, en conflit
    // ou refusé n'y est purgé.
    'device' => [
        'accepted_days' => (int) env('RETENTION_DEVICE_ACCEPTED_DAYS', 7),
        'resolved_files_days' => (int) env('RETENTION_DEVICE_RESOLVED_FILES_DAYS', 30),
    ],
];
