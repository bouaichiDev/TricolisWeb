<?php

declare(strict_types=1);

namespace App\Modules\Collections\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Collections\Exceptions\CollectionConflict;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\CollectionStatus;
use App\Modules\Statuses\Services\StatusMachine;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Le back-office tranche une déclaration : validée, ou refusée avec son motif (le montant redevient à encaisser). La
 * transition vient du référentiel ; déjà tranchée, c'est un conflit. L'encaissement est verrouillé d'abord, comme à la
 * déclaration : le reste calculé en face reste juste. Qui a validé ou refusé, et quand, est sur la déclaration et à l'audit.
 *
 * Pas de « quatre yeux » (le déclarant valide sa propre déclaration) : aucune règle de ce genre n'existe ailleurs dans
 * l'application ; le déclarant est l'appareil du chauffeur, sans droit `collections.validate`. Recommandé : docs/collections.
 */
final readonly class ReviewDeclaration
{
    public function __construct(private StatusMachine $machine, private CollectionStatus $status, private WriteAuditLog $audit) {}

    public function validate(CollectionDeclaration $declaration, AuditContext $context): CollectionDeclaration
    {
        return $this->move($declaration, (string) config('collections.declaration_statuses.validated'), 'collection_declaration.validated', [
            'validated_by' => $context->user?->id, 'validated_at' => now(),
        ], $context);
    }

    public function reject(CollectionDeclaration $declaration, string $reason, AuditContext $context): CollectionDeclaration
    {
        return $this->move($declaration, (string) config('collections.declaration_statuses.rejected'), 'collection_declaration.rejected', [
            'rejected_by' => $context->user?->id, 'rejected_at' => now(), 'rejection_reason' => $reason,
        ], $context);
    }

    /**
     * @param  array<string, mixed>  $values
     */
    private function move(CollectionDeclaration $declaration, string $target, string $action, array $values, AuditContext $context): CollectionDeclaration
    {
        return DB::transaction(function () use ($declaration, $target, $action, $values, $context): CollectionDeclaration {
            $collection = OrderServiceCollection::whereKey($declaration->order_service_collection_id)->lockForUpdate()->firstOrFail();
            $locked = CollectionDeclaration::whereKey($declaration->id)->lockForUpdate()->firstOrFail();
            $from = (string) $locked->status;

            if (! $this->machine->allows(MorphMap::COLLECTION_DECLARATION, $from, $target)) {
                throw CollectionConflict::notReviewable($from, $target);
            }

            $keys = ['status', ...array_keys($values)];
            $before = $locked->only($keys);
            $locked->update(['status' => $target, ...$values]);
            $this->status->sync($collection);
            $this->audit->execute($context->organizationId, $context->user, $action, $locked, $before,
                [...$locked->only($keys), 'order_service_collection_id' => $collection->id, 'amount' => (string) $locked->amount], null, $context->ipAddress);

            return $locked;
        });
    }
}
