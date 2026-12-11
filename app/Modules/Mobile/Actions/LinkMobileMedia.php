<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Documents\Models\Document;
use App\Shared\Support\AuditContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Rattache à une entité (constat de réception, préparation…) une photo déjà
 * reçue de l'appareil (`StoreMobileMedia`), retrouvée par son empreinte parmi
 * les médias mobiles — ou ceux déjà typés pour cet usage —, jamais un autre
 * document. Seul le compte qui l'a envoyée peut la rattacher ; un second
 * rattachement à la même entité ne fait rien.
 */
final readonly class LinkMobileMedia
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Model $entity, string $sha256, string $documentType, string $auditAction, AuditContext $context): Document
    {
        return DB::transaction(function () use ($entity, $sha256, $documentType, $auditAction, $context): Document {
            $document = Document::where('organization_id', $context->organizationId)->where('reference_number', strtolower($sha256))
                ->where('created_by', $context->user?->id)
                ->whereIn('document_type', [StoreMobileMedia::DOCUMENT_TYPE, $documentType])->lockForUpdate()->first()
                ?? throw ValidationException::withMessages(['mediaSha256' => ['Photo introuvable : envoyez-la avant de la rattacher.']]);

            $type = $entity->getMorphClass();
            if ($document->links()->where('entity_type', $type)->where('entity_id', $entity->getKey())->exists()) {
                return $document;
            }
            // Une preuve (photo, signature) ne sert qu'une fois : la rattacher à une autre entité est refusé.
            if ($document->links()->exists()) {
                throw ValidationException::withMessages(['mediaSha256' => ['Ce média est déjà rattaché ailleurs : prenez-en un nouveau.']]);
            }

            $document->forceFill(['document_type' => $documentType])->save();
            $document->links()->create(['entity_type' => $type, 'entity_id' => $entity->getKey()]);
            $this->audit->execute($context->organizationId, $context->user, $auditAction, $entity, null, ['documentId' => $document->id], null, $context->ipAddress);

            return $document;
        });
    }
}
