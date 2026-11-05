<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Services\MobileAccess;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\ReturnCodes;
use App\Modules\Mobile\Sync\TruckRestitutions;
use App\Modules\Tours\Actions\RestituteServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * `tour.package.restitute` : le chauffeur rend au dépôt un colis resté dans son camion alors que la tournée a changé
 * de chauffeur, peut-être hors ligne — mêmes état, motif et photos qu'un déchargement. L'autorisation vient seule du
 * dernier chargement audité (`TruckRestitutions`) : ni la tournée, ni ses arrêts, ni la livraison, ni la preuve ne lui
 * sont rouverts par là. Pas son chargement → `not_found` ; livré, déjà revenu, tournée qui lui est revenue → conflit
 * avec l'état actuel. Le dépôt confirme ensuite par `depot.return.confirm`. La réponse est la ligne de restitution.
 */
final readonly class RestituteHandler implements OperationHandler
{
    public function __construct(private TruckRestitutions $restitutions, private RestituteServicePackage $restitute, private LinkMobileMedia $media) {}

    public function type(): string
    {
        return 'tour.package.restitute';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $data = Validator::make($payload, [
            'tourId' => ['required', 'string', 'ulid'],
            'servicePackageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'packageBarcode' => ['required_without:servicePackageId', 'nullable', 'string', 'max:128'],
            ...ReturnCodes::conditionRules($payload),
        ], ReturnCodes::MESSAGES)->validate();

        $driver = $context->returningDriver();
        if ($driver === null || ! $context->can(MobileAccess::DRIVER)) {
            throw new AccessDeniedHttpException('Seul le chauffeur qui a chargé ce colis le restitue.');
        }
        ['tour' => $tour, 'line' => $line, 'load' => $load] = $this->restitutions->target($context, $data['tourId'], $data['servicePackageId'] ?? null, $data['packageBarcode'] ?? null);
        $row = fn (): array => TruckRestitutions::row($line->fresh('package') ?? $line, $tour, $load);
        $audit = $context->auditContext();

        try {
            $unloaded = $this->restitute->execute($line, $tour, $driver->id, $data['condition'], $data['reason'] ?? null,
                ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null), ReturnCodes::all(), $audit);
        } catch (ServicePackageConflict $conflict) {
            return OperationResult::conflict($row(), $conflict->getMessage());
        }
        foreach ($data['photoSha256s'] ?? [] as $sha) {
            $this->media->execute($unloaded, $sha, 'return_photo', 'tour_return_line.photo_linked', $audit);
        }

        return OperationResult::accepted($row());
    }
}
