<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Documents\Actions\AttachEntityDocument;
use App\Modules\Documents\Models\Document;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;
use Illuminate\Http\UploadedFile;

/**
 * Joint une photo au constat d'un colis, par le module Documents (disque
 * privé, nom haché, audit). Le fichier a été validé comme image par l'appelant.
 */
final readonly class AttachReceptionPhoto
{
    public const string DOCUMENT_TYPE = 'reception_photo';

    public function __construct(private AttachEntityDocument $documents) {}

    public function execute(ReceptionPackage $link, UploadedFile $photo, AuditContext $context): Document
    {
        return $this->documents->execute($link, $context->organizationId, $photo, ['documentType' => self::DOCUMENT_TYPE, 'status' => 'active'], $context->user, $context->ipAddress);
    }
}
