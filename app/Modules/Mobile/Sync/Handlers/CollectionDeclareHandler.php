<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Collections\Actions\DeclareCollection;
use App\Modules\Collections\DTOs\DeclareCollectionData;
use App\Modules\Collections\Exceptions\CollectionConflict;
use App\Modules\Collections\Services\CollectionRows;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DriverEventTime;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\StopRows;
use App\Modules\Mobile\Sync\TourLines;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `tour.collection.declare` : le chauffeur déclare ce qu'il a encaissé pour un service de son arrêt atteint, par un
 * moyen configuré (`mobile.driver.collection.methods`), dans la devise de l'encaissement attendu. Une déclaration, jamais
 * un paiement : le back-office la valide ou la refuse. Au-delà du reste à encaisser : `conflict`, rien d'écrit, l'état
 * du serveur en `current`. Le journal rend la réponse d'un rejeu ; `operation_id`, unique, empêche toute double déclaration.
 */
final readonly class CollectionDeclareHandler implements OperationHandler
{
    public const string PERMISSION = 'collections.declare';

    public function __construct(private TourLines $lines, private DeclareCollection $declare) {}

    public function type(): string
    {
        return 'tour.collection.declare';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $methods = array_keys((array) config('mobile.driver.collection.methods'));
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'], 'stopId' => ['required', 'string', 'ulid'], 'orderServiceId' => ['required', 'string', 'ulid'],
            // Deux décimales au plus, jamais d'arrondi : un montant que le serveur ne lit pas exactement est refusé.
            'amount' => ['required', 'numeric', 'gt:0', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'method' => ['required', 'string', 'in:'.implode(',', $methods)], 'currency' => ['nullable', 'string', 'size:3'],
            'reference' => ['nullable', 'string', 'max:255'],
        ], [
            'amount.gt' => 'Le montant encaissé doit être supérieur à zéro.', 'amount.regex' => 'Le montant a au plus deux décimales.',
            'method.in' => 'Ce moyen de paiement n’est pas proposé.',
        ])->validate();

        if (! $context->can(self::PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de déclarer un encaissement.');
        }
        $tour = $this->lines->driverTour($context, $data['tourId'], $operation);
        $stop = $this->lines->reachedStop($tour, $data['orderServiceId']);
        if ($stop->id !== $data['stopId']) {
            throw new NotFoundHttpException('Ce service n’est pas (ou plus) à cet arrêt.');
        }

        try {
            $this->declare->execute(new DeclareCollectionData(
                orderServiceId: $data['orderServiceId'], amount: (string) $data['amount'], method: $data['method'], reference: $data['reference'] ?? null,
                currency: $data['currency'] ?? null, operationId: (string) $operation['operationId'], driverId: $context->driver()?->id,
                declaredAtDevice: DriverEventTime::of($operation),
            ), $context->auditContext());
        } catch (CollectionConflict $conflict) {
            return OperationResult::conflict(['collection' => CollectionRows::of([$data['orderServiceId']])->get($data['orderServiceId'])], $conflict->getMessage());
        }

        return OperationResult::accepted(StopRows::forTours([$tour->id], $stop->id)[0] ?? []);
    }
}
