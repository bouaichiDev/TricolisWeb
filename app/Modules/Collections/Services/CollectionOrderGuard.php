<?php

declare(strict_types=1);

namespace App\Modules\Collections\Services;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Orders\Models\OrderService;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Ce qu'une commande ne peut plus subir quand un de ses services porte un encaissement **engagé** (une déclaration
 * déclarée ou validée) : retirer ou annuler ce service, supprimer ou annuler la commande, changer sa devise ou son
 * client. 409, message clair. Le reste (articles, colis, adresses, créneaux) reste libre : rien n'y touche l'argent.
 *
 * Sans montant engagé, retirer le service retire aussi l'encaissement et ses déclarations refusées, audités en entier.
 */
final readonly class CollectionOrderGuard
{
    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  list<string>  $orderServiceIds
     * @return list<string> les services dont l'encaissement a une déclaration déclarée ou validée
     */
    public static function committed(array $orderServiceIds): array
    {
        if ($orderServiceIds === []) {
            return [];
        }
        $codes = (array) config('collections.declaration_statuses');

        return DB::table('order_service_collections')->join('collection_declarations', 'collection_declarations.order_service_collection_id', '=', 'order_service_collections.id')
            ->whereIn('order_service_collections.order_service_id', $orderServiceIds)->whereIn('collection_declarations.status', [$codes['declared'], $codes['validated']])
            ->distinct()->pluck('order_service_collections.order_service_id')->map(static fn ($id): string => (string) $id)->all();
    }

    /**
     * @param  list<string>  $orderServiceIds
     * @param  string  $gesture  le geste refusé, pour le message (« suppression de la commande »…)
     */
    public static function assertFree(array $orderServiceIds, string $gesture): void
    {
        if (self::committed($orderServiceIds) !== []) {
            throw new ConflictHttpException(ucfirst($gesture).' impossible : un encaissement déjà déclaré ou validé porte sur un service de cette commande. '
                .'Faites d’abord refuser ses déclarations dans les encaissements.');
        }
    }

    /**
     * Retire les encaissements de services qui disparaissent : refusé si un montant est engagé, sinon chaque encaissement
     * part avec ses déclarations refusées, et l'audit garde le tout. Rend ce qu'il faut pour les reposer ailleurs.
     *
     * @param  list<string>  $orderServiceIds
     * @return list<array<string, mixed>> par encaissement retiré : ses colonnes et la séquence de son service
     */
    public function release(array $orderServiceIds, string $gesture, AuditContext $context): array
    {
        self::assertFree($orderServiceIds, $gesture);
        $released = [];

        foreach (OrderServiceCollection::with(['declarations', 'orderService:id,sequence'])->whereIn('order_service_id', $orderServiceIds)->lockForUpdate()->get() as $collection) {
            $old = [...$collection->only(['order_service_id', 'expected_amount', 'currency_code', 'beneficiary', 'reference', 'status']),
                'declarations' => $collection->declarations->map->only(['id', 'amount', 'method', 'reference', 'status', 'rejection_reason'])->values()->all()];
            $this->audit->execute($context->organizationId, $context->user, 'collection.deleted', $collection, $old, null, null, $context->ipAddress);
            $released[] = [...$collection->only(['expected_amount', 'currency_code', 'beneficiary', 'reference', 'created_by']), 'sequence' => $collection->orderService?->sequence];
            $collection->declarations()->delete();
            $collection->delete();
        }

        return $released;
    }

    /**
     * Repose les encaissements retirés par une réécriture sur le nouveau service de même séquence, dans la devise de la
     * commande ; sans service correspondant, ils restent retirés (l'audit les garde).
     *
     * @param  iterable<OrderService>  $services  les services recréés
     * @param  list<array<string, mixed>>  $released  ce que `release` a rendu
     */
    public function carryOver(iterable $services, array $released, ?string $currency, AuditContext $context): void
    {
        $bySequence = collect($services)->keyBy(static fn (OrderService $service): string => (string) $service->sequence);

        foreach ($released as $old) {
            $service = $bySequence->get((string) $old['sequence']);
            if ($service === null) {
                continue;
            }
            $collection = OrderServiceCollection::create([...array_diff_key($old, ['sequence' => true]), 'currency_code' => $currency ?? $old['currency_code'],
                'organization_id' => $context->organizationId, 'order_service_id' => $service->id, 'status' => (string) config('collections.statuses.pending')]);
            $this->audit->execute($context->organizationId, $context->user, 'collection.carried_over', $collection, null,
                $collection->only(['order_service_id', 'expected_amount', 'currency_code', 'beneficiary', 'reference', 'status']), null, $context->ipAddress);
        }
    }
}
