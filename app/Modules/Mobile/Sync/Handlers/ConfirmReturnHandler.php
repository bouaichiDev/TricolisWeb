<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\DepotLocations;
use App\Modules\Mobile\Sync\DepotReturns;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\ReturnCodes;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\ConfirmReturnedPackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use Illuminate\Support\Facades\Validator;

/**
 * `depot.return.confirm` : le dépôt confirme physiquement un colis revenu
 * d'une tournée, peut-être hors ligne, avant ou après le scan du chauffeur —
 * état constaté (configuré), motif quand l'état l'exige, emplacement
 * facultatif du dépôt de la tournée (rangement), photos déjà envoyées. Droit
 * `tours.receive_returns`, tournée d'un dépôt servi, colis de ce camion ;
 * livré ou jamais chargé → conflit. Une photo ou un emplacement inconnu
 * refuse tout d'un bloc. La réponse est le retour avec ce seul colis : journalisée, elle ne
 * porte pas tout le retour à chaque confirmation (95 Mo pour 1000 opérations sur 240 colis).
 */
final readonly class ConfirmReturnHandler implements OperationHandler
{
    public const string PERMISSION = 'tours.receive_returns';

    public function __construct(private TourLines $lines, private DepotReturns $returns, private ConfirmReturnedPackage $confirm, private LinkMobileMedia $media) {}

    public function type(): string
    {
        return 'depot.return.confirm';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $data = Validator::make($payload, [
            'tourId' => ['required', 'string', 'ulid'],
            'servicePackageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'packageBarcode' => ['required_without:servicePackageId', 'nullable', 'string', 'max:128'],
            'locationCode' => ['nullable', 'string', 'max:128'],
            ...ReturnCodes::conditionRules($payload),
        ], ReturnCodes::MESSAGES)->validate();

        $tour = $this->lines->returnTour($context, $data['tourId'], self::PERMISSION);
        $line = $this->lines->truckLine($tour, $data['servicePackageId'] ?? null, $data['packageBarcode'] ?? null);
        $location = isset($data['locationCode']) ? DepotLocations::storable((string) $tour->depot_id, null, $data['locationCode']) : null;
        $audit = $context->auditContext();

        try {
            $confirmed = $this->confirm->execute($line, $tour, $data['condition'], $data['reason'] ?? null, $location,
                ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null), ReturnCodes::all(), $audit);
        } catch (ServicePackageConflict $conflict) {
            return OperationResult::conflict($this->returns->row($tour), $conflict->getMessage());
        }
        foreach ($data['photoSha256s'] ?? [] as $sha) {
            $this->media->execute($confirmed, $sha, 'return_photo', 'tour_return_line.photo_linked', $audit);
        }

        return OperationResult::accepted($this->returns->rowOf($tour, $line));
    }
}
