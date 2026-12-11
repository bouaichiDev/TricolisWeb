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
use App\Modules\Receptions\Support\RefusalCauses;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * `reception.package.check` : le constat d'un colis fait sur l'appareil,
 * peut-être hors ligne. Passe par `CheckReceptionPackage`, comme le
 * back-office ; la version vue (`entityVersion`) arbitre : changée entre-temps,
 * c'est un conflit avec l'état serveur, jamais un écrasement. Un colis endommagé porte
 * sa cause codée (`causeCode`, obligatoire ici) ; un code inconnu est refusé. Refuser un colis
 * (`condition: refused`) demande en plus `receptions.refuse` et un motif.
 */
final readonly class CheckReceptionPackageHandler implements OperationHandler
{
    /** Refuser un colis présenté est un droit distinct du constat. */
    public const string REFUSE_PERMISSION = 'receptions.refuse';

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
            'condition' => ['nullable', 'string', 'in:unknown,intact,damaged,refused'],
            'comment' => ['nullable', 'string', 'max:500'],
            'entryMode' => EntryMode::rules(),
            'causeCode' => ($payload['condition'] ?? null) === 'refused' ? RefusalCauses::rules() : DamageCauses::rules(requiredWhenDamaged: true),
        ])->validate();

        if (($data['condition'] ?? null) === 'refused' && ! $context->can(self::REFUSE_PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de refuser un colis.');
        }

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
