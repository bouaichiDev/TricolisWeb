<?php

declare(strict_types=1);

namespace App\Shared\Enums;

enum OrganizationStatus: string
{
    case PENDING = 'pending';
    case ACTIVE = 'active';
    case SUSPENDED = 'suspended';
    case CLOSED = 'closed';

    public function label(): string
    {
        return match ($this) {
            self::PENDING => 'En attente',
            self::ACTIVE => 'Actif',
            self::SUSPENDED => 'Suspendu',
            self::CLOSED => 'Clôturé',
        };
    }

    /**
     * Suspendue ou fermée : plus personne n'y travaille, ni le back-office, ni les portails, ni l'application.
     * `pending` (organisation en cours d'ouverture) reste ouverte.
     *
     * @return list<string>
     */
    public static function closedValues(): array
    {
        return [self::SUSPENDED->value, self::CLOSED->value];
    }

    public function allowsLogin(): bool
    {
        return $this === self::ACTIVE;
    }
}
