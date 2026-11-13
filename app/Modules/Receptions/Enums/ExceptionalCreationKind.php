<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Enums;

/**
 * Ce qu'une création exceptionnelle a fait naître hors import : une réception
 * (transport non annoncé), un colis (colis physique sans fiche), ou le lien d'un
 * colis existant à une réception.
 */
enum ExceptionalCreationKind: string
{
    case RECEPTION = 'reception';
    case PACKAGE = 'package';
    case PACKAGE_LINK = 'package_link';

    public function label(): string
    {
        return match ($this) {
            self::RECEPTION => 'Réception créée exceptionnellement',
            self::PACKAGE => 'Colis créé exceptionnellement',
            self::PACKAGE_LINK => 'Colis associé exceptionnellement',
        };
    }
}
