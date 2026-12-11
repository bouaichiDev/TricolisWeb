<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\DriverLines;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\ReturnCodes;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\UnloadServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.package.unload` : au retour, le chauffeur scanne un colis qu'il
 * décharge au dépôt, peut-être hors ligne — état constaté (configuré,
 * `mobile.returns.conditions`), motif quand l'état l'exige, photos déjà
 * envoyées. Sa tournée (chauffeur affecté, relu, quels que soient son statut et
 * sa date), un colis de ce camion, même replanifié depuis ; livré ou jamais
 * chargé → conflit avec l'état actuel. Une photo absente du serveur refuse tout
 * d'un bloc : l'appareil la retient jusqu'à l'envoi. La réponse est la ligne
 * telle que le chauffeur la voit (`DriverLines`).
 */
final readonly class UnloadHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private DriverLines $rows, private UnloadServicePackage $unload, private LinkMobileMedia $media) {}

    public function type(): string
    {
        return 'tour.package.unload';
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

        $tour = $this->lines->driverReturnTour($context, $data['tourId']);
        $line = $this->lines->truckLine($tour, $data['servicePackageId'] ?? null, $data['packageBarcode'] ?? null);
        $row = fn (): array => $this->rows->row($tour, $line->id);
        $audit = $context->auditContext();

        try {
            $unloaded = $this->unload->execute($line, $tour, $data['condition'], $data['reason'] ?? null,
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
