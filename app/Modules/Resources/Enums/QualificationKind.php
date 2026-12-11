<?php

declare(strict_types=1);

namespace App\Modules\Resources\Enums;

/** Une compétence se détient (permis, habilitation) ; un équipement s'embarque (hayon, grue). */
enum QualificationKind: string
{
    case Skill = 'skill';
    case Equipment = 'equipment';

    /** Une compétence vise une personne, un équipement un moyen de transport. */
    public function expectedTarget(): QualificationTarget
    {
        return match ($this) {
            self::Skill => QualificationTarget::Person,
            self::Equipment => QualificationTarget::Transport,
        };
    }
}
