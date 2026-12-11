<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

/** Les aptitudes système semées pour chaque organisation : le hayon et les six permis. */
final class SystemQualifications
{
    /** Code de l'unité de valeur du hayon (capacité de levage). */
    public const string TAIL_LIFT_UNIT = 'kg';

    /** Code => libellé ; des compétences de personne, sans niveau ni unité. */
    public const array LICENSES = [
        'license_b' => 'Permis B',
        'license_be' => 'Permis BE',
        'license_c1' => 'Permis C1',
        'license_c1e' => 'Permis C1E',
        'license_c' => 'Permis C',
        'license_ce' => 'Permis CE',
    ];

    public const string TAIL_LIFT = 'tail_lift';

    public const string TAIL_LIFT_NAME = 'Hayon élévateur';
}
