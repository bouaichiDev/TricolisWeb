<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\Receptions\Models\ProvisionalPackage;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `label.print` : une impression (ou un échec) faite sur l'appareil, versée à l'historique (objectif 7). Le sujet doit
 * être connu de l'organisation (colis, colis sans fiche, palette ou emplacement d'un dépôt servi) et le code imprimé
 * doit être le sien : on ne trace pas une étiquette qui désignerait autre chose. Rien d'autre n'est écrit.
 */
final readonly class LabelPrintHandler implements OperationHandler
{
    public function type(): string
    {
        return 'label.print';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'depotId' => ['required', 'string', 'ulid'], 'kind' => ['required', 'string', 'in:package,provisional,pallet,location'], 'subjectId' => ['required', 'string', 'ulid'],
            'code' => ['required', 'string', 'max:128'], 'format' => ['required', 'string', 'max:16'],
            'reason' => ['required', 'string', 'in:new,reprint,damaged_barcode,external_non_compliant'], 'destination' => ['required', 'string', 'in:system,bluetooth,network'],
            'outcome' => ['required', 'string', 'in:dispatched,failed'], 'error' => ['nullable', 'string', 'max:500'],
        ])->validate();
        if (! in_array($data['depotId'], $context->depotIds(), true) || ! in_array($data['code'], $this->codes($context->organizationId(), $data['depotId'], $data['kind'], $data['subjectId']), true)) {
            throw new NotFoundHttpException('Étiquette inconnue dans ce dépôt.');
        }

        DB::table('label_prints')->insert([
            'id' => (string) Str::ulid(), 'organization_id' => $context->organizationId(), 'depot_id' => $data['depotId'],
            'subject_type' => $data['kind'], 'subject_id' => mb_strtoupper($data['subjectId']), 'code' => $data['code'], 'format' => $data['format'],
            'reason' => $data['reason'], 'destination' => $data['destination'], 'outcome' => $data['outcome'], 'error' => $data['error'] ?? null,
            'printed_by' => $context->auditContext()->user?->id, 'printed_at' => now(), 'created_at' => now(),
        ]);

        return OperationResult::accepted(['kind' => $data['kind'], 'subjectId' => $data['subjectId'], 'outcome' => $data['outcome']]);
    }

    /** Les codes que porte le sujet : sa référence, et pour un colis ses codes alternatifs actifs. @return list<string> */
    private function codes(string $organizationId, string $depotId, string $kind, string $id): array
    {
        return match ($kind) {
            'package' => ($package = Package::with('activeBarcodes')->whereKey($id)->whereHas('order', static fn ($order) => $order->where('organization_id', $organizationId))->first()) === null
                ? [] : [(string) $package->barcode, ...$package->aliasCodes()],
            'provisional' => ProvisionalPackage::where('organization_id', $organizationId)->where('depot_id', $depotId)->whereKey(mb_strtoupper($id))->pluck('barcode')->all(),
            'pallet' => Pallet::where('organization_id', $organizationId)->where('depot_id', $depotId)->whereKey(mb_strtoupper($id))->pluck('reference')->all(),
            default => array_values(array_filter(StockLocation::where('depot_id', $depotId)->whereKey(mb_strtoupper($id))->get(['barcode', 'location_code'])
                ->flatMap(static fn (StockLocation $location): array => [$location->barcode, $location->location_code])->all())),
        };
    }
}
