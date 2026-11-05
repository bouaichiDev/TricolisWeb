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
 * déclaration : le reste calculé en face reste juste. Qui a refusé se lit à l'audit.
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
        return $this->move($declaration, (string) config('collections.declaration_statuses.rejected'), 'collection_declaration.rejected', ['rejection_reason' => $reason], $context);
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

            $locked->update(['status' => $target, ...$values]);
            $this->status->sync($collection);
            $this->audit->execute($context->organizationId, $context->user, $action, $locked, ['status' => $from],
                ['status' => $target, 'order_service_collection_id' => $collection->id, 'amount' => $locked->amount, ...array_intersect_key($values, ['rejection_reason' => true])], null, $context->ipAddress);

            return $locked;
        });
    }
}
