<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Enums;

/**
 * Place d'une personne dans une équipe : au plus un responsable (un chauffeur).
 */
enum TeamRole: string
{
    case Lead = 'lead';
    case Member = 'member';
}
