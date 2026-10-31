<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Documents\Models\Document;
use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;

/**
 * Rattache au constat d'un colis une photo déjà reçue de l'appareil
 * (`StoreMobileMedia`), retrouvée par son empreinte parmi les médias reçus
 * de l'appareil — jamais un autre document. Seul le compte qui l'a envoyée
 * peut la rattacher ; un second rattachement au même colis ne fait rien.
 */
final readonly class LinkReceptionPhoto
{
    public function __construct(private LinkMobileMedia $media) {}

    public function execute(ReceptionPackage $link, string $sha256, AuditContext $context): Document
    {
        return $this->media->execute($link, $sha256, AttachReceptionPhoto::DOCUMENT_TYPE, 'reception_package.photo_linked', $context);
    }
}
