<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Receptions\DTOs\ExceptionalReceptionData;
use App\Modules\Receptions\Enums\ExceptionalCreationKind;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Services\DepotAccess;
use App\Modules\Receptions\Services\ExceptionalCreationGuard;
use App\Modules\Receptions\Services\ExceptionalCreationRecorder;
use App\Shared\Support\AuditContext;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Crée une réception hors import, pour un transport non annoncé (écart 4, C3/C4).
 *
 * Les réceptions IKEA, Schmidt et des autres intégrations naissent de l'import ;
 * celle-ci est l'exception : droit `receptions.create_exceptional` (vérifié par
 * l'appelant), motif obligatoire, client et dépôt existants de l'organisation, dépôt
 * servi par l'auteur. Le transport entrant (matricule, chauffeur, transporteur) va
 * dans `exceptional_creations`, sans `ALTER` de `receptions`. Elle naît vide et
 * « attendue », comme une réception importée. Audit `reception.created_exceptionally`.
 */
final readonly class CreateExceptionalReception
{
    public const string PREFIX = 'EXC';

    public function __construct(
        private ExceptionalCreationGuard $guard,
        private ExceptionalCreationRecorder $recorder,
        private DepotAccess $depots,
    ) {}

    public function execute(ExceptionalReceptionData $data, AuditContext $context): Reception
    {
        $reason = $this->guard->reason($data->reason);

        return DB::transaction(function () use ($data, $reason, $context): Reception {
            $customer = Customer::where('organization_id', $context->organizationId)->whereKey($data->customerId)->first()
                ?? $this->fail('customerId', 'Client introuvable dans votre organisation.');
            $depot = Depot::whereHas('agency', static fn ($agency) => $agency->where('organization_id', $context->organizationId))
                ->whereKey($data->depotId)->first();
            if ($depot === null || $context->user === null || ! $this->depots->serves($context->user, $context->organizationId, $depot->id)) {
                $this->fail('depotId', 'Dépôt introuvable ou hors de votre périmètre.');
            }

            try {
                $reception = Reception::create([
                    'organization_id' => $context->organizationId, 'customer_id' => $customer->id, 'depot_id' => $depot->id,
                    'external_number' => $this->number($customer, $data->externalNumber), 'status' => 'expected',
                    'expected_at' => $data->expectedAt === null ? now() : Carbon::parse($data->expectedAt),
                ]);
            } catch (UniqueConstraintViolationException) {
                $this->fail('externalNumber', 'Ce numéro de réception vient d’être pris : réessayez.');
            }

            $this->recorder->record(ExceptionalCreationKind::RECEPTION, 'reception.created_exceptionally', $reception, $reception, $reason, $context,
                ['customerId' => $customer->id, 'depotId' => $depot->id, 'externalNumber' => $reception->external_number], $data->transport);

            return $reception;
        });
    }

    /** Le numéro saisi, s'il est libre chez ce client ; sinon `EXC-AAAAMMJJ-n`, le premier libre du jour. */
    private function number(Customer $customer, ?string $wanted): string
    {
        $taken = static fn (string $number): bool => Reception::where('organization_id', $customer->organization_id)
            ->where('customer_id', $customer->id)->where('external_number', $number)->lockForUpdate()->exists();

        if ($wanted !== null) {
            if (mb_strlen($wanted) > LinkOrderToReception::MAX_NUMBER) {
                $this->fail('externalNumber', 'Le numéro de réception doit faire '.LinkOrderToReception::MAX_NUMBER.' caractères au plus.');
            }
            if ($taken($wanted)) {
                $this->fail('externalNumber', "La réception {$wanted} existe déjà pour ce client : ouvrez-la plutôt que d’en créer une.");
            }

            return $wanted;
        }

        $prefix = self::PREFIX.'-'.now()->format('Ymd').'-';
        $index = Reception::where('organization_id', $customer->organization_id)->where('customer_id', $customer->id)
            ->where('external_number', 'like', $prefix.'%')->count() + 1;
        while ($taken($prefix.$index)) {
            $index++;
        }

        return $prefix.$index;
    }

    private function fail(string $field, string $message): never
    {
        throw ValidationException::withMessages([$field => [$message]]);
    }
}
