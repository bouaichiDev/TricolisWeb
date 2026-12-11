<?php

declare(strict_types=1);

namespace App\Modules\Tours\Exceptions;

use Illuminate\Validation\ValidationException;

/**
 * Un planificateur réserve la tournée : le refus est **temporaire**. Au
 * portail, c'est une erreur de validation comme avant (422) ; pour une
 * opération de l'application, la synchronisation réessaiera (`retry`) au lieu
 * de rejeter l'arrêt et tout ce qui en dépend.
 */
final class TourReserved extends ValidationException {}
