<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotReceptions;
use App\Modules\Mobile\Sync\EntryMode;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\ReceptionRows;
use App\Modules\Receptions\Actions\CheckReceptionPackage;
use App\Modules\Receptions\DTOs\CheckReceptionPackageData;
use App\Modules\Receptions\Exceptions\ReceptionConflict;
use App\Modules\Receptions\Support\DamageCauses;
use Illuminate\Support\Facades\Validator;

/**
 * `reception.package.check` : le constat d'un colis fait sur l'appareil,
 * peut-être hors ligne. Passe par `CheckReceptionPackage`, comme le
 * back-office ; la version vue (`entityVersion`) arbitre : changée entre-temps,
 * c'est un conflit avec l'état serveur, jamais un écrasement. Un colis endommagé porte
 * sa cause codée (`causeCode`, obligatoire ici) ; un code inconnu est refusé.
 */
final readonly class CheckReceptionPackageHandler implements OperationHandler
{
    public function __construct(private DepotReceptions $receptions, private CheckReceptionPackage $check) {}

    public function type(): string
    {
        return 'reception.package.check';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $reception = $this->receptions->locked($context, $payload['receptionId'] ?? null, 'receptions.check');

        $data = Validator::make($payload, [
            'packageBarcode' => ['required_without:receptionPackageId', 'nullable', 'string', 'max:128'],
            'receptionPackageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'presence' => ['required', 'string', 'in:received,missing'],
            'condition' => ['nullable', 'string', 'in:unknown,intact,damaged'],
            'comment' => ['nullable', 'string', 'max:500'],
            'entryMode' => EntryMode::rules(),
            'causeCode' => DamageCauses::rules(requiredWhenDamaged: true),
        ])->validate();

        try {
            $link = $this->check->execute(
                $reception,
                CheckReceptionPackageData::fromArray([...$data, 'expectedVersion' => $operation['entityVersion'] ?? null]),
                $context->auditContext(),
            );
        } catch (ReceptionConflict $conflict) {
            return OperationResult::conflict(ReceptionRows::package($conflict->current), $conflict->getMessage());
        }

        return OperationResult::accepted(ReceptionRows::package($link), $link->version);
    }
}
