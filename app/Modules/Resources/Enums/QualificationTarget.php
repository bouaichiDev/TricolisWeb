<?php

declare(strict_types=1);

namespace App\Modules\Resources\Enums;

/** À qui s'attribue une aptitude : un chauffeur ou un moyen de transport. */
enum QualificationTarget: string
{
    case Person = 'person';
    case Transport = 'transport';

    public function acceptsType(ResourceType $type): bool
    {
        return $this === self::Transport ? $type->isTransport() : ! $type->isTransport();
    }
}
