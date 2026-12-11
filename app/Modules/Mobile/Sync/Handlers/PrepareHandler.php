<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\EntryMode;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\PrepareServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.package.prepare` : la préparation d'un colis d'une tournée (prêt,
 * manquant, endommagé), faite sur l'appareil, peut-être hors ligne. L'état vu
 * (`expectedStatus`) arbitre : changé entre-temps, conflit avec l'état actuel.
 */
final readonly class PrepareHandler implements OperationHandler
{
    public const string PERMISSION = 'tours.prepare';

    public function __construct(private TourLines $lines, private PrepareServicePackage $prepare) {}

    public function type(): string
    {
        return 'tour.package.prepare';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $data = Validator::make($payload, [
            'tourId' => ['required', 'string', 'ulid'],
            'servicePackageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'packageBarcode' => ['required_without:servicePackageId', 'nullable', 'string', 'max:128'],
            'status' => ['required', 'string', 'max:32'],
            'comment' => ['nullable', 'string', 'max:500'],
            'expectedStatus' => ['present', 'nullable', 'string', 'max:32'],
            'entryMode' => EntryMode::rules(),
        ])->validate();

        $tour = $this->lines->tour($context, $data['tourId'], self::PERMISSION);
        $line = $this->lines->line($tour, $data['servicePackageId'] ?? null, $data['packageBarcode'] ?? null);

        try {
            $this->prepare->execute($line, $data['status'], $data['comment'] ?? null, $data['expectedStatus'] ?? null, $context->auditContext(),
                array_values((array) config('mobile.depot.prepare_refused_targets')), array_values((array) config('mobile.depot.prepare_refused_sources')), $data['entryMode'] ?? null);
        } catch (ServicePackageConflict $conflict) {
            return OperationResult::conflict($this->lines->row($tour, $line), $conflict->getMessage());
        }

        return OperationResult::accepted($this->lines->row($tour, $line));
    }
}
