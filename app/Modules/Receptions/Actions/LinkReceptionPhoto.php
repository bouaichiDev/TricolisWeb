<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Documents\Models\Document;
use App\Modules\Mobile\Actions\StoreMobileMedia;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Rattache au constat d'un colis une photo déjà reçue de l'appareil
 * (`StoreMobileMedia`), retrouvée par son empreinte parmi les médias reçus
 * de l'appareil — jamais un autre document. Seul le compte qui l'a envoyée
 * peut la rattacher ; un second rattachement au même colis ne fait rien.
 */
final readonly class LinkReceptionPhoto
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(ReceptionPackage $link, string $sha256, AuditContext $context): Document
    {
        return DB::transaction(function () use ($link, $sha256, $context): Document {
            $document = Document::where('organization_id', $context->organizationId)->where('reference_number', strtolower($sha256))
                ->where('created_by', $context->user?->id)
                ->whereIn('document_type', [StoreMobileMedia::DOCUMENT_TYPE, AttachReceptionPhoto::DOCUMENT_TYPE])->lockForUpdate()->first()
                ?? throw ValidationException::withMessages(['mediaSha256' => ['Photo introuvable : envoyez-la avant de la rattacher.']]);

            if ($document->links()->where('entity_type', 'reception_package')->where('entity_id', $link->id)->exists()) {
                return $document;
            }

            $document->forceFill(['document_type' => AttachReceptionPhoto::DOCUMENT_TYPE])->save();
            $document->links()->create(['entity_type' => 'reception_package', 'entity_id' => $link->id]);
            $this->audit->execute($context->organizationId, $context->user, 'reception_package.photo_linked', $link, null, ['documentId' => $document->id], null, $context->ipAddress);

            return $document;
        });
    }
}
